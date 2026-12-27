import { expect, test } from 'vitest'
import { demoCatalogue } from './demo'
import { quoteAt, quoteClean, withPromotion } from './pricing'
import type { QuoteInput } from './types'

const input: QuoteInput = {
  cityId: 'toronto',
  bedrooms: 2,
  bathrooms: 1,
  cleanType: 'standard',
  extras: ['oven'],
  frequency: 'once',
}

test('matches the example on the approved review screen', () => {
  expect(quoteClean(demoCatalogue, input)).toEqual({
    lines: [
      { code: 'base', cents: 19500 },
      { code: 'extra_oven', cents: 3000 },
    ],
    subtotal: 22500,
    taxes: [{ code: 'hst', cents: 2925 }],
    total: 25425,
    minutes: 210,
    discount_bps: null,
    repeat_total: null,
  })
})

test('includes a second bathroom from three bedrooms up', () => {
  const lines = (bedrooms: number, bathrooms: number) =>
    quoteClean(demoCatalogue, { ...input, extras: [], bedrooms, bathrooms }).lines.map((l) => l.code)
  expect(lines(2, 2)).toEqual(['base', 'extra_bathroom'])
  expect(lines(3, 2)).toEqual(['base'])
})

test('discounts repeat visits, never the first', () => {
  const weekly = quoteClean(demoCatalogue, { ...input, extras: [], frequency: 'weekly' })
  expect(weekly.total).toBe(22035)
  expect(weekly.repeat_total).toBe(18730)
})

test('a promotion lowers this visit and its tax, as in 09_promotions.test.sql', () => {
  const quote = quoteClean(demoCatalogue, { ...input, extras: [], frequency: 'weekly' })
  expect(withPromotion(demoCatalogue, 'toronto', quote, 3900)).toMatchObject({
    lines: [
      { code: 'base', cents: 19500 },
      { code: 'promotion', cents: -3900 },
    ],
    subtotal: 15600,
    taxes: [{ code: 'hst', cents: 2028 }],
    total: 17628,
    repeat_total: 18730,
  })
})

test('Express adds a fee, and the evening costs time and a half instead of it', () => {
  // Three hours of work for $195
  const planned = quoteClean(demoCatalogue, { ...input, extras: [] })
  const extra = (start: number, express: boolean) =>
    quoteAt(demoCatalogue, 'toronto', planned, start, express).lines.slice(1)
  expect(extra(11, false)).toEqual([])
  expect(extra(11, true)).toEqual([{ code: 'express', cents: 2500 }])
  expect(extra(17, false)).toEqual([{ code: 'after_hours', cents: 9750 }])
  expect(extra(19, true)).toEqual([{ code: 'after_hours', cents: 9750 }])
  expect(extra(2, true)).toEqual([{ code: 'after_hours', cents: 9750 }])
  // From 3 PM to 6 PM, one hour of the three is after 5 PM
  expect(extra(15, false)).toEqual([{ code: 'after_hours', cents: 3250 }])
  expect(quoteAt(demoCatalogue, 'toronto', planned, 17, false)).toMatchObject({
    subtotal: 29250,
    total: 33053,
  })
})
