// Tries the payment code against Stripe's test mode, with made-up people, and deletes them after.
// Run by the "Stripe trial" action. No database: only what the app asks Stripe for.
//   npx deno run -A scripts/stripe-trial.ts
import {
  StripeError,
  type Work,
  cardFrom,
  cardPage,
  carryOut,
  createAccount,
  createCustomer,
  deleteCustomer,
  isReady,
  payoutPage,
} from '../supabase/functions/_shared/stripe.ts'

const KEY = Deno.env.get('STRIPE_SECRET_KEY') ?? ''
if (!KEY.startsWith('sk_test_')) throw new Error('Only a Stripe test key is allowed')
const BACK = 'https://toronto.ezevo.ca/'

async function ask(method: string, path: string, values?: Record<string, string>, account = '') {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${KEY}`, ...(account && { 'Stripe-Account': account }) },
    body: values && new URLSearchParams(values),
  })
  const body = await response.json()
  if (!response.ok) throw new Error(`${path.split('/')[0]}: ${body.error?.message}`)
  return body
}

let failed = 0
async function step<T>(name: string, run: () => Promise<T>): Promise<T | undefined> {
  try {
    const result = await run()
    console.log(`ok    ${name}`)
    return result
  } catch (error) {
    failed++
    console.log(`WRONG ${name}: ${error instanceof Error ? error.message : error}`)
  }
}
function same(found: unknown, expected: unknown) {
  if (found !== expected) throw new Error(`found ${found}, expected ${expected}`)
}
async function until(what: string, check: () => Promise<boolean>) {
  for (let i = 0; i < 30; i++) {
    if (await check()) return
    await new Promise((resolve) => setTimeout(resolve, 2000))
  }
  throw new Error(`waited a minute for ${what}`)
}

const run = crypto.randomUUID()
const email = `trial-${run}@example.com`
const accounts: string[] = []
const customer = (await step('a customer', () => createCustomer(run, email))) ?? ''

await step('the page where a customer types a card, in French', async () => {
  const page = await cardPage(customer, 'fr', BACK)
  same(new URL(page.url).protocol, 'https:')
  same(await cardFrom(page.id), null)
})

await step('a cleaner’s account, and the page for bank and identity details', async () => {
  const account = await createAccount(run, email)
  accounts.push(account)
  same(await isReady(account), false)
  same((await ask('GET', `accounts/${account}`)).settings.payouts.schedule.delay_days, 7)
  same(new URL(await payoutPage(account, false, BACK)).protocol, 'https:')
})

// For weekly payouts from EzeVo's own balance: what Stripe accepts, and when money can move.
for (const [name, merchant, losses] of [
  ['takes payments and transfers, Stripe carries losses', true, 'stripe'],
  ['takes only transfers, EzeVo carries losses', false, 'application'],
] as const) {
  await step(`a cleaner’s account that ${name}`, async () => {
    const response = await fetch('https://api.stripe.com/v2/core/accounts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${KEY}`,
        'Stripe-Version': '2026-12-16.endive',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contact_email: email,
        dashboard: 'express',
        identity: { country: 'CA', entity_type: 'individual' },
        configuration: {
          ...(merchant && {
            merchant: { mcc: '7349', capabilities: { card_payments: { requested: true } } },
          }),
          recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } },
        },
        defaults: {
          currency: 'cad',
          responsibilities: { fees_collector: 'application', losses_collector: losses },
        },
      }),
    })
    const { id, error } = await response.json()
    if (!response.ok) throw new Error(error?.message)
    accounts.push(id)
    const { settings } = await ask('POST', `accounts/${id}`, {
      'settings[payouts][schedule][interval]': 'weekly',
      'settings[payouts][schedule][weekly_anchor]': 'monday',
    })
    const { capabilities } = await ask('GET', `accounts/${id}`)
    console.log(`      ${JSON.stringify({ capabilities, schedule: settings.payouts.schedule })}`)
  })
}
await step('a payment into EzeVo’s own balance', async () => {
  const paid = await ask('POST', 'payment_intents', {
    amount: '2000',
    currency: 'cad',
    payment_method: 'pm_card_visa',
    'payment_method_types[]': 'card',
    confirm: 'true',
    'expand[]': 'latest_charge.balance_transaction',
  })
  const { created, available_on, fee } = paid.latest_charge.balance_transaction
  const { settings } = await ask('GET', 'account')
  console.log(`      available after ${Math.round((available_on - created) / 86400)} days, fee ${fee}, ` +
    `EzeVo’s own payouts ${JSON.stringify(settings?.payouts?.schedule)}`)
  await ask('POST', 'refunds', { payment_intent: paid.id })
})

// Only a person can fill in Stripe's page, so the payments need an account that someone finished.
const account = await step('a cleaner’s account that is ready for payments', async () => {
  const { data } = await ask('GET', 'accounts?limit=100')
  for (const { charges_enabled, payouts_enabled, country, controller } of data) {
    console.log(`      ${country}, charges ${charges_enabled}, payouts ${payouts_enabled}, ` +
      `dashboard ${controller?.stripe_dashboard?.type}, losses ${controller?.losses?.payments}, fees ${controller?.fees?.payer}`)
  }
  const ready = data.find((a: { charges_enabled: boolean; country: string }) => a.charges_enabled && a.country === 'CA')
  if (!ready) throw new Error('none yet: finish Stripe’s page as a cleaner in the app first')
  return ready.id as string
})

if (account) {
  const card = (await ask('POST', 'payment_methods/pm_card_visa/attach', { customer })).id
  const work = (values: Partial<Work>): Work => ({
    id: crypto.randomUUID(),
    op: 'hold',
    kind: 'visit',
    reference: 'TRIAL',
    amount_cents: 20_000,
    platform_cents: 7_600,
    stripe_payment: null,
    stripe_account: null,
    customer,
    payment_method: card,
    account,
    ...values,
  })
  const payment = (id: string) => ask('GET', `payment_intents/${id}?expand[]=latest_charge`, undefined, account)

  await step('hold $200, then charge $150 of it, with EzeVo’s share', async () => {
    const held = (await carryOut(work({}))) as { stripe_payment: string; stripe_account: string }
    same((await payment(held.stripe_payment)).status, 'requires_capture')
    await carryOut(work({ ...held, op: 'capture', amount_cents: 15_000, platform_cents: 5_700 }))
    const paid = await payment(held.stripe_payment)
    same(paid.status, 'succeeded')
    same(paid.amount_received, 15_000)
    same(paid.latest_charge.application_fee_amount, 5_700)

    await carryOut(work({ ...held, op: 'refund', amount_cents: 5_000, platform_cents: 0 }))
    same((await payment(held.stripe_payment)).latest_charge.amount_refunded, 5_000)
    const fees = await ask('GET', `application_fees?charge=${paid.latest_charge.id}`)
    same(fees.data[0]?.amount_refunded, 1_900)
  })
  await step('hold, then let go', async () => {
    const held = (await carryOut(work({}))) as { stripe_payment: string; stripe_account: string }
    await carryOut(work({ ...held, op: 'release' }))
    same((await payment(held.stripe_payment)).status, 'canceled')
  })
  await step('a tip that goes to the cleaner in full, and its refund', async () => {
    const tip = work({ op: 'charge', kind: 'tip', amount_cents: 1_500, platform_cents: 0 })
    const paid = (await carryOut(tip)) as { stripe_payment: string; stripe_account: string }
    same((await payment(paid.stripe_payment)).amount_received, 1_500)
    await carryOut(work({ ...paid, op: 'refund', kind: 'tip', amount_cents: 1_500, platform_cents: 0 }))
  })
  await step('the same request twice charges once', async () => {
    const twice = work({ op: 'charge', amount_cents: 3_000, platform_cents: 1_000 })
    const [a, b] = [await carryOut(twice), await carryOut(twice)] as { stripe_payment: string }[]
    same(a?.stripe_payment, b?.stripe_payment)
  })
  await step('a card the bank refuses', async () => {
    const bad = (await ask('POST', 'payment_methods/pm_card_chargeCustomerFail/attach', { customer })).id
    const refused = await carryOut(work({ payment_method: bad })).catch((error) => error)
    same(refused instanceof StripeError && refused.refused, true)
  })
  await step('stop a cleaner’s payouts, and start them again', async () => {
    const schedule = async () => (await ask('GET', `accounts/${account}`)).settings.payouts.schedule
    await carryOut(work({ op: 'hold_payouts', kind: 'payouts' }))
    same((await schedule()).interval, 'manual')
    await carryOut(work({ op: 'resume_payouts', kind: 'payouts' }))
    const { interval, delay_days } = await schedule()
    same(`${interval} ${delay_days}`, 'daily 7')
  })
  await step('Stripe’s news reaches EzeVo, and EzeVo accepts the signature', async () => {
    const news = () => ask('GET', 'events?type=payment_intent.canceled&limit=1', undefined, account)
    await until('it to arrive', async () => (await news()).data[0]?.pending_webhooks === 0)
  })
}

for (const id of accounts) await step('delete an account', () => ask('DELETE', `accounts/${id}`))
await step('delete the customer', () => deleteCustomer(customer))
Deno.exit(failed ? 1 : 0)
