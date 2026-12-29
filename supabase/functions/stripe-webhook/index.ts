// News from Stripe. The apps also check for themselves when someone comes back from a Stripe page,
// so this covers people who close that page, and what happens later.
import { env, row, rpc, save } from '../_shared/server.ts'
import { cardFrom, isReady, readEvent } from '../_shared/stripe.ts'

Deno.serve(async (request) => {
  // Stripe signs events of the platform and of connected accounts with different secrets.
  const copy = request.clone()
  const event =
    (await readEvent(request, env('STRIPE_WEBHOOK_SECRET'))) ??
    (await readEvent(copy, env('STRIPE_CONNECT_WEBHOOK_SECRET')))
  if (!event) return new Response(null, { status: 400 })

  const item = event.data.object
  switch (event.type) {
    case 'checkout.session.completed': {
      const known = await row('payment_customers', 'checkout_session', item.id)
      const card = known && (await cardFrom(item.id))
      if (card && card.payment_method !== known.payment_method) {
        const { user_id, stripe_customer } = known
        const { payment_method, brand, last4 } = card
        const card_saved_at = new Date().toISOString()
        await save('payment_customers', {
          user_id,
          stripe_customer,
          payment_method,
          brand,
          last4,
          card_saved_at,
        })
      }
      break
    }
    case 'account.updated': {
      const known = await row('cleaner_accounts', 'stripe_account', item.id)
      if (known) {
        const { cleaner_id, stripe_account } = known
        await save('cleaner_accounts', {
          cleaner_id,
          stripe_account,
          ready: await isReady(stripe_account),
        })
      }
      break
    }
    case 'payment_intent.canceled':
      await rpc('payment_news', { p_stripe_payment: item.id, p_event: 'expired' })
      break
    case 'charge.dispute.closed':
      if (item.status !== 'lost') {
        await rpc('payment_news', { p_stripe_payment: item.payment_intent, p_event: 'dispute_won' })
      }
      break
    case 'charge.dispute.created':
      await rpc('payment_news', { p_stripe_payment: item.payment_intent, p_event: 'disputed' })
      break
  }
  return Response.json({ received: true })
})
