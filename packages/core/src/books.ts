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
}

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
