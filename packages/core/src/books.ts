/** 'tax_...' is money sent to the government: it settles a debt, so it is not a cost. */
export const EXPENSE_CATEGORIES = [
  'software',
  'payment_fees',
  'marketing',
  'insurance',
  'professional',
  'staff',
  'phone',
  'office',
  'equipment',
  'travel',
  'meals',
  'licences',
  'losses',
  'other',
  'tax_gst_hst',
  'tax_qst',
  'tax_income',
] as const
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]

export const isTaxPayment = (category: string) => category.startsWith('tax_')

/**
 * One time money moved, in cents. For income, total = gst_hst + qst + cleaner + net, and net is our
 * share. For an expense, the taxes are what can be claimed back, and net is the cost.
 */
export interface BookEntry {
  id: string
  day: string
  kind: 'visit' | 'late_fee' | 'refund' | 'expense' | 'tax_payment'
  /** The booking's reference, or who was paid. */
  label: string
  category: ExpenseCategory | null
  /** Of the home, or null when an expense is for the whole business. */
  province: string | null
  total: number
  gst_hst: number
  qst: number
  cleaner: number
  net: number
  note: string | null
  receipt_path: string | null
}

export interface Books {
  /** Newest first. */
  entries: BookEntry[]
  /** Sales tax still to send at the end of the period, counted from the first day. */
  owed: { gst_hst: number; qst: number }
}

/** What someone typed for an expense, before any of its tax is claimed back. */
export interface Expense {
  id: string
  paid_on: string
  vendor: string
  category: ExpenseCategory
  province: string | null
  /** With taxes. Below zero is money that came back. */
  total_cents: number
  gst_hst_cents: number
  qst_cents: number
  note: string | null
  receipt_path: string | null
}

export interface TaxSettings {
  gst_hst_number: string | null
  gst_hst_since: string | null
  qst_number: string | null
  qst_since: string | null
  income_tax_bps: number | null
  /** Taxable sales outside EzeVo, of the company and its associates: this quarter, and with the three before it. */
  other_sales_quarter: number | null
  other_sales_year: number | null
  /** The day the settings were last saved with them. */
  other_sales_on: string | null
}

/** What customers paid before tax. */
export interface Sales {
  /** This quarter first, then the four before it. */
  quarters: { start: string; cents: number }[]
  /** Visits booked without tax for a day on which it is due. */
  untaxed: number
}

/** A business may stay unregistered for GST/HST and QST up to this. */
export const SALES_LIMIT = 30_000_00

const plusMonths = (day: string, months: number) => {
  const date = new Date(`${day}T12:00:00Z`)
  date.setUTCMonth(date.getUTCMonth() + months)
  return date.toISOString().slice(0, 10)
}

/** The first days of this quarter and the four before it. */
export function lastQuarters(day: string): string[] {
  const month = Math.floor((Number(day.slice(5, 7)) - 1) / 3) * 3 + 1
  const start = `${day.slice(0, 4)}-${String(month).padStart(2, '0')}-01`
  return [0, 1, 2, 3, 4].map((n) => plusMonths(start, -3 * n))
}

/**
 * Where the company stands against the $30,000 limit.
 * Over it in one quarter, the tax is due at once, from the sale that passes it. Over it in four
 * quarters together, it is due after the month that follows them.
 * https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/2-2/small-suppliers.html
 */
export function salesLimit(sales: Sales, settings: TaxSettings) {
  const cents = sales.quarters.map((q) => q.cents)
  const sum = (from: number, to: number) => cents.slice(from, to).reduce((a, b) => a + b, 0)
  const quarter = (cents[0] ?? 0) + (settings.other_sales_quarter ?? 0)
  const year = sum(0, 4) + (settings.other_sales_year ?? 0)
  const before = sum(1, 5)
  const start = sales.quarters[0]?.start ?? ''
  const most = Math.max(year, before)
  const at = (status: 'ok' | 'near' | 'over', due: string | null = null) => ({ quarter, year, status, due })
  // `due` is the first day on which the tax must be charged; 'now' when it is due already.
  if (quarter > SALES_LIMIT || cents.some((c) => c > SALES_LIMIT)) return at('over', 'now')
  if (before > SALES_LIMIT) return at('over', plusMonths(start, 1))
  if (year > SALES_LIMIT) return at('over', plusMonths(start, 4))
  return at(most >= SALES_LIMIT * 0.8 ? 'near' : 'ok')
}

/** One line of a cleaner's monthly statement, in cents. */
export interface StatementLine {
  id: string
  day: string
  kind: 'visit' | 'late_fee' | 'refund' | 'tip'
  /** The booking's reference. */
  reference: string
  province: string
  /** Before tax and before any promotion. price = fee + pay, except for a tip. */
  price: number
  fee: number
  pay: number
  /** What the customer paid on top. It is never part of the pay. */
  tax: number
  test: boolean
}

/** A weekly payout, by the day it was sent. */
export interface StatementPayout {
  id: string
  day: string
  cents: number
  test: boolean
}

const EMPTY = { price: 0, fee: 0, pay: 0, tips: 0, total: 0, tax: 0 }

/** The totals of a month's lines. `total` is the pay with the tips. */
export const sumStatement = (lines: Omit<StatementLine, 'id' | 'test'>[]) =>
  lines.reduce((sum, l) => {
    const tip = l.price === 0 && l.fee === 0
    return {
      price: sum.price + l.price,
      fee: sum.fee + l.fee,
      pay: sum.pay + (tip ? 0 : l.pay),
      tips: sum.tips + (tip ? l.pay : 0),
      total: sum.total + l.pay,
      tax: sum.tax + l.tax,
    }
  }, EMPTY)

const zero = () => ({ visits: 0, paid: 0, tax: 0, cleaner: 0, share: 0, expenses: 0, profit: 0 })
export type BookTotals = ReturnType<typeof zero>

/** The totals of a period: for everything, by province ('' is the whole business), and by tax. */
export function summarizeBooks(entries: BookEntry[], incomeTaxBps: number | null) {
  const total = zero()
  const provinces = new Map<string, BookTotals>()
  const categories = new Map<ExpenseCategory, number>()
  const taxes = {
    gst_hst: { collected: 0, claimed: 0, sent: 0 },
    qst: { collected: 0, claimed: 0, sent: 0 },
  }
  let meals = 0
  let incomeTaxPaid = 0
  for (const e of entries) {
    if (e.kind === 'tax_payment') {
      if (e.category === 'tax_gst_hst') taxes.gst_hst.sent += e.total
      else if (e.category === 'tax_qst') taxes.qst.sent += e.total
      else incomeTaxPaid += e.total
      continue
    }
    const key = e.province ?? ''
    const own = provinces.get(key) ?? zero()
    provinces.set(key, own)
    const side = e.kind === 'expense' ? 'claimed' : 'collected'
    taxes.gst_hst[side] += e.gst_hst
    taxes.qst[side] += e.qst
    for (const sum of [total, own]) {
      if (e.kind === 'expense') {
        sum.expenses += e.net
        sum.profit -= e.net
      } else {
        if (e.kind === 'visit') sum.visits++
        sum.paid += e.total
        sum.tax += e.gst_hst + e.qst
        sum.cleaner += e.cleaner
        sum.share += e.net
        sum.profit += e.net
      }
    }
    if (e.kind === 'expense' && e.category) {
      categories.set(e.category, (categories.get(e.category) ?? 0) + e.net)
      if (e.category === 'meals') meals += e.net
    }
  }
  return {
    total,
    provinces: [...provinces].sort(([a], [b]) => (a && b ? a.localeCompare(b) : a ? -1 : 1)),
    categories: [...categories].sort(([, a], [, b]) => b - a),
    taxes,
    incomeTaxPaid,
    /** Only half of meals counts as an expense for income tax. Null until a rate is entered. */
    incomeTax:
      incomeTaxBps === null
        ? null
        : Math.round((Math.max(0, total.profit + meals / 2) * incomeTaxBps) / 10_000),
  }
}
