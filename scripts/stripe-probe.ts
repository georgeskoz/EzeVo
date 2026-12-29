const KEY = Deno.env.get('STRIPE_SECRET_KEY') ?? ''
if (!KEY.startsWith('sk_test_')) throw new Error('test only')
async function ask(method: string, path: string, body?: string, extra: Record<string, string> = {}) {
  const r = await fetch(`https://api.stripe.com/${path}`, { method, body, headers: { Authorization: `Bearer ${KEY}`, 'Stripe-Version': '2026-12-16.endive', 'Content-Type': path.startsWith('v2') ? 'application/json' : 'application/x-www-form-urlencoded', ...extra } })
  return r.json()
}
const { id } = await ask('POST', 'v2/core/accounts', JSON.stringify({ contact_email: 'probe@example.com', dashboard: 'express', identity: { country: 'CA', entity_type: 'individual' }, configuration: { merchant: { mcc: '7349', capabilities: { card_payments: { requested: true } } } }, defaults: { currency: 'cad', profile: { product_description: 'Home cleaning' }, responsibilities: { fees_collector: 'application', losses_collector: 'stripe' } } }))
console.log('ok made', !!id)
const now = async () => JSON.stringify((await ask('GET', `v1/accounts/${id}`)).settings?.payouts)
console.log('ok start', await now())
const on = { 'Stripe-Account': id }
for (const [path, body, extra] of [
  [`v1/accounts/${id}`, 'settings[payouts][schedule][interval]=manual', {}],
  [`v1/accounts/${id}`, 'settings[payouts][schedule][interval]=daily', {}],
  [`v1/accounts/${id}`, 'settings[payouts][schedule][interval]=weekly&settings[payouts][schedule][weekly_anchor]=friday', {}],
  ['v1/balance_settings', 'payments[settlement_timing][delay_days_override]=7', on],
  ['v1/balance_settings', 'payments[settlement_timing][delay_days_override]=14', on],
  ['v1/balance_settings', 'payments[payouts][schedule][interval]=manual', on],
  ['v1/balance_settings', 'payments[payouts][schedule][interval]=daily', on],
] as [string, string, Record<string, string>][]) {
  const r = await ask('POST', path, body, extra)
  console.log('ok', body, '=>', r.error ? `ERR ${r.error.message}` : 'yes', await now())
}
console.log('ok balance', JSON.stringify((await ask('GET', 'v1/balance_settings', undefined, on)).payments))
const link = await ask('POST', 'v1/account_links', `account=${id}&type=account_onboarding&refresh_url=https://toronto.ezevo.ca/&return_url=https://toronto.ezevo.ca/`)
console.log('ok link', link.error?.message ?? !!link.url)
const a = await ask('GET', `v1/accounts/${id}`)
console.log('ok due', JSON.stringify(a.requirements?.currently_due), JSON.stringify(a.capabilities))
console.log('ok delete', (await ask('DELETE', `v1/accounts/${id}`)).deleted)
