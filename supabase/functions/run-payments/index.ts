// Asks Stripe for what the database decided: holds, captures, releases, charges and refunds.
// The database calls this every 10 seconds while there is something to do.
import { isDatabase, rpc } from '../_shared/server.ts'
import { StripeError, type Work, carryOut } from '../_shared/stripe.ts'

Deno.serve(async (request) => {
  if (!isDatabase(request)) return new Response(null, { status: 401 })
  const works: Work[] = await rpc('take_payment_work')
  await Promise.all(
    works.map(async (work) => {
      const { id, op, amount_cents, platform_cents } = work
      const result = await carryOut(work).then(
        (done) => ({ ok: true, ...done }),
        (error) => ({
          ok: false,
          refused: error instanceof StripeError && error.refused,
          error: String(error instanceof Error ? error.message : error).slice(0, 500),
        }),
      )
      await rpc('report_payment', { p_id: id, p_result: { op, amount_cents, platform_cents, ...result } })
    }),
  )
  return Response.json({ taken: works.length })
})
