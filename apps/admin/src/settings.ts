import { type Setting, formatMoney, formatPercent } from '@marketplace/core'
import { type Words, lang, t } from './lang'

export type Unit = '$' | '%' | 'hours'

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
export const ROWS = new Map([...HOMES, ...FEES, ...EXTRAS, ...REPEATS].map((r) => [r.key, r]))

export const idOf = (s: Pick<Setting, 'key' | 'city_id'>) => `${s.key}:${s.city_id ?? 'all'}`

const scale = (unit: Unit) => (unit === 'hours' ? 1 : 100)

/** Stored value to what the admin types: 19500 to "195", 1250 to "12.5", or "12,5" in French. */
export const toText = (value: number, unit: Unit) =>
  String(value / scale(unit)).replace('.', t('.', ','))

/** What the admin typed to the stored value, or null if it is not a plain number. */
export function fromText(text: string, unit: Unit): number | null {
  const clean = text.trim().replace(',', '.')
  if (!(unit === 'hours' ? /^\d{1,4}$/ : /^\d{1,6}(\.\d{1,2})?$/).test(clean)) return null
  return Math.round(Number(clean) * scale(unit))
}

/** The database enforces the same limits. */
export function problemWith(key: string, value: number | null): string | null {
  if (value === null) return t('Enter a number.', 'Entrez un nombre.')
  if (key === 'commission') return value > 5000 ? t('At most 50%.', 'Au plus 50 %.') : null
  if (key.startsWith('repeat_')) return value > 9000 ? t('At most 90%.', 'Au plus 90 %.') : null
  if (key === 'free_cancel_hours') return value < 1 || value > 168 ? t('From 1 to 168 hours.', 'De 1 à 168 heures.') : null
  if (key === 'late_cancel_cleaner_share') return null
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
  return t(`${value} hours`, `${value} heures`)
}
