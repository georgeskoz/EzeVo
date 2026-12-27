import { type Setting, formatHour, formatMoney, formatPercent } from '@marketplace/core'
import { type Words, lang, t } from './lang'

/** `clock` is an hour of the day, 0 to 23. */
export type Unit = '$' | '%' | 'hours' | 'clock'

export interface Row {
  key: string
  label: Words
  unit: Unit
}

export const HOMES: Row[] = [
  { key: 'base_1', label: ['Studio or 1 bedroom (3½)', 'Studio ou 1 chambre (3½)'], unit: '$' },
  { key: 'base_2', label: ['2 bedrooms (4½)', '2 chambres (4½)'], unit: '$' },
  { key: 'base_3', label: ['3 bedrooms (5½)', '3 chambres (5½)'], unit: '$' },
  { key: 'base_4', label: ['4 bedrooms', '4 chambres'], unit: '$' },
]
export const FEES: Row[] = [
  { key: 'late_cancel_fee', label: ['Late-cancellation fee', 'Frais d’annulation tardive'], unit: '$' },
  { key: 'late_cancel_cleaner_share', label: ['Part of it paid to the cleaner', 'Part versée au préposé'], unit: '$' },
  { key: 'free_cancel_hours', label: ['Free to cancel until', 'Annulation gratuite jusqu’à'], unit: 'hours' },
  { key: 'commission', label: ['Service commission', 'Commission de service'], unit: '%' },
]
export const EXPRESS: Row[] = [
  { key: 'express_fee', label: ['Express fee', 'Frais Express'], unit: '$' },
  { key: 'after_hours_rate', label: ['After hours, percent of the price', 'Soir et nuit, pourcentage du prix'], unit: '%' },
  { key: 'after_hours_start', label: ['After hours start at', 'Le soir commence à'], unit: 'clock' },
  { key: 'after_hours_end', label: ['After hours end at', 'La nuit se termine à'], unit: 'clock' },
]
export const EXTRAS: Row[] = [
  { key: 'type_deep', label: ['Deep clean', 'Grand ménage'], unit: '$' },
  { key: 'type_move', label: ['Move-in or move-out', 'Ménage de départ ou d’arrivée'], unit: '$' },
  { key: 'extra_bathroom', label: ['Extra bathroom', 'Salle de bain de plus'], unit: '$' },
  { key: 'extra_oven', label: ['Inside oven', 'Intérieur du four'], unit: '$' },
  { key: 'extra_fridge', label: ['Inside fridge', 'Intérieur du frigo'], unit: '$' },
  { key: 'extra_cabinets', label: ['Inside cabinets', 'Intérieur des armoires'], unit: '$' },
  { key: 'extra_windows', label: ['Interior windows', 'Fenêtres (intérieur)'], unit: '$' },
]
export const REPEATS: Row[] = [
  { key: 'repeat_weekly', label: ['Every week', 'Chaque semaine'], unit: '%' },
  { key: 'repeat_biweekly', label: ['Every 2 weeks', 'Toutes les 2 semaines'], unit: '%' },
  { key: 'repeat_monthly', label: ['Every month', 'Chaque mois'], unit: '%' },
]
export const ROWS = new Map([...HOMES, ...FEES, ...EXPRESS, ...EXTRAS, ...REPEATS].map((r) => [r.key, r]))

export const idOf = (s: Pick<Setting, 'key' | 'city_id'>) => `${s.key}:${s.city_id ?? 'all'}`

const isWhole = (unit: Unit) => unit === 'hours' || unit === 'clock'
const scale = (unit: Unit) => (isWhole(unit) ? 1 : 100)

/** Stored value to what the admin types: 19500 to "195", 1250 to "12.5", or "12,5" in French. */
export const toText = (value: number, unit: Unit) =>
  String(value / scale(unit)).replace('.', t('.', ','))

/** What the admin typed to the stored value, or null if it is not a plain number. */
export function fromText(text: string, unit: Unit): number | null {
  const clean = text.trim().replace(',', '.')
  if (!(isWhole(unit) ? /^\d{1,4}$/ : /^\d{1,6}(\.\d{1,2})?$/).test(clean)) return null
  return Math.round(Number(clean) * scale(unit))
}

/** The database enforces the same limits. */
export function problemWith(key: string, value: number | null): string | null {
  if (value === null) return t('Enter a number.', 'Entrez un nombre.')
  if (key === 'commission') return value > 5000 ? t('At most 50%.', 'Au plus 50 %.') : null
  if (key.startsWith('repeat_')) return value > 9000 ? t('At most 90%.', 'Au plus 90 %.') : null
  if (key === 'free_cancel_hours') return value < 1 || value > 168 ? t('From 1 to 168 hours.', 'De 1 à 168 heures.') : null
  if (key === 'late_cancel_cleaner_share') return null
  if (key === 'express_fee') return value > 100_000 ? t('This is too high.', 'C’est trop élevé.') : null
  if (key === 'after_hours_rate') return value < 10_000 || value > 30_000 ? t('From 100% to 300%. 150% is time and a half.', 'De 100 % à 300 %. 150 % est temps et demi.') : null
  if (key === 'after_hours_start') return value < 12 || value > 23 ? t('From 12 to 23. 17 is 5 PM.', 'De 12 à 23.') : null
  if (key === 'after_hours_end') return value > 11 ? t('From 0 to 11.', 'De 0 à 11.') : null
  if (value === 0) return t('Cannot be zero.', 'Ne peut pas être zéro.')
  if (value > (key === 'late_cancel_fee' ? 100_000 : 1_000_000)) return t('This is too high.', 'C’est trop élevé.')
  return null
}

export function display(key: string, stored: string | null): string {
  if (stored === null) return ''
  const unit = ROWS.get(key)?.unit
  if (!unit) return stored
  const value = Number(stored)
  if (unit === '$') return formatMoney(value, lang)
  if (unit === '%') return formatPercent(value / 100, lang)
  if (unit === 'clock') return formatHour(value, lang)
  return t(`${value} hours`, `${value} heures`)
}
