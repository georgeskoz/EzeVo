import { type BookEntry, type ExpenseCategory, addDays } from '@marketplace/core'
import { type Words, t } from './lang'

export const CATEGORIES: Record<ExpenseCategory, Words> = {
  software: ['Software and hosting', 'Logiciels et hébergement'],
  payment_fees: ['Card payment fees (Stripe)', 'Frais de paiement par carte (Stripe)'],
  marketing: ['Marketing and advertising', 'Marketing et publicité'],
  insurance: ['Insurance', 'Assurances'],
  professional: ['Lawyer and accountant', 'Avocat et comptable'],
  staff: ['Staff and contractors', 'Personnel et sous-traitants'],
  phone: ['Phone and internet', 'Téléphone et internet'],
  office: ['Office and supplies', 'Bureau et fournitures'],
  equipment: ['Equipment', 'Équipement'],
  travel: ['Travel', 'Déplacements'],
  meals: ['Meals and entertainment', 'Repas et représentation'],
  licences: ['Licences and permits', 'Licences et permis'],
  losses: ['Losses and disputes', 'Pertes et contestations'],
  other: ['Other', 'Autre'],
  tax_gst_hst: ['GST/HST sent to the government', 'TPS/TVH versée au gouvernement'],
  tax_qst: ['QST sent to Revenu Québec', 'TVQ versée à Revenu Québec'],
  tax_income: ['Income tax paid', 'Impôt sur le revenu payé'],
}

export const KINDS: Record<BookEntry['kind'], Words> = {
  visit: ['Clean', 'Ménage'],
  late_fee: ['Late-cancellation fee', 'Frais d’annulation tardive'],
  refund: ['Refund', 'Remboursement'],
  expense: ['Expense', 'Dépense'],
  tax_payment: ['Tax payment', 'Paiement de taxes'],
}

export const PERIODS = {
  this_month: ['This month', 'Ce mois-ci'],
  last_month: ['Last month', 'Le mois dernier'],
  this_quarter: ['This quarter', 'Ce trimestre'],
  last_quarter: ['Last quarter', 'Le trimestre dernier'],
  this_year: ['This year', 'Cette année'],
  last_year: ['Last year', 'L’année dernière'],
  custom: ['Other dates', 'Autres dates'],
} satisfies Record<string, Words>
export type Period = keyof typeof PERIODS

/** First and last day of a period, for the day it is now. */
export function daysOf(period: Exclude<Period, 'custom'>, now: string): [from: string, to: string] {
  const year = Number(now.slice(0, 4))
  const month = Number(now.slice(5, 7)) - 1
  const months = period.endsWith('month') ? 1 : period.endsWith('quarter') ? 3 : 12
  const start = Math.floor(month / months) * months - (period.startsWith('last') ? months : 0)
  const first = (m: number) => new Date(Date.UTC(year, m, 1)).toISOString().slice(0, 10)
  return [first(start), addDays(first(start + months), -1)]
}

/** The tax inside an amount that includes it, by tax. `rate` is in thousandths of a percent. */
export function taxInside(total: number, taxes: { code: string; rate: number }[]) {
  const all = taxes.reduce((sum, x) => sum + x.rate, 100_000)
  const part = (qst: boolean) =>
    taxes
      .filter((x) => (x.code === 'qst') === qst)
      .reduce((sum, x) => sum + Math.round((total * x.rate) / all), 0)
  return { gst_hst: part(false), qst: part(true) }
}

/** For the accountant, to open in Excel. */
export function toCsv(entries: BookEntry[]): string {
  const text = (value: string | null) => {
    // A spreadsheet would run a cell that starts with one of these.
    const safe = /^[=+\-@\t\r]/.test(value ?? '') ? `'${value}` : (value ?? '')
    return `"${safe.replaceAll('"', '""')}"`
  }
  const money = (cents: number) => (cents / 100).toFixed(2)
  const head: Words[] = [
    ['Date', 'Date'],
    ['Type', 'Type'],
    ['Booking or supplier', 'Réservation ou fournisseur'],
    ['Category', 'Catégorie'],
    ['Province', 'Province'],
    ['Total', 'Total'],
    ['GST/HST', 'TPS/TVH'],
    ['QST', 'TVQ'],
    ['To the cleaner', 'Au préposé'],
    ['Our share, or cost', 'Notre part, ou coût'],
    ['Note', 'Note'],
  ]
  const rows = entries.map((e) => [
    e.day,
    text(t(...KINDS[e.kind])),
    text(e.label),
    text(e.category && t(...CATEGORIES[e.category])),
    e.province ?? '',
    ...[e.total, e.gst_hst, e.qst, e.cleaner, e.net].map(money),
    text(e.note),
  ])
  // The mark at the start makes Excel read the accents.
  return `\ufeff${[head.map((h) => text(t(...h))), ...rows].map((r) => r.join(',')).join('\r\n')}\r\n`
}
