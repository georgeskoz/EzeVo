import { expect, test } from 'vitest'
import { demoCatalogue } from './demo'
import { quoteClean, withPromotion } from './pricing'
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
