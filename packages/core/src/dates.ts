import type { Lang, WindowStart } from './types'

/** All four cities share this time zone. */
export const TIME_ZONE = 'America/Toronto'
export const MAX_DAYS_AHEAD = 90

export function today(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const get = (type: string) => parts.find((p) => p.type === type)?.value
  return `${get('year')}-${get('month')}-${get('day')}`
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Adds the dashes of 1990-05-31 while someone types the digits. */
export function typeDate(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 8)
  return [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6)].filter(Boolean).join('-')
}

export const daysUntil = (date: string, from = today()): number =>
  Math.round((Date.parse(date) - Date.parse(from)) / 86_400_000)

/** The Monday of that week. */
export const weekStart = (date: string): string =>
  addDays(date, -((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7))

export function formatDate(
  date: string,
  lang: Lang,
  options: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric' },
): string {
  return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-CA' : 'en-CA', {
    ...options,
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`))
}

export function formatWindow(start: WindowStart, lang: Lang): string {
  const end = start + 2
  if (lang === 'fr') return `${start}\u00a0h à ${end}\u00a0h`
  const hour = (h: number) => `${h > 12 ? h - 12 : h}:00`
  const half = (h: number) => (h < 12 ? 'AM' : 'PM')
  return half(start) === half(end)
    ? `${hour(start)} to ${hour(end)}\u00a0${half(end)}`
    : `${hour(start)}\u00a0${half(start)} to ${hour(end)}\u00a0${half(end)}`
}
