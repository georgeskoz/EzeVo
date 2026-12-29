import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import {
  APP_NAME,
  type Message,
  type MessageBooking,
  toHtml,
  toText,
  write,
} from '../../../supabase/functions/_shared/messages'
import brand from './brand.json'

const booking: MessageBooking = {
  id: 'b',
  reference: 'HC-1',
  visit_date: '2027-01-15',
  window_start: 11,
  clean_type: 'standard',
  bedrooms: 2,
  bathrooms: 1,
  frequency: 'once',
  cleaner_name: 'Ana',
  cancellation_fee_cents: null,
  street: '1 Example Street',
  unit: '<b>4</b>',
  quote: {
    lines: [{ code: 'base', cents: 19500 }],
    taxes: [{ code: 'hst', cents: 2535 }],
    total: 22035,
  },
  taxes: [{ code: 'hst', name_en: 'HST', name_fr: 'TVH', rate: 13000 }],
  late_cancel_fee_cents: 4500,
  free_cancel_hours: 24,
}
const message = (values: Partial<Message>): Message => ({
  id: 'm',
  kind: 'accepted',
  app: 'customer',
  created_at: '2027-01-01T00:00:00Z',
  email: 'a@example.com',
  language: 'en',
  push_tokens: [],
  data: {},
  booking,
  ...values,
})

test('the emails carry the app’s current name', () => {
  expect(APP_NAME).toBe(brand.name)
})

test('a confirmation says who, when and how much, in both languages', () => {
  const en = toText(write(message({})))
  expect(en).toContain('Ana accepted your clean')
  expect(en).toContain('Friday, January 15, 11:00 AM to 1:00 PM')
  expect(en).toContain('Total: $220.35')
  const fr = toText(write(message({ language: 'fr' })))
  expect(fr).toContain('Ana fera votre ménage')
  expect(fr).toMatch(/TVH: 25,35\s\$/)
})

test('what people typed cannot change the email', () => {
  expect(toHtml(write(message({})), 'en')).toContain('&lt;b&gt;4&lt;/b&gt;')
})

test('every message the database can queue has words', () => {
  const sql = readFileSync(
    new URL('../../../supabase/migrations/20261224000004_notifications.sql', import.meta.url),
    'utf8',
  )
  const list = (pattern: RegExp) =>
    [...(sql.match(pattern)?.[1] ?? '').matchAll(/'(\w+)'/g)].map((m) => m[1] as string)
  const kinds = [
    ...list(/if new\.kind in \(([^)]*'price_requested')\)/)
      .filter((k) => k !== 'cleaner_paused')
      .map((kind) => ({ app: 'customer' as const, kind })),
    ...list(/if new\.kind in \(([^)]*'confirmed')\)/).map((k) => ({
      app: 'cleaner' as const,
      kind: `job_${k}`,
    })),
    ...[...sql.matchAll(/'(customer|cleaner)', '(\w+)'/g)]
      .map((m) => ({ app: m[1] as Message['app'], kind: m[2] as string }))
      .filter((k) => !['cleaner', 'job_'].includes(k.kind)),
    ...['payouts_held', 'payouts_resumed', 'submitted', 'approved', 'sent_back', 'rejected', 'paused'].map((kind) => ({
      app: 'cleaner' as const,
      kind,
    })),
  ]
  expect(kinds.length).toBeGreaterThan(25)
  for (const kind of kinds) {
    for (const language of ['en', 'fr'] as const) {
      const written = write(message({ ...kind, language, data: { document: 'id' } }))
      expect(written.title, kind.kind).not.toBe('')
      expect(toText(written), kind.kind).not.toMatch(/undefined|NaN/)
    }
  }
})

test('a moved visit is told to both sides, in both languages', () => {
  const again = { data: { same_cleaner_first: true } }
  for (const language of ['en', 'fr'] as const) {
    const moved = write(message({ kind: 'moved', language, ...again }))
    const asked = write(message({ kind: 'moved', language }))
    expect(toText(moved)).toContain('HC-1')
    expect(toText(moved)).not.toBe(toText(asked))
    const job = write(message({ kind: 'job_moved', app: 'cleaner', language, data: { date: '2027-01-10' } }))
    expect(toText(job)).toContain(language === 'en' ? 'January 10' : '10 janvier')
  }
})

test('a late cleaner is announced with the minutes, in both languages', () => {
  const late = (language: 'en' | 'fr') =>
    toText(write(message({ kind: 'running_late', language, data: { minutes: 20 } })))
  expect(late('en')).toContain('About 20 minutes later than planned.')
  expect(late('fr')).toContain('Environ 20 minutes de plus que prévu.')
})

test('an Express request says how fast, and when cancelling costs', () => {
  const requested = (language: 'en' | 'fr') =>
    toText(
      write(
        message({
          kind: 'requested',
          language,
          booking: { ...booking, express: true, asap: true, late_cancel_fee_cents: 2500 },
        }),
      ),
    )
  expect(requested('en')).toContain('January 15, as soon as possible')
  expect(requested('en')).toMatch(/Cancel free until a cleaner accepts. After that it costs \$25/)
  expect(requested('fr')).toContain('dès que possible')
  expect(requested('fr')).toContain('Annulation gratuite jusqu’à ce que quelqu’un accepte.')
})

test('a receipt shows our tax numbers, only for the taxes on it', () => {
  const numbers = { gst_hst: '123 RT0001', qst: '456 TQ0001' }
  const taxed = toText(write(message({ booking: { ...booking, tax_numbers: numbers } })))
  expect(taxed).toContain('GST/HST number: 123 RT0001')
  expect(taxed).not.toContain('TQ0001')
  const quote = { lines: [{ code: 'base', cents: 19500 }], taxes: [], total: 19500 }
  const before = toText(write(message({ booking: { ...booking, quote, taxes: [], tax_numbers: null } })))
  expect(before).toContain('Total: $195.00')
  expect(before).not.toMatch(/HST/)
})

test('a statement shows every payment and what the cleaner earned, in both languages', () => {
  const data = {
    month: '2027-01-01', test: false, legal_name: 'Ana Example', hst_number: null,
    lines: [
      { day: '2027-01-05', kind: 'visit' as const, reference: 'HC-1', price: 20000, fee: 5000, pay: 15000, tax: 0 },
      { day: '2027-01-06', kind: 'tip' as const, reference: 'HC-1', price: 0, fee: 0, pay: 1000, tax: 0 },
    ],
    year_price: 20000, year_pay: 16000,
    payouts: [{ day: '2027-01-11', cents: 16000 }],
  }
  const en = toText(write(message({ kind: 'statement', app: 'cleaner', booking: null, data })))
  expect(en).toContain('Your statement for January 2027')
  expect(en).toContain('Jan 5, Clean, HC-1: $200.00 − $50.00 = $150.00')
  expect(en).toContain('You earned: $160.00')
  expect(en).toContain('Sent to you on Jan 11: $160.00')
  expect(en).not.toMatch(/undefined|NaN|sales tax|test/)
  const fr = toText(write(message({ kind: 'statement', app: 'cleaner', language: 'fr', booking: null, data })))
  expect(fr).toContain('Votre relevé : janvier 2027')
  expect(fr).toMatch(/Vous avez gagné: 160,00/)
  expect(fr).toMatch(/Versé le 11 janv\.: 160,00/)
  for (const passed of [true, false]) {
    const warning = toText(write(message({ kind: 'sales_limit', app: 'admin', booking: null, data: { sales_cents: 2450000, passed } })))
    expect(warning).toContain('$24,500.00')
    expect(warning).toMatch(/24\s500,00/)
  }
})

test('a repeat visit is asked about with its day and price, in both languages', () => {
  const asked = (language: 'en' | 'fr') =>
    toText(
      write(
        message({
          kind: 'repeat_asked',
          language,
          data: { visit_date: '2027-01-22', window_start: 11, total_cents: 18730 },
        }),
      ),
    )
  expect(asked('en')).toContain('Friday, January 22, 11:00 AM to 1:00 PM, for $187.30 in total')
  expect(asked('en')).toContain('Nothing is booked until you do')
  expect(asked('fr')).toMatch(/vendredi 22 janvier, de 11 h à 13 h, pour 187,30\s\$/)
})
