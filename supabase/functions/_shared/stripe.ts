// The only file that knows how money moves through Stripe. To change the flow, change ROUTE.
import { env } from './server.ts'

/**
 * platform: the payment is made to the platform, which sends each cleaner their part once a week.
 * direct:   the payment is made to the cleaner's own Stripe account, and the platform receives its
 *           part as a fee. The platform never holds the cleaner's money.
 *
 * A payment remembers the way it was made, so changing this never breaks one that is under way.
 * The weekly payouts leave out what was paid direct.
 */
const ROUTE: 'platform' | 'direct' = 'platform'

/** Stripe sets the days before a payout, 7 in Canada: as long as damage can be reported. */
const PAYOUTS = { interval: 'daily' }

const VERSION = '2026-12-16.endive'

type Value = string | number | boolean | undefined | null | Value[] | { [key: string]: Value }

export class StripeError extends Error {
  constructor(
    message: string,
    /** The bank or the card said no. The same card will not work by trying again. */
    readonly refused: boolean,
    readonly code: string,
  ) {
    super(message)
  }
}

function encode(values: { [key: string]: Value }): URLSearchParams {
  const form = new URLSearchParams()
  const add = (name: string, value: Value) => {
    if (value === undefined || value === null) return
    if (typeof value !== 'object') return form.append(name, String(value))
    for (const [key, inner] of Object.entries(value)) add(`${name}[${key}]`, inner)
  }
  for (const [name, value] of Object.entries(values)) add(name, value)
  return form
}

async function send(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  body?: URLSearchParams | string,
  options: { account?: string | null; once?: string } = {},
) {
  const key = env('STRIPE_SECRET_KEY')
  // Real charges stay impossible until the payment flow has been approved.
  if (!/^(sk|rk)_test_/.test(key)) throw new Error('STRIPE_SECRET_KEY must be a test key')
  const response = await fetch(`${env('STRIPE_API_URL') || 'https://api.stripe.com'}/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      'Stripe-Version': VERSION,
      ...(typeof body === 'string' && { 'Content-Type': 'application/json' }),
      ...(options.account && { 'Stripe-Account': options.account }),
      ...(options.once && { 'Idempotency-Key': options.once }),
    },
    body,
    signal: AbortSignal.timeout(20_000),
  })
  const answer = await response.json()
  if (!response.ok) {
    const { message, type, code } = answer.error ?? {}
    throw new StripeError(message ?? `Stripe ${response.status}`, type === 'card_error', code ?? '')
  }
  return answer
}

const stripe = (
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  values: { [key: string]: Value } = {},
  options: { account?: string | null; once?: string } = {},
) => send(method, `v1/${path}`, method === 'POST' ? encode(values) : undefined, options)

// ------------------------------------------------------------------ cards

export const createCustomer = async (userId: string, email: string): Promise<string> =>
  (await stripe('POST', 'customers', { email, metadata: { user_id: userId } }, { once: `customer-${userId}` })).id

/** Also deletes the cards saved with it. Payments already made stay. */
export async function deleteCustomer(customer: string) {
  try {
    await stripe('DELETE', `customers/${customer}`)
  } catch (error) {
    if (!(error instanceof StripeError && error.code === 'resource_missing')) throw error
  }
}

/** A page at Stripe where the customer types their card. We never see the number. */
export const cardPage = (customer: string, language: 'en' | 'fr', back: string) =>
  stripe('POST', 'checkout/sessions', {
    mode: 'setup',
    customer,
    allowed_payment_method_types: ['card'],
    locale: language === 'fr' ? 'fr-CA' : 'en',
    success_url: back,
    cancel_url: back,
  }) as Promise<{ id: string; url: string }>

/** The card typed on that page, or null while it is not finished. */
export async function cardFrom(sessionId: string) {
  const session = await stripe('GET', `checkout/sessions/${sessionId}?expand[]=setup_intent.payment_method`)
  const method = session.setup_intent?.payment_method
  if (session.status !== 'complete' || !method?.card) return null
  return {
    customer: session.customer as string,
    payment_method: method.id as string,
    brand: method.card.brand as string,
    last4: method.card.last4 as string,
  }
}

// --------------------------------------------------------------- cleaners

/** Lets an account receive what the platform sends. */
const TRANSFERS = {
  recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } },
}

/**
 * New platforms make accounts with Stripe's version 2, which every other request here understands.
 * Stripe checks the cleaners and carries what an account cannot pay back. We pay Stripe's fees.
 */
export async function createAccount(cleanerId: string, email: string): Promise<string> {
  const { id } = await send(
    'POST',
    'v2/core/accounts',
    JSON.stringify({
      contact_email: email,
      dashboard: 'express',
      identity: { country: 'CA', entity_type: 'individual' },
      configuration: {
        // 7349: cleaning and maintenance services
        merchant: { mcc: '7349', capabilities: { card_payments: { requested: true } } },
        ...TRANSFERS,
      },
      defaults: {
        currency: 'cad',
        // Stripe asks for a website, and a cleaner seldom has one.
        profile: { product_description: 'Home cleaning', business_url: 'https://toronto.ezevo.ca' },
        responsibilities: { fees_collector: 'application', losses_collector: 'stripe' },
      },
      metadata: { cleaner_id: cleanerId },
    }),
    { once: `account-${cleanerId}` },
  )
  return id
}

/** A page at Stripe for bank and identity details, or the cleaner's payouts once that is done. */
export async function payoutPage(account: string, ready: boolean, back: string): Promise<string> {
  if (ready) return (await stripe('POST', `accounts/${account}/login_links`)).url
  // For an account made before transfers were used. Asking again changes nothing.
  await send('POST', `v2/core/accounts/${account}`, JSON.stringify({ configuration: TRANSFERS }))
  const link = await stripe('POST', 'account_links', {
    account,
    type: 'account_onboarding',
    refresh_url: back,
    return_url: back,
  })
  return link.url
}

export async function isReady(account: string): Promise<boolean> {
  const { charges_enabled, payouts_enabled, capabilities } = await stripe('GET', `accounts/${account}`)
  const paid = ROUTE === 'direct' ? charges_enabled : capabilities?.transfers === 'active'
  return paid && payouts_enabled
}

// --------------------------------------------------------------- payments

export interface Work {
  id: string
  op:
    | 'hold'
    | 'charge'
    | 'capture'
    | 'release'
    | 'refund'
    | 'transfer'
    | 'hold_payouts'
    | 'resume_payouts'
  kind: 'visit' | 'late_fee' | 'tip' | 'payouts'
  reference: string | null
  amount_cents: number
  /** What the platform keeps of it. */
  platform_cents: number
  /** For payments Stripe already knows. No account means it was made on the platform. */
  stripe_payment: string | null
  stripe_account: string | null
  customer: string | null
  payment_method: string | null
  /** The cleaner's account. */
  account: string | null
}

const DESCRIPTIONS = { visit: 'Home cleaning', late_fee: 'Late cancellation', tip: 'Tip', payouts: '' }

/** Holds the amount on the saved card, or takes it at once. */
async function pay(work: Work) {
  if (!work.customer || !work.payment_method) throw new StripeError('No saved card', true, 'no_card')
  const direct = ROUTE === 'direct'
  if (direct && !work.account) throw new Error('The cleaner has no Stripe account')
  const account = direct ? work.account : null
  // A direct payment needs a copy of the card on the cleaner's account. It works once.
  const method = direct
    ? (
        await stripe(
          'POST',
          'payment_methods',
          { customer: work.customer, payment_method: work.payment_method },
          { account, once: `${work.id}-card` },
        )
      ).id
    : work.payment_method
  const payment = await stripe(
    'POST',
    'payment_intents',
    {
      amount: work.amount_cents,
      currency: 'cad',
      payment_method: method,
      allowed_payment_method_types: ['card'],
      capture_method: work.op === 'hold' ? 'manual' : 'automatic',
      confirm: true,
      off_session: true,
      description: `${DESCRIPTIONS[work.kind]} ${work.reference}`,
      metadata: { payment_id: work.id, reference: work.reference },
      ...(direct
        ? { application_fee_amount: work.platform_cents || undefined }
        : { customer: work.customer, transfer_group: work.id }),
    },
    { account, once: `${work.id}-pay` },
  )
  const expected = work.op === 'hold' ? 'requires_capture' : 'succeeded'
  if (payment.status !== expected) throw new StripeError(`Payment is ${payment.status}`, true, '')
  return { stripe_payment: payment.id as string, stripe_account: account }
}

/**
 * Sends the cleaner their part of one payment. Tied to that payment, so it succeeds before Stripe
 * has the customer's money ready, and can never be more than was paid.
 */
async function transfer(work: Work) {
  if (!work.account) throw new Error('The cleaner has no Stripe account')
  const payment = await stripe('GET', `payment_intents/${work.stripe_payment}`)
  // An earlier try may have worked without our hearing of it.
  const { data } = await stripe('GET', `transfers?limit=100&transfer_group=${payment.transfer_group}`)
  const known = data.find((t: { metadata: { item_id?: string } }) => t.metadata.item_id === work.id)
  const made =
    known ??
    (await stripe(
      'POST',
      'transfers',
      {
        amount: work.amount_cents,
        currency: 'cad',
        destination: work.account,
        source_transaction: payment.latest_charge,
        description: `${DESCRIPTIONS[work.kind]} ${work.reference}`,
        metadata: { item_id: work.id, reference: work.reference },
      },
      // Stripe remembers a refusal, and tries are an hour apart, so each hour has its own name.
      { once: `${work.id}-transfer-${Math.floor(Date.now() / 3_600_000)}` },
    ))
  return { stripe_transfer: made.id as string }
}

export async function carryOut(work: Work) {
  if (work.op === 'hold' || work.op === 'charge') return pay(work)
  if (work.op === 'transfer') return transfer(work)
  if (work.op === 'hold_payouts' || work.op === 'resume_payouts') {
    // Asking twice changes nothing, and a remembered answer to an earlier hold would be wrong.
    const schedule = work.op === 'hold_payouts' ? { interval: 'manual' } : PAYOUTS
    await stripe('POST', `accounts/${work.account}`, { settings: { payouts: { schedule } } })
    return {}
  }
  const account = work.stripe_account
  const options = { account, once: `${work.id}-${work.op}` }
  if (work.op === 'capture') {
    // Taking less than was held gives the rest back to the customer.
    await stripe(
      'POST',
      `payment_intents/${work.stripe_payment}/capture`,
      {
        amount_to_capture: work.amount_cents,
        application_fee_amount: account ? work.platform_cents : undefined,
      },
      options,
    )
  } else if (work.op === 'release') {
    await stripe('POST', `payment_intents/${work.stripe_payment}/cancel`, {}, options)
  } else {
    // The platform and the cleaner each give back their share. Without an account the platform pays,
    // and the database takes the cleaner's share off what they are still to receive.
    await stripe(
      'POST',
      'refunds',
      {
        payment_intent: work.stripe_payment,
        amount: work.amount_cents,
        refund_application_fee: account && work.kind !== 'tip' ? true : undefined,
      },
      options,
    )
  }
  return {}
}

// ------------------------------------------------------------------- news

/** Checks that a message really comes from Stripe, and is not an old one sent again. */
export async function readEvent(request: Request, secret: string) {
  const body = await request.text()
  const parts = (request.headers.get('stripe-signature') ?? '').split(',').map((p) => p.split('='))
  const time = parts.find(([name]) => name === 't')?.[1] ?? ''
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  )
  const recent = Math.abs(Date.now() / 1000 - Number(time)) < 300
  for (const [name, signature = ''] of parts) {
    if (!secret || !recent || name !== 'v1' || !/^[0-9a-f]{64}$/.test(signature)) continue
    const bytes = Uint8Array.from(signature.match(/../g) ?? [], (h) => Number.parseInt(h, 16))
    const signed = new TextEncoder().encode(`${time}.${body}`)
    if (await crypto.subtle.verify('HMAC', key, bytes, signed)) return JSON.parse(body)
  }
  return null
}
