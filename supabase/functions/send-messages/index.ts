// Delivers what is waiting in private.outbox. The database calls this every 10 seconds while
// something is waiting. Emails go through Resend and phone notifications through Expo.
import { APP_NAME, type Message, toHtml, toText, write } from '../_shared/messages.ts'

const env = (name: string) => Deno.env.get(name) ?? ''
const FROM = env('EMAIL_FROM') || `${APP_NAME} <hello@example.com>`
const REPLY_TO = env('EMAIL_REPLY_TO')

const post = async (url: string, body: unknown, headers: Record<string, string> = {}) => {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`${new URL(url).host} ${response.status}: ${text.slice(0, 200)}`)
  return text ? JSON.parse(text) : null
}

const database = (name: string, values: Record<string, unknown> = {}) =>
  post(`${env('SUPABASE_URL')}/rest/v1/rpc/${name}`, values, {
    apikey: env('SUPABASE_SERVICE_ROLE_KEY'),
    Authorization: `Bearer ${env('SUPABASE_SERVICE_ROLE_KEY')}`,
  })

async function sendEmail(message: Message, subject: string, html: string, text: string) {
  if (env('RESEND_API_KEY')) {
    await post(
      'https://api.resend.com/emails',
      { from: FROM, to: [message.email], subject, html, text, ...(REPLY_TO && { reply_to: REPLY_TO }) },
      // The same message sent twice, after a lost answer, arrives once.
      { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Idempotency-Key': message.id },
    )
  } else if (env('MAILPIT_URL')) {
    await post(`${env('MAILPIT_URL')}/api/v1/send`, {
      From: { Email: 'hello@example.com', Name: APP_NAME },
      To: [{ Email: message.email }],
      Subject: subject,
      HTML: html,
      Text: text,
    })
  } else {
    throw new Error('Set RESEND_API_KEY')
  }
}

/** Returns the phones that no longer have the app. */
async function sendPush(message: Message, title: string, body: string): Promise<string[]> {
  const { data } = await post(
    'https://exp.host/--/api/v2/push/send',
    message.push_tokens.map((to) => ({
      to,
      title,
      body,
      sound: 'default',
      priority: 'high',
      channelId: 'default',
      data: { bookingId: message.booking?.id, kind: message.kind },
    })),
    env('EXPO_ACCESS_TOKEN') ? { Authorization: `Bearer ${env('EXPO_ACCESS_TOKEN')}` } : {},
  )
  return message.push_tokens.filter((_, i) => data[i]?.details?.error === 'DeviceNotRegistered')
}

Deno.serve(async (request) => {
  const key = env('SEND_MESSAGES_KEY')
  if (!key || request.headers.get('x-send-key') !== key) return new Response(null, { status: 401 })

  const messages: Message[] = await database('take_messages')
  await Promise.all(
    messages.map(async (message) => {
      let dead: string[] = []
      let failure: string | null = null
      try {
        const written = write(message)
        // An offer or an "on the way" that is hours late would only confuse.
        const late = Date.now() - Date.parse(message.created_at) > 2 * 3_600_000
        if (!written.alwaysEmail && late) throw new Error('Too late to send')
        const push = message.push_tokens.length > 0 && !written.emailOnly
        if (push) {
          const sending = sendPush(message, written.title, written.lines[0] ?? '')
          // When an email carries the same news, a failed notification is not worth a retry.
          dead = await (written.alwaysEmail ? sending.catch(() => []) : sending)
        }
        const reached = push && dead.length < message.push_tokens.length
        if (written.alwaysEmail || !reached) {
          await sendEmail(message, written.title, toHtml(written, message.language), toText(written))
        }
      } catch (e) {
        failure = e instanceof Error ? e.message : String(e)
      }
      await database('report_message', {
        p_id: message.id,
        p_error: failure,
        p_dead_tokens: dead,
      })
    }),
  )
  return Response.json({ taken: messages.length })
})
