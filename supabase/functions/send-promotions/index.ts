// Delivers the offers waiting in private.promotion_messages, up to 20 each time the database calls.
// Emails go through Resend and texts through Twilio, one after another to stay under their limits.
import { sendEmail } from '../_shared/email.ts'
import { type OfferMessage, offerEmail, offerSms } from '../_shared/offers.ts'
import { env, isDatabase, rpc } from '../_shared/server.ts'

/** Twilio's answer to a number that replied STOP. */
const OPTED_OUT = 21610

/** Returns true when the person has said stop to our number. */
async function sendText(to: string, body: string): Promise<boolean> {
  const account = env('TWILIO_ACCOUNT_SID')
  const from = env('TWILIO_FROM')
  if (!account || !from) throw new Error('Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM')
  const response = await fetch(
    `${env('TWILIO_API_URL') || 'https://api.twilio.com'}/2010-04-01/Accounts/${account}/Messages.json`,
    {
      method: 'POST',
      headers: { Authorization: `Basic ${btoa(`${account}:${env('TWILIO_AUTH_TOKEN')}`)}` },
      body: new URLSearchParams({
        To: to,
        Body: body,
        [from.startsWith('MG') ? 'MessagingServiceSid' : 'From']: from,
      }),
      signal: AbortSignal.timeout(10_000),
    },
  )
  if (response.ok) return false
  const problem = await response.json().catch(() => ({}))
  if (problem.code === OPTED_OUT) return true
  throw new Error(`Twilio ${response.status}: ${problem.code ?? ''} ${problem.message ?? ''}`)
}

async function send(message: OfferMessage): Promise<boolean> {
  if (message.channel === 'sms') {
    if (!message.phone) throw new Error('No phone number')
    return sendText(message.phone, offerSms(message))
  }
  const stop = `${env('PUBLIC_FUNCTIONS_URL')}/stop-promotions?t=${message.token}`
  await sendEmail({
    id: message.id,
    to: message.email,
    ...offerEmail(message),
    // Mail programs show their own unsubscribe button with these.
    headers: message.token
      ? { 'List-Unsubscribe': `<${stop}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
      : undefined,
  })
  return false
}

Deno.serve(async (request) => {
  if (!isDatabase(request)) return new Response(null, { status: 401 })
  const messages: OfferMessage[] = await rpc('take_promotion_messages')
  for (const message of messages) {
    let failure: string | null = null
    let optedOut = false
    try {
      optedOut = await send(message)
      if (optedOut) failure = 'Opted out'
    } catch (e) {
      failure = e instanceof Error ? e.message : String(e)
    }
    await rpc('report_promotion_message', {
      p_id: message.id,
      p_error: failure,
      p_opted_out: optedOut,
    })
  }
  return Response.json({ taken: messages.length })
})
