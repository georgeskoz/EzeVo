// Delivers what is waiting in private.outbox. The database calls this every 10 seconds while
// something is waiting. Emails go through Resend and phone notifications through Expo.
import { env, isDatabase, post, rpc } from '../_shared/server.ts'
import { sendEmail } from '../_shared/email.ts'
import { type Message, toHtml, toText, write } from '../_shared/messages.ts'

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
  if (!isDatabase(request)) return new Response(null, { status: 401 })

  const messages: Message[] = await rpc('take_messages')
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
          await sendEmail({
            id: message.id,
            to: message.email,
            subject: written.title,
            html: toHtml(written, message.language),
            text: toText(written),
          })
        }
      } catch (e) {
        failure = e instanceof Error ? e.message : String(e)
      }
      await rpc('report_message', {
        p_id: message.id,
        p_error: failure,
        p_dead_tokens: dead,
      })
    }),
  )
  return Response.json({ taken: messages.length })
})
