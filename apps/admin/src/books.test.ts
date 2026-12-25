import type { BookEntry } from '@marketplace/core'
import { expect, test } from 'vitest'
import { daysOf, taxInside, toCsv } from './books'

test('periods start and end on the right day', () => {
  expect(daysOf('this_month', '2026-12-25')).toEqual(['2026-12-01', '2026-12-31'])
  expect(daysOf('last_month', '2027-01-05')).toEqual(['2026-12-01', '2026-12-31'])
  expect(daysOf('this_quarter', '2026-05-31')).toEqual(['2026-04-01', '2026-06-30'])
  expect(daysOf('last_quarter', '2027-02-01')).toEqual(['2026-10-01', '2026-12-31'])
  expect(daysOf('last_year', '2026-12-25')).toEqual(['2025-01-01', '2025-12-31'])
})

test('finds the tax inside a total', () => {
  expect(taxInside(11300, [{ code: 'hst', rate: 13000 }])).toEqual({ gst_hst: 1300, qst: 0 })
  const quebec = [{ code: 'gst', rate: 5000 }, { code: 'qst', rate: 9975 }]
  expect(taxInside(11498, quebec)).toEqual({ gst_hst: 500, qst: 998 })
})

test('the file for the accountant is safe to open', () => {
  const entry: BookEntry = {
    id: '1', day: '2026-05-01', kind: 'expense', label: '=1+1 "x"', category: 'office', province: null,
    total: 11300, gst_hst: 1300, qst: 0, cleaner: 0, net: 10000, note: null, receipt_path: null,
  }
  expect(toCsv([entry]).split('\r\n')[1]).toBe(
    `2026-05-01,"Expense","'=1+1 ""x""","Office and supplies",,113.00,13.00,0.00,0.00,100.00,""`,
  )
})
