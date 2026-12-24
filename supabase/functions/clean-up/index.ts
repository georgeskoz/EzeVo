// Deletes files and Stripe customers that the database no longer needs. The database calls this
// every minute while there is something to delete.
import { deleteFiles, isDatabase, rpc } from '../_shared/server.ts'
import { deleteCustomer } from '../_shared/stripe.ts'

interface CleanUp {
  id: string
  kind: string
  name: string
}

Deno.serve(async (request) => {
  if (!isDatabase(request)) return new Response(null, { status: 401 })
  const all: CleanUp[] = await rpc('take_clean_ups')
  const done: string[] = []
  const attempt = async (items: CleanUp[], work: () => Promise<unknown>) => {
    try {
      await work()
      done.push(...items.map((item) => item.id))
    } catch (error) {
      console.error(error) // The database asks again later.
    }
  }
  const kinds = Map.groupBy(all, (item) => item.kind)
  await Promise.all(
    [...kinds].flatMap(([kind, items]) =>
      kind === 'stripe_customer'
        ? items.map((item) => attempt([item], () => deleteCustomer(item.name)))
        : [attempt(items, () => deleteFiles(kind, items.map((item) => item.name)))],
    ),
  )
  await rpc('finish_clean_ups', { p_ids: done })
  return Response.json({ taken: all.length, done: done.length })
})
