export type Lang = 'en' | 'fr'

export type ServiceStatus = 'hidden' | 'coming_soon' | 'pilot' | 'active' | 'paused'
export type HomeType = 'condo' | 'apartment' | 'house'
export type CleanType = 'standard' | 'deep' | 'move'
export type Extra = 'oven' | 'fridge' | 'cabinets' | 'windows'
export type Frequency = 'once' | 'weekly' | 'biweekly' | 'monthly'
export type AccessMethod = 'home' | 'concierge' | 'lockbox' | 'door_code'
export type WindowStart = 9 | 11 | 13 | 15
export type BookingStatus =
  | 'requested'
  | 'accepted'
  | 'on_the_way'
  | 'arrived'
  | 'in_progress'
  | 'finished'
  | 'cancelled'
  | 'no_match'

export const HOME_TYPES: HomeType[] = ['condo', 'apartment', 'house']
export const CLEAN_TYPES: CleanType[] = ['standard', 'deep', 'move']
export const EXTRAS: Extra[] = ['oven', 'fridge', 'cabinets', 'windows']
export const FREQUENCIES: Frequency[] = ['once', 'weekly', 'biweekly', 'monthly']
export const ACCESS_METHODS: AccessMethod[] = ['home', 'concierge', 'lockbox', 'door_code']
export const WINDOWS: WindowStart[] = [9, 11, 13, 15]
export const STATUSES: ServiceStatus[] = ['hidden', 'coming_soon', 'pilot', 'active', 'paused']

export interface City {
  id: string
  name_en: string
  name_fr: string
  province: string
  sort: number
}

/** `rate` is in thousandths of a percent: 9.975% is 9975. */
export interface Tax {
  province: string
  code: string
  name_en: string
  name_fr: string
  rate: number
  sort: number
}

export interface Category {
  id: string
  name_en: string
  name_fr: string
  sort: number
  ready: boolean
}

export interface CategoryCity {
  category_id: string
  city_id: string
  status: ServiceStatus
}

export interface PostalPrefix {
  prefix: string
  city_id: string | null
}

/** Prices are in cents and percentages in basis points. Shared settings have no city. */
export interface Setting {
  key: string
  city_id: string | null
  value: number
}

export interface Catalogue {
  cities: City[]
  taxes: Tax[]
  categories: Category[]
  categoryCities: CategoryCity[]
  postalPrefixes: PostalPrefix[]
  settings: Setting[]
}

export interface QuoteInput {
  cityId: string
  bedrooms: number
  bathrooms: number
  cleanType: CleanType
  extras: Extra[]
  frequency: Frequency
}

export interface Quote {
  lines: { code: string; cents: number }[]
  subtotal: number
  taxes: { code: string; cents: number }[]
  total: number
  minutes: number
  discount_bps: number | null
  /** Total for each visit from the second one on; null for a single clean. */
  repeat_total: number | null
}

export interface BookingInput {
  request_id: string
  language: Lang
  contact_name: string
  contact_phone: string
  street: string
  unit: string
  postal_code: string
  city_id: string
  home_type: HomeType
  bedrooms: number
  bathrooms: number
  clean_type: CleanType
  extras: Extra[]
  has_pets: boolean
  customer_has_supplies: boolean
  access_method: AccessMethod
  access_code: string
  notes: string
  photo_paths: string[]
  visit_date: string
  window_start: WindowStart
  frequency: Frequency
}

export interface Booking
  extends Omit<BookingInput, 'request_id' | 'access_code' | 'unit' | 'notes'> {
  id: string
  reference: string
  status: BookingStatus
  created_at: string
  starts_at: string
  unit: string | null
  notes: string | null
  quote: Quote
  total_cents: number
  late_cancel_fee_cents: number
  late_cancel_cleaner_share_cents: number
  free_cancel_hours: number
  cancelled_at: string | null
  cancellation_fee_cents: number | null
}

export interface AdminUser {
  user_id: string
  email: string
  role: 'owner' | 'operator'
  can_edit_prices: boolean
}

export interface SettingChange {
  key: string
  city_id: string | null
  old: number
  value: number
}

export interface HistoryEntry {
  id: number
  changed_at: string
  changed_by_email: string | null
  category_id: string
  item: string
  city_id: string | null
  old_value: string | null
  new_value: string
}
