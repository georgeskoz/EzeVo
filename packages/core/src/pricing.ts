import type { Catalogue, Quote, QuoteInput, Setting } from './types'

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
  const city = catalogue.cities.find((c) => c.id === input.cityId)
  const taxRates = catalogue.taxes
    .filter((t) => t.province === city?.province)
    .sort((a, b) => a.sort - b.sort)
  const tax = (cents: number, rate: number) => Math.floor((cents * rate + 50_000) / 100_000)
  const withTax = (cents: number) => taxRates.reduce((sum, t) => sum + tax(cents, t.rate), cents)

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
  const subtotal = lines.reduce((sum, l) => sum + l.cents, 0)

  const minutes =
    value(`minutes_base_${input.bedrooms}`) +
    (input.cleanType === 'standard' ? 0 : value(`minutes_type_${input.cleanType}`)) +
    (extraBathrooms + input.extras.length) * value('minutes_extra')

  let discount: number | null = null
  let repeatTotal: number | null = null
  if (input.frequency !== 'once') {
    discount = value(`repeat_${input.frequency}`)
    repeatTotal = withTax(subtotal - Math.floor((subtotal * discount + 5_000) / 10_000))
  }

  return {
    lines,
    subtotal,
    taxes: taxRates.map((t) => ({ code: t.code, cents: tax(subtotal, t.rate) })),
    total: withTax(subtotal),
    minutes,
    discount_bps: discount,
    repeat_total: repeatTotal,
  }
}
