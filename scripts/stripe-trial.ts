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
  account: null,
  ...values,
})
type Paid = { stripe_payment: string; stripe_account: null }
const payment = (id: string) =>
  ask('GET', `payment_intents/${id}?expand[]=latest_charge.balance_transaction`)

const paid = await step('hold $200, then charge $150 of it, into EzeVo’s own balance', async () => {
  const held = (await carryOut(work({}))) as Paid
  same(held.stripe_account, null)
  same((await payment(held.stripe_payment)).status, 'requires_capture')
  await carryOut(work({ ...held, op: 'capture', amount_cents: 15_000, platform_cents: 5_700 }))
  same((await payment(held.stripe_payment)).amount_received, 15_000)
  await until('the balance', async () => !!(await payment(held.stripe_payment)).latest_charge.balance_transaction)
  const { created, available_on, fee } = (await payment(held.stripe_payment)).latest_charge.balance_transaction
  const { settings } = await ask('GET', 'account')
  console.log(`      available after ${Math.round((available_on - created) / 86400)} days, fee ${fee}, ` +
    `EzeVo’s own payouts ${JSON.stringify(settings?.payouts?.schedule)}`)
  return held
})
if (paid) {
  await step('refund $50 of it', async () => {
    await carryOut(work({ ...paid, op: 'refund', amount_cents: 5_000, platform_cents: 0 }))
    same((await payment(paid.stripe_payment)).latest_charge.amount_refunded, 5_000)
  })
}
await step('hold, then let go', async () => {
  const held = (await carryOut(work({}))) as Paid
  await carryOut(work({ ...held, op: 'release' }))
  same((await payment(held.stripe_payment)).status, 'canceled')
})
await step('a tip, and its refund', async () => {
  const tip = work({ op: 'charge', kind: 'tip', amount_cents: 1_500, platform_cents: 0 })
  const tipped = (await carryOut(tip)) as Paid
  same((await payment(tipped.stripe_payment)).amount_received, 1_500)
  await carryOut(work({ ...tipped, op: 'refund', kind: 'tip', amount_cents: 1_500, platform_cents: 0 }))
})
await step('the same request twice charges once', async () => {
  const twice = work({ op: 'charge', amount_cents: 3_000, platform_cents: 1_000 })
  const [a, b] = [await carryOut(twice), await carryOut(twice)] as Paid[]
  same(a?.stripe_payment, b?.stripe_payment)
})
await step('a card the bank refuses', async () => {
  const bad = (await ask('POST', 'payment_methods/pm_card_chargeCustomerFail/attach', { customer })).id
  const refused = await carryOut(work({ payment_method: bad })).catch((error) => error)
  same(refused instanceof StripeError && refused.refused, true)
})
await step('Stripe’s news reaches EzeVo, and EzeVo accepts the signature', async () => {
  const news = () => ask('GET', 'events?type=payment_intent.canceled&limit=1')
  await until('it to arrive', async () => (await news()).data[0]?.pending_webhooks === 0)
})

// Only a person can fill in Stripe's page, so sending money needs an account that someone finished.
const account = await step('a cleaner’s account that is ready to be paid', async () => {
  const { data } = await ask('GET', 'accounts?limit=100')
  for (const { payouts_enabled, capabilities } of data) {
    console.log(`      payouts ${payouts_enabled}, transfers ${capabilities?.transfers}`)
  }
  for (const { id } of data) if (await isReady(id)) return id as string
  throw new Error('none yet: finish Stripe’s page as a cleaner in the app first')
})

if (account && paid) {
  await step('send the cleaner their $62 of it, once', async () => {
    const send = work({ ...paid, op: 'transfer', amount_cents: 6_200, account })
    const [a, b] = [await carryOut(send), await carryOut(send)] as { stripe_transfer: string }[]
    same(a?.stripe_transfer, b?.stripe_transfer)
    same((await ask('GET', `transfers/${a?.stripe_transfer}`)).amount, 6_200)
  })
}

for (const id of accounts) await step('delete an account', () => ask('DELETE', `accounts/${id}`))
await step('delete the customer', () => deleteCustomer(customer))
Deno.exit(failed ? 1 : 0)
