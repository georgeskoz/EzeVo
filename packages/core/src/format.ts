import type { Lang } from './types'

const NBSP = '\u00a0'

/** Whole dollars lose their cents unless `cents` is asked for. */
export function formatMoney(cents: number, lang: Lang, withCents = cents % 100 !== 0): string {
  const amount = (Math.abs(cents) / 100).toFixed(withCents ? 2 : 0)
  const [whole = '0', fraction] = amount.split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, lang === 'fr' ? NBSP : ',')
  const sign = cents < 0 ? '-' : ''
  if (lang === 'fr') return `${sign}${grouped}${fraction ? `,${fraction}` : ''}${NBSP}$`
  return `${sign}$${grouped}${fraction ? `.${fraction}` : ''}`
}

const decimal = (value: number, lang: Lang) =>
  lang === 'fr' ? String(value).replace('.', ',') : String(value)

export const formatHours = (minutes: number, lang: Lang) =>
  lang === 'fr'
    ? `${decimal(minutes / 60, lang)}${NBSP}h`
    : `${decimal(minutes / 60, lang)} ${minutes === 60 ? 'hour' : 'hours'}`

export const formatPercent = (percent: number, lang: Lang) =>
  lang === 'fr' ? `${decimal(percent, lang)}${NBSP}%` : `${percent}%`
