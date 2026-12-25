import { expect, test } from 'vitest'
import { type BookEntry, summarizeBooks } from './books'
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
  const none = { gst_hst_number: null, qst_number: null, qst_since: null, income_tax_bps: null }
  await api.saveTaxSettings({ ...none, gst_hst_since: '2026-01-01' })
  expect(await books()).toMatchObject([{ gst_hst: 65, net: 1065 }])
  await api.saveExpense({ ...expense, id: 'b', category: 'office' }, null, 'a')
  expect(await books()).toMatchObject([{ id: 'b', gst_hst: 130, net: 1000 }])
})
