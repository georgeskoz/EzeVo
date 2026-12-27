import type { Catalogue, Quote, QuoteInput, Setting } from './types'

const tax = (cents: number, rate: number) => Math.floor((cents * rate + 50_000) / 100_000)
const taxesIn = (catalogue: Catalogue, cityId: string) => {
  const city = catalogue.cities.find((c) => c.id === cityId)
  return catalogue.taxes
    .filter((t) => t.province === city?.province)
    .sort((a, b) => a.sort - b.sort)
}

export function settingValue(settings: Setting[], key: string, cityId: string): number {
  const row = settings.find((s) => s.key === key && (s.city_id === null || s.city_id === cityId))
  if (!row) throw new Error(`Missing setting ${key} for ${cityId}`)
  return row.value
}

export const includedBathrooms = (bedrooms: number) => (bedrooms <= 2 ? 1 : 2)

/**
 * The price shown while the customer fills in the form. The database works it out again with
 * quote_clean() and refuses the booking if the two differ, so keep them the same.
 */
export function quoteClean(catalogue: Catalogue, input: QuoteInput): Quote {
  const value = (key: string) => settingValue(catalogue.settings, key, input.cityId)

  const extraBathrooms = Math.max(0, input.bathrooms - includedBathrooms(input.bedrooms))
  const lines = [{ code: 'base', cents: value(`base_${input.bedrooms}`) }]
  if (input.cleanType !== 'standard') {
    lines.push({ code: `type_${input.cleanType}`, cents: value(`type_${input.cleanType}`) })
  }
  if (extraBathrooms > 0) {
    lines.push({ code: 'extra_bathroom', cents: extraBathrooms * value('extra_bathroom') })
  }
  for (const extra of ['oven', 'fridge', 'cabinets', 'windows'] as const) {
    if (input.extras.includes(extra)) {
      lines.push({ code: `extra_${extra}`, cents: value(`extra_${extra}`) })
    }
  }

  const minutes =
    value(`minutes_base_${input.bedrooms}`) +
    (input.cleanType === 'standard' ? 0 : value(`minutes_type_${input.cleanType}`)) +
    (extraBathrooms + input.extras.length) * value('minutes_extra')

  const repeats = input.frequency !== 'once'
  const work: Quote = {
    lines,
    subtotal: 0,
    taxes: [],
    total: 0,
    minutes,
    discount_bps: repeats ? value(`repeat_${input.frequency}`) : null,
    repeat_total: repeats ? 0 : null,
  }
  return quoteAt(catalogue, input.cityId, work, input.start ?? 9, input.express ?? false)
}

/** How much of a visit falls after hours, counted from the start of the arrival window. */
export function afterHoursMinutes(
  settings: Setting[],
  cityId: string,
  start: number,
  minutes: number,
): number {
  const from = start * 60
  const to = from + minutes
  const evening = settingValue(settings, 'after_hours_start', cityId) * 60
  const morning = settingValue(settings, 'after_hours_end', cityId) * 60
  return (
    Math.max(0, Math.min(to, morning) - from) +
    Math.max(0, Math.min(to, 24 * 60 + morning) - Math.max(from, evening))
  )
}

/** Is this hour of the day itself at the higher rate? */
export const isAfterHours = (settings: Setting[], cityId: string, hour: number) =>
  hour >= settingValue(settings, 'after_hours_start', cityId) ||
  hour < settingValue(settings, 'after_hours_end', cityId)

/**
 * The same work at another hour. The higher rate and the Express fee are never both charged: the
 * larger one is. As private.quote_at() does.
 */
export function quoteAt(
  catalogue: Catalogue,
  cityId: string,
  quote: Quote,
  start: number,
  express: boolean,
  promoCents = 0,
): Quote {
  const value = (key: string) => settingValue(catalogue.settings, key, cityId)
  const taxRates = taxesIn(catalogue, cityId)
  const withTax = (cents: number) => taxRates.reduce((sum, t) => sum + tax(cents, t.rate), cents)

  const lines = quote.lines.filter(
    (l) => !['after_hours', 'express', 'repeat_discount', 'promotion'].includes(l.code),
  )
  const work = lines.reduce((sum, l) => sum + l.cents, 0)
  const late = afterHoursMinutes(catalogue.settings, cityId, start, quote.minutes)
  const afterHours = Math.floor(
    (2 * work * (value('after_hours_rate') - 10_000) * late + 10_000 * quote.minutes) /
      (20_000 * quote.minutes),
  )
  const expressFee = express ? value('express_fee') : 0
  if (afterHours > 0 && afterHours >= expressFee) {
    lines.push({ code: 'after_hours', cents: afterHours })
  } else if (expressFee > 0) {
    lines.push({ code: 'express', cents: expressFee })
  }

  const full = lines.reduce((sum, l) => sum + l.cents, 0)
  const discount = Math.floor((full * (quote.discount_bps ?? 0) + 5_000) / 10_000)
  if (quote.lines.some((l) => l.code === 'repeat_discount')) {
    lines.push({ code: 'repeat_discount', cents: -discount })
  }
  if (promoCents > 0) lines.push({ code: 'promotion', cents: -promoCents })
  const subtotal = lines.reduce((sum, l) => sum + l.cents, 0)
  return {
    ...quote,
    lines,
    subtotal,
    taxes: taxRates.map((t) => ({ code: t.code, cents: tax(subtotal, t.rate) })),
    total: withTax(subtotal),
    repeat_total: quote.repeat_total === null ? null : withTax(full - discount),
  }
}

/** The same price with a discount before tax, on this visit only. As quote_with_promotion() does. */
export function withPromotion(
  catalogue: Catalogue,
  cityId: string,
  quote: Quote,
  cents: number,
): Quote {
  const subtotal = quote.subtotal - cents
  const taxes = taxesIn(catalogue, cityId).map((t) => ({
    code: t.code,
    cents: tax(subtotal, t.rate),
  }))
  return {
    ...quote,
    lines: [...quote.lines, { code: 'promotion', cents: -cents }],
    subtotal,
    taxes,
    total: taxes.reduce((sum, t) => sum + t.cents, subtotal),
  }
}
