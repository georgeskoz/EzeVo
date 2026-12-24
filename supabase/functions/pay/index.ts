// What the apps ask about cards and payouts. Everything typed is typed on Stripe's own pages.
import { env, row, save, signedInUser } from '../_shared/server.ts'
import {
  cardFrom,
  cardPage,
  createAccount,
  createCustomer,
  isReady,
  payoutPage,
} from '../_shared/stripe.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Stripe sends people back to a web address, which then opens the app.
const isOurs = (address: string) =>
  env('APP_ADDRESSES')
    .split(',')
    .some((ours) => ours && `${address}/`.startsWith(ours))
const wayBack = (address: string) =>
  `${env('PUBLIC_FUNCTIONS_URL') || `${env('SUPABASE_URL')}/functions/v1`}/pay?back=${encodeURIComponent(address)}`

async function answer(
  user: { id: string; email: string },
  body: { action: string; back: string; language: 'en' | 'fr' },
) {
  if (body.action === 'card_page') {
    const known = await row('payment_customers', 'user_id', user.id)
    const customer = known?.stripe_customer ?? (await createCustomer(user.id, user.email))
    const page = await cardPage(customer, body.language, wayBack(body.back))
    await save('payment_customers', {
      user_id: user.id,
      stripe_customer: customer,
      checkout_session: page.id,
    })
    return { url: page.url }
  }
  if (body.action === 'check_card') {
    const known = await row('payment_customers', 'user_id', user.id)
    const card = known?.checkout_session && (await cardFrom(known.checkout_session))
    if (card && card.payment_method !== known.payment_method) {
      await save('payment_customers', {
        user_id: user.id,
        stripe_customer: known.stripe_customer,
        payment_method: card.payment_method,
        brand: card.brand,
        last4: card.last4,
        card_saved_at: new Date().toISOString(),
      })
    }
    return {}
  }

  const cleaner = await row('cleaners', 'user_id', user.id)
  if (cleaner?.status !== 'approved') return null
  const known = await row('cleaner_accounts', 'cleaner_id', user.id)
  if (body.action === 'payout_page') {
    const account = known?.stripe_account ?? (await createAccount(user.id, user.email))
    if (!known) await save('cleaner_accounts', { cleaner_id: user.id, stripe_account: account })
    return { url: await payoutPage(account, known?.ready ?? false, wayBack(body.back)) }
  }
  if (body.action === 'check_payouts') {
    if (known) {
      const { stripe_account } = known
      const ready = await isReady(stripe_account)
      await save('cleaner_accounts', { cleaner_id: user.id, stripe_account, ready })
    }
    return {}
  }
  return null
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: CORS })
  if (request.method === 'GET') {
    const back = new URL(request.url).searchParams.get('back') ?? ''
    return isOurs(back)
      ? new Response(null, { status: 302, headers: { Location: back } })
      : new Response(null, { status: 400 })
  }
  const user = await signedInUser(request)
  if (!user) return new Response(null, { status: 401, headers: CORS })
  try {
    const body = await request.json()
    if (body.back && !isOurs(body.back)) throw new Error(`Add ${body.back} to APP_ADDRESSES`)
    const result = await answer(user, body)
    return Response.json(result ?? {}, { status: result ? 200 : 400, headers: CORS })
  } catch (error) {
    console.error(error)
    return new Response(null, { status: 500, headers: CORS })
  }
})
