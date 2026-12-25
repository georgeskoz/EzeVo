import { APP_NAME } from './messages.ts'
import { env, post } from './server.ts'

const FROM = env('EMAIL_FROM') || `${APP_NAME} <hello@example.com>`
const REPLY_TO = env('EMAIL_REPLY_TO')

export async function sendEmail(email: {
  /** The same one sent twice, after a lost answer, arrives once. */
  id: string
  to: string
  subject: string
  html: string
  text: string
  headers?: Record<string, string>
}) {
  const { id, to, subject, html, text, headers } = email
  if (env('RESEND_API_KEY')) {
    await post(
      'https://api.resend.com/emails',
      { from: FROM, to: [to], subject, html, text, headers, ...(REPLY_TO && { reply_to: REPLY_TO }) },
      { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Idempotency-Key': id },
    )
  } else if (env('MAILPIT_URL')) {
    await post(`${env('MAILPIT_URL')}/api/v1/send`, {
      From: { Email: 'hello@example.com', Name: APP_NAME },
      To: [{ Email: to }],
      Subject: subject,
      HTML: html,
      Text: text,
      Headers: headers,
    })
  } else {
    throw new Error('Set RESEND_API_KEY')
  }
}
