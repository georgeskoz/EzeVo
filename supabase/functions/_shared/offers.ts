// The words of every promotion: email, text message and social media post, in English and French.
// The admin pages show the same words before anything is sent.
import { APP_NAME, escape, money } from './messages.ts'

type Lang = 'en' | 'fr'

/** As in packages/core/src/sites.json and brand.json. A test compares them. */
export const DOMAIN = 'ezevo.ca'
export const CITY_SITE: Record<string, string> = {
  toronto: 'toronto',
  ottawa: 'ottawa',
  gatineau: 'ottawa',
  montreal: 'montreal',
}

export interface OfferTerms {
  code: string
  percent_bps: number | null
  amount_cents: number | null
  min_subtotal_cents: number
  /** The last day, included. */
  ends_on: string
  first_booking_only: boolean
}

export interface OfferMessage {
  id: string
  channel: 'email' | 'sms'
  email: string
  /** Null in a test to an admin who never chose to receive offers. */
  phone: string | null
  token: string | null
  city_id: string
  language: Lang
  note: string | null
  mailing_address: string
  promotion: OfferTerms
}

const site = (cityId: string) => `https://${CITY_SITE[cityId] ?? 'toronto'}.${DOMAIN}`
/** Opens the website with the code already filled in. */
export const offerLink = (cityId: string, code: string) => `${site(cityId)}/?code=${code}`
export const stopLink = (cityId: string, token: string | null) => `${site(cityId)}/offers/${token ?? 'test'}`

const short = (cents: number, lang: Lang) => money(cents, lang).replace(/[.,]00(?=\D*$)/, '')
const lastDay = (date: string, lang: Lang) =>
  new Intl.DateTimeFormat(lang === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${date}T12:00:00Z`),
  )

export function offerWords(offer: OfferTerms, lang: Lang) {
  const say = (en: string, fr: string) => (lang === 'fr' ? fr : en)
  const percent = (offer.percent_bps ?? 0) / 100
  const size =
    offer.amount_cents === null
      ? say(`${percent}%`, `${String(percent).replace('.', ',')}\u00a0%`)
      : short(offer.amount_cents, lang)
  const title = offer.first_booking_only
    ? say(`${size} off your first clean`, `${size} de rabais sur votre premier ménage`)
    : say(`${size} off your next clean`, `${size} de rabais sur votre prochain ménage`)
  const how = say(
    `Use the code ${offer.code} when you book, until ${lastDay(offer.ends_on, lang)}.`,
    `Entrez le code ${offer.code} en réservant, jusqu’au ${lastDay(offer.ends_on, lang)}.`,
  )
  const least = short(offer.min_subtotal_cents, lang)
  const rules = [
    offer.min_subtotal_cents > 0 &&
      say(`For cleans of ${least} or more, before tax.`, `Pour un ménage de ${least} ou plus, avant taxes.`),
    say('Once per person.', 'Une fois par personne.'),
  ]
    .filter(Boolean)
    .join(' ')
  return { title, how, rules }
}

/** What to paste under a post on social media. */
export function offerPost(offer: OfferTerms, lang: Lang, cityId: string): string {
  const { title, how, rules } = offerWords(offer, lang)
  return `${title}. ${how} ${rules}\n${offerLink(cityId, offer.code)}`
}

export function offerEmail(message: Omit<OfferMessage, 'id' | 'channel' | 'email' | 'phone'>) {
  const { language: lang, token, city_id, note, mailing_address, promotion } = message
  const say = (en: string, fr: string) => (lang === 'fr' ? fr : en)
  const { title, how, rules } = offerWords(promotion, lang)
  const link = offerLink(city_id, promotion.code)
  const stop = stopLink(city_id, token)
  const book = say('Book with this code', 'Réserver avec ce code')
  const why = say(
    `You receive this because you asked for ${APP_NAME}’s offers.`,
    `Vous recevez ce courriel parce que vous avez demandé les offres d’${APP_NAME}.`,
  )
  const end = say('Stop receiving offers', 'Ne plus recevoir d’offres')
  const lines = [...(note ? [note] : []), how, rules]
  const html = `<!DOCTYPE html><html lang="${lang}-CA"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;background:#F4F7FB"><div style="max-width:520px;margin:0 auto;padding:24px 20px;font:16px/1.5 Arial,sans-serif;color:#13233B"><p style="margin:0 0 20px;font-size:20px;font-weight:700;color:#1F4BD8">${APP_NAME}</p><div style="background:#fff;border:1px solid #D5DDEA;border-radius:16px;padding:22px"><h1 style="margin:0 0 14px;font-size:22px;line-height:1.25">${escape(title)}</h1>${lines.map((l) => `<p style="margin:0 0 14px">${escape(l)}</p>`).join('')}<p style="margin:20px 0 4px"><a href="${link}" style="display:inline-block;background:#1F4BD8;color:#fff;text-decoration:none;font-weight:700;border-radius:12px;padding:14px 22px">${book}</a></p></div><p style="margin:16px 0 0;font-size:13px;color:#52627A">${why} <a href="${stop}" style="color:#52627A">${end}</a></p><p style="margin:8px 0 0;font-size:13px;color:#52627A">${APP_NAME}, ${escape(mailing_address)}. ${DOMAIN}</p></div></body></html>`
  const text = [
    title,
    ...lines,
    `${book}: ${link}`,
    `${why} ${end}: ${stop}`,
    `${APP_NAME}, ${mailing_address}. ${DOMAIN}`,
  ].join('\n\n')
  return { subject: title, html, text }
}

/** Text messages have a small alphabet, and any other letter doubles their price: août becomes aout. */
const plain = (text: string) =>
  text
    .replace(/[’‘]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/œ/g, 'oe')
    .replace(/(?![A-Za-zèéùìòàäöñüÄÖÑÜÉ])\p{Script=Latin}/gu, (letter) => letter.normalize('NFD').charAt(0))

/** Who we are and our address are on the page behind the last link, as the law allows for texts. */
export function offerSms(message: Pick<OfferMessage, 'language' | 'token' | 'city_id' | 'note' | 'promotion'>) {
  const { language: lang, token, city_id, note, promotion } = message
  const { title, how, rules } = offerWords(promotion, lang)
  const stop = stopLink(city_id, token)
  return plain(
    [
      `${APP_NAME}: ${title}.`,
      note,
      how,
      rules,
      offerLink(city_id, promotion.code),
      lang === 'fr' ? `Qui nous sommes et fin des offres : ${stop} ou répondez STOP` : `About us and opt out: ${stop} or reply STOP`,
    ]
      .filter(Boolean)
      .join(' '),
  )
}
