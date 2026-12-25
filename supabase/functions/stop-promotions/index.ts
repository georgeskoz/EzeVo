// The unsubscribe button that mail programs show beside an offer. They send a POST by themselves.
// A person who follows the address instead is asked first, on the website: some mail programs open
// every link to check it, and that must not unsubscribe anyone.
import { DOMAIN } from '../_shared/offers.ts'
import { rpc } from '../_shared/server.ts'

Deno.serve(async (request) => {
  const token = new URL(request.url).searchParams.get('t') ?? ''
  if (request.method !== 'POST') {
    return Response.redirect(`https://toronto.${DOMAIN}/offers/${encodeURIComponent(token)}`, 302)
  }
  await rpc('stop_offers', { p_token: token })
  return new Response(null, { status: 200 })
})
