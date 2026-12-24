import type { Setting } from '@marketplace/core'

export type Unit = '$' | '%' | 'hours'

export interface Row {
  key: string
  label: string
  unit: Unit
}

export const HOMES: Row[] = [
  { key: 'base_1', label: 'Studio or 1 bedroom (3½)', unit: '$' },
  { key: 'base_2', label: '2 bedrooms (4½)', unit: '$' },
  { key: 'base_3', label: '3 bedrooms (5½)', unit: '$' },
  { key: 'base_4', label: '4 bedrooms', unit: '$' },
]
export const FEES: Row[] = [
  { key: 'late_cancel_fee', label: 'Late-cancellation fee', unit: '$' },
  { key: 'late_cancel_cleaner_share', label: 'Part of it paid to the cleaner', unit: '$' },
  { key: 'free_cancel_hours', label: 'Free to cancel until', unit: 'hours' },
  { key: 'commission', label: 'Service commission', unit: '%' },
]
export const EXTRAS: Row[] = [
  { key: 'type_deep', label: 'Deep clean', unit: '$' },
  { key: 'type_move', label: 'Move-in or move-out', unit: '$' },
  { key: 'extra_bathroom', label: 'Extra bathroom', unit: '$' },
  { key: 'extra_oven', label: 'Inside oven', unit: '$' },
  { key: 'extra_fridge', label: 'Inside fridge', unit: '$' },
  { key: 'extra_cabinets', label: 'Inside cabinets', unit: '$' },
  { key: 'extra_windows', label: 'Interior windows', unit: '$' },
]
export const REPEATS: Row[] = [
  { key: 'repeat_weekly', label: 'Every week', unit: '%' },
  { key: 'repeat_biweekly', label: 'Every 2 weeks', unit: '%' },
  { key: 'repeat_monthly', label: 'Every month', unit: '%' },
]
export const ROWS = new Map([...HOMES, ...FEES, ...EXTRAS, ...REPEATS].map((r) => [r.key, r]))

export const idOf = (s: Pick<Setting, 'key' | 'city_id'>) => `${s.key}:${s.city_id ?? 'all'}`

const scale = (unit: Unit) => (unit === 'hours' ? 1 : 100)

/** Stored value to what the admin types: 19500 to "195", 1250 to "12.5". */
export const toText = (value: number, unit: Unit) => String(value / scale(unit))

/** What the admin typed to the stored value, or null if it is not a plain number. */
export function fromText(text: string, unit: Unit): number | null {
  const clean = text.trim().replace(',', '.')
  if (!(unit === 'hours' ? /^\d{1,4}$/ : /^\d{1,6}(\.\d{1,2})?$/).test(clean)) return null
  return Math.round(Number(clean) * scale(unit))
}

/** The database enforces the same limits. */
export function problemWith(key: string, value: number | null): string | null {
  if (value === null) return 'Enter a number.'
  if (key === 'commission') return value > 5000 ? 'At most 50%.' : null
  if (key.startsWith('repeat_')) return value > 9000 ? 'At most 90%.' : null
  if (key === 'free_cancel_hours') return value < 1 || value > 168 ? 'From 1 to 168 hours.' : null
  if (key === 'late_cancel_cleaner_share') return null
  if (value === 0) return 'Cannot be zero.'
  if (value > (key === 'late_cancel_fee' ? 100_000 : 1_000_000)) return 'This is too high.'
  return null
}

export function display(key: string, stored: string | null): string {
  if (stored === null) return ''
  const unit = ROWS.get(key)?.unit
  if (!unit) return stored.replace('_', ' ')
  const text = toText(Number(stored), unit)
  return unit === '$' ? `$${text}` : unit === '%' ? `${text}%` : `${text} hours`
}
