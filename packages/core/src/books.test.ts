import { expect, test } from 'vitest'
import {
  type BookEntry,
  type TaxSettings,
  lastQuarters,
  salesLimit,
  sumStatement,
  summarizeBooks,
} from './books'
import { createDemoApi } from './demo'

const entry = (e: Partial<BookEntry>): BookEntry => ({
  id: '',
  day: '2026-03-01',
  kind: 'visit',
  label: '',
  category: null,
  province: null,
  total: 0,
  gst_hst: 0,
  qst: 0,
  cleaner: 0,
  net: 0,
  note: null,
  receipt_path: null,
  ...e,
})
const entries = [
  entry({ province: 'QC', total: 22995, gst_hst: 1000, qst: 1995, cleaner: 15000, net: 5000 }),
  entry({ province: 'ON', total: 22600, gst_hst: 2600, cleaner: 15000, net: 5000 }),
  entry({ kind: 'refund', province: 'ON', total: -11300, gst_hst: -1300, cleaner: -7500, net: -2500 }),
  entry({ kind: 'expense', category: 'software', total: 1130, gst_hst: 130, net: 1000 }),
  entry({ kind: 'expense', category: 'meals', province: 'ON', total: 1130, gst_hst: 65, net: 1065 }),
  entry({ kind: 'tax_payment', category: 'tax_gst_hst', total: 900, net: 900 }),
  entry({ kind: 'tax_payment', category: 'tax_income', total: 50, net: 50 }),
]

test('profit is our share less expenses, and never includes tax', () => {
  const books = summarizeBooks(entries, 1000)
  expect(books.total).toEqual({
    visits: 2, paid: 34295, tax: 4295, cleaner: 22500, share: 7500, expenses: 2065, profit: 5435,
  })
  expect(books.provinces.map(([p, t]) => [p, t.profit])).toEqual([['ON', 1435], ['QC', 5000], ['', -1000]])
  expect(books.taxes).toEqual({
    gst_hst: { collected: 2300, claimed: 195, sent: 900 },
    qst: { collected: 1995, claimed: 0, sent: 0 },
  })
  expect(books.incomeTaxPaid).toBe(50)
  // Half of the meals is added back: (5435 + 532.5) at 10%.
  expect(books.incomeTax).toBe(597)
})

test('there is no income tax without a rate, or on a loss', () => {
  expect(summarizeBooks(entries, null).incomeTax).toBeNull()
  expect(summarizeBooks([entry({ kind: 'expense', category: 'other', net: 500 })], 1000).incomeTax).toBe(0)
})

test('the preview claims tax back only once registered', async () => {
  const api = createDemoApi('admin')
  const expense = {
    id: 'a', paid_on: '2026-05-01', vendor: 'Shop', category: 'meals' as const, province: null,
    total_cents: 1130, gst_hst_cents: 130, qst_cents: 0, note: null, receipt_path: null,
  }
  await api.saveExpense(expense, null, null)
  const books = async () => (await api.getBooks('2026-05-01', '2026-05-01', false)).entries
  expect(await books()).toMatchObject([{ gst_hst: 0, net: 1130 }])
  const none = { gst_hst_number: null, qst_number: null, qst_since: null, income_tax_bps: null, other_sales_quarter: null, other_sales_year: null, other_sales_on: null }
  await api.saveTaxSettings({ ...none, gst_hst_since: '2026-01-01' })
  expect(await books()).toMatchObject([{ gst_hst: 65, net: 1065 }])
  await api.saveExpense({ ...expense, id: 'b', category: 'office' }, null, 'a')
  expect(await books()).toMatchObject([{ id: 'b', gst_hst: 130, net: 1000 }])
})

const settings: TaxSettings = {
  gst_hst_number: null, gst_hst_since: null, qst_number: null, qst_since: null, income_tax_bps: null,
  other_sales_quarter: null, other_sales_year: null, other_sales_on: null,
}
/** In thousands of dollars, this quarter first. */
const limit = (thousands: number[], other: Partial<TaxSettings> = {}, day = '2027-02-10') =>
  salesLimit(
    { quarters: lastQuarters(day).map((start, i) => ({ start, cents: (thousands[i] ?? 0) * 100_000 })), untaxed: 0 },
    { ...settings, ...other },
  )

test('knows this quarter and the four before it', () => {
  expect(lastQuarters('2027-02-10')).toEqual(['2027-01-01', '2026-10-01', '2026-07-01', '2026-04-01', '2026-01-01'])
  expect(lastQuarters('2026-12-31')[0]).toBe('2026-10-01')
})

test('the $30,000 limit follows the CRA’s two tests', () => {
  expect(limit([10, 5, 5, 3])).toMatchObject({ status: 'ok', quarter: 1_000_000, year: 2_300_000 })
  expect(limit([10, 5, 5, 4]).status).toBe('near')
  // Exactly $30,000 is not over it
  expect(limit([10, 10, 5, 5]).status).toBe('near')
  // One quarter alone: at once
  expect(limit([31])).toMatchObject({ status: 'over', due: 'now' })
  // The four quarters before this one: from the end of the month that follows them
  expect(limit([0, 10, 10, 10, 1])).toMatchObject({ status: 'over', due: '2027-02-01' })
  // Only with this quarter: from a month after it ends
  expect(limit([10, 10, 10, 1])).toMatchObject({ status: 'over', due: '2027-05-01' })
  // The company's other sales count too
  expect(limit([1], { other_sales_quarter: 0, other_sales_year: 2_950_000 }).status).toBe('over')
  expect(limit([1], { other_sales_quarter: 2_950_000, other_sales_year: 2_950_000 }).due).toBe('now')
})

test('a statement adds up, with tips apart and tax never in the pay', () => {
  const line = { day: '2027-01-05', reference: 'HC-1', province: 'ON' }
  expect(
    sumStatement([
      { ...line, kind: 'visit', price: 20000, fee: 5000, pay: 15000, tax: 2600 },
      { ...line, kind: 'tip', price: 0, fee: 0, pay: 1000, tax: 0 },
      { ...line, kind: 'refund', price: -10000, fee: -2500, pay: -7500, tax: -1300 },
    ]),
  ).toEqual({ price: 10000, fee: 2500, pay: 7500, tips: 1000, total: 8500, tax: 1300 })
})

test('the preview charges tax only once both the number and the date are in', async () => {
  const api = createDemoApi('admin')
  const since = async () => (await api.getCatalogue()).taxes.map((t) => t.since)
  await api.saveTaxSettings({ ...settings, gst_hst_since: '2026-01-01' })
  expect(await since()).toEqual([null, null, null])
  await api.saveTaxSettings({ ...settings, gst_hst_since: '2026-01-01', gst_hst_number: '1' })
  expect(await since()).toEqual(['2026-01-01', '2026-01-01', null])
  await api.saveTaxSettings(settings)
})
