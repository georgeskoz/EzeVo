export type Lang = 'en' | 'fr'

export type ServiceStatus = 'hidden' | 'coming_soon' | 'pilot' | 'active' | 'paused'
export type HomeType = 'condo' | 'apartment' | 'house'
export type CleanType = 'standard' | 'deep' | 'move'
export type Extra = 'oven' | 'fridge' | 'cabinets' | 'windows'
export type Frequency = 'once' | 'weekly' | 'biweekly' | 'monthly'
export type AccessMethod = 'home' | 'concierge' | 'lockbox' | 'door_code'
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
/** Arrival windows of two hours, by their first hour. Cleaners choose among these for each weekday. */
export const DAY_WINDOWS = [9, 11, 13, 15]
/** Only for cleaners who take after-hours jobs. */
export const EVENING_WINDOWS = [17, 19, 21, 23]
export const STATUSES: ServiceStatus[] = ['hidden', 'coming_soon', 'pilot', 'active', 'paused']

export type CleanerStatus = 'draft' | 'submitted' | 'approved' | 'paused' | 'rejected'
export type DocumentKind = 'id' | 'selfie' | 'record_check' | 'insurance' | 'profile_photo'
export type Task =
  | 'floors'
  | 'dust'
  | 'kitchen'
  | 'appliances'
  | 'bathroom'
  | 'bins'
  | 'baseboards'
  | 'cabinet_fronts'
  | 'under_furniture'
  | 'walls'
  | 'vents'
  | 'behind_appliances'
  | `extra_${Extra}`

export const DOCUMENT_KINDS: DocumentKind[] = [
  'id',
  'selfie',
  'record_check',
  'insurance',
  'profile_photo',
]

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
  /** The first day of a visit that is taxed, or null while we do not charge it. */
  since: string | null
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

/** The part of a city a cleaner chooses to work in. */
export interface ServiceArea {
  id: string
  city_id: string
  name_en: string
  name_fr: string
  prefixes: string[]
  sort: number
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
  areas: ServiceArea[]
  settings: Setting[]
  /** 'test' uses Stripe's test cards. There is no real mode yet. */
  paymentMode: PaymentMode
}

export type PaymentMode = 'off' | 'test'

export interface QuoteInput {
  cityId: string
  bedrooms: number
  bathrooms: number
  cleanType: CleanType
  extras: Extra[]
  frequency: Frequency
  /** The hour the visit starts from, in the city. */
  start?: number
  express?: boolean
  /** The day of the visit, which decides the tax. Today, when it is not chosen yet. */
  day?: string | null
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
  /** May the cleaner photograph the finished kitchen and bathroom? */
  photo_consent: boolean
  access_method: AccessMethod
  access_code: string
  notes: string
  photo_paths: string[]
  visit_date: string
  /** For a visit as soon as possible, the hour in which it is asked for. */
  window_start: number
  /** Today, for a fee. */
  express: boolean
  /** An Express visit without an arrival window. */
  asap: boolean
  frequency: Frequency
  promo_code: string | null
  /** Someone who has cleaned here before, to ask first. */
  cleaner_id: string | null
}

export interface Booking
  extends Omit<
    BookingInput,
    'request_id' | 'access_code' | 'unit' | 'notes' | 'promo_code' | 'cleaner_id'
  > {
  id: string
  customer_id: string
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
  cancel_reason: CancelReason | null
  cleaner_id: string | null
  offers_until: string
  /** Until then, only the cleaner who came before is asked. */
  preferred_until: string | null
  tasks: Task[]
  tasks_done: Task[]
  /** Up to three tasks that matter most to the customer. */
  focus: Task[]
  /** What the cleaner last announced for this visit. */
  late_minutes: number | null
  finished_at: string | null
  confirmed_at: string | null
  finish_photos: FinishPhotos
  price_requests: PriceRequest[]
  problems: Problem[]
  /** For repeat cleans: the series this visit belongs to. */
  plan: { id: string; stopped_at: string | null } | null
  /** Was the booking made while payments were on? */
  payment_required: boolean
  payments: Payment[]
}

export interface Payment {
  id: string
  kind: 'visit' | 'late_fee' | 'tip'
  /** 'held' is reserved on the card; 'captured' is paid. */
  status: 'pending' | 'held' | 'captured' | 'released' | 'failed'
  amount_cents: number
  captured_cents: number
  refunded_cents: number
  created_at: string
}

export interface AdminPayment extends Payment {
  booking_id: string
  reference: string
  platform_cents: number
  refund_pending_cents: number
  disputed_at: string | null
  last_error: string | null
  /** We stopped trying: a person has to look. */
  stuck: boolean
}

export interface SavedCard {
  brand: string
  last4: string
}

/** 'held' while a customer's report about a paid visit is open. */
export type PayoutStatus = 'none' | 'started' | 'ready' | 'held'

export interface Payout {
  id: string
  /** The Monday it is for. It pays the visits before that day. */
  week: string
  amount_cents: number
  sent_at: string | null
}

export interface MyPayouts {
  next_day: string
  next_cents: number
  /** Waits until a report about the visit is settled. */
  waiting_cents: number
  /** The latest first. */
  payouts: Payout[]
}

export interface AdminPayouts {
  next_day: string
  /** All we still owe the cleaners. */
  owed_cents: number
  waiting_cents: number
  payouts: (Payout & {
    cleaner: string
    visits: number
    /** We stopped trying: a person has to look. */
    stuck: boolean
    last_error: string | null
  })[]
}

export interface JobPayment {
  /** The customer's card has not worked yet. */
  waiting: boolean
  paid: boolean
  tip_cents: number
}

export type CancelReason = 'customer' | 'no_access' | 'cleaner_left' | 'payment_failed'
export type FinishPhotos = { kitchen?: string; bathroom?: string }

export interface PriceRequest {
  id: string
  extra_cents: number
  reason: string
  status: 'pending' | 'approved' | 'declined'
}

export interface Problem {
  id: string
  kind: 'missed' | 'damage' | 'left' | 'conduct'
  reported_by: string
  details: string
  photo_paths: string[]
  created_at: string
  resolved_at: string | null
  resolution: string | null
}

/** Who is coming, as the customer sees them. */
export interface MyCleaner {
  name: string
  languages: Lang[]
  phone: string | null
  photo_path: string | null
  checks: DocumentKind[]
  rating: Rating
  compliments: ComplimentCount[]
}

/** Someone who has finished a visit for this customer, and still works with us. */
export interface PastCleaner {
  id: string
  name: string
  visits: number
  last_visit: string
  photo_path: string | null
  rating: Rating
}

export interface Milestones {
  jobs: number
  returning_customers: number
  five_stars: number
  compliments: ComplimentCount[]
}

/** `average` is null while there are no reviews to show. */
export interface Rating {
  average: number | null
  count: number
}

export type Compliment = (typeof COMPLIMENTS)[number]
export const COMPLIMENTS = ['on_time', 'thorough', 'friendly', 'careful', 'communicates'] as const

export interface ComplimentCount {
  kind: Compliment
  count: number
}

export const LATE_MINUTES = [10, 20, 30, 45]

export interface Review {
  rating: number
  comment: string | null
  /** Only from a customer to a cleaner. */
  compliments: Compliment[]
}

export interface BookingReviews {
  mine: Review | null
  /** Null until both sides have written, or 14 days have passed. */
  theirs: Review | null
  /** Can a review still be written? */
  open: boolean
}

export interface AdminReview extends Review {
  booking_id: string
  reference: string
  author: 'customer' | 'cleaner'
  cleaner_id: string
  created_at: string
  hidden_reason: string | null
}

export interface ChatMessage {
  id: string
  mine: boolean
  body: string
  created_at: string
  read: boolean
}

export interface Chat {
  open: boolean
  messages: ChatMessage[]
}

export interface Position {
  latitude: number
  longitude: number
  updated_at: string
}

export type ApplicationWarning =
  | 'same_person'
  | 'same_phone'
  | 'same_file'
  | 'reference_is_cleaner'

export interface CleanerDetails {
  display_name: string
  legal_name: string
  phone: string
  birth_date: string
  home_address: string
  hst_number: string | null
  reference_contacts: { name: string; phone: string }[]
}

export interface CleanerAvailability {
  languages: Lang[]
  has_supplies: boolean
  areas: string[]
  /** Weekday (0 is Sunday) * 100 + arrival hour: 109 is Monday at 9:00. */
  slots: number[]
}

export interface CleanerDocument {
  id: string
  kind: DocumentKind
  path: string
  /** The file was deleted because it is no longer needed. */
  file_deleted_at: string | null
  uploaded_at: string
  status: 'pending' | 'approved' | 'rejected'
  expires_on: string | null
  note: string | null
}

type Unfilled<T> = { [K in keyof T]: T[K] | null }

/** Details as they fill up, one question at a time. */
export type DetailsSoFar = Unfilled<Omit<CleanerDetails, 'reference_contacts'>> &
  Pick<CleanerDetails, 'reference_contacts'>

export interface Cleaner
  extends DetailsSoFar,
    CleanerAvailability {
  user_id: string
  email: string
  status: CleanerStatus
  submitted_at: string | null
  references_checked: boolean
  call_done: boolean
  decision_note: string | null
  /** Newest first. */
  documents: CleanerDocument[]
  /** Jobs outside the usual hours, only for those who want them. */
  takes_express: boolean
  takes_after_hours: boolean
}

export interface CleanerSummary {
  user_id: string
  name: string
  status: CleanerStatus
  jobs_finished: number
  recent_cancellations: number
}

interface Work
  extends Pick<
    Booking,
    | 'city_id'
    | 'visit_date'
    | 'window_start'
    | 'express'
    | 'asap'
    | 'frequency'
    | 'home_type'
    | 'bedrooms'
    | 'bathrooms'
    | 'clean_type'
    | 'extras'
    | 'has_pets'
    | 'customer_has_supplies'
  > {
  area_id: string
  minutes: number
  subtotal_cents: number
  commission_bps: number
  pay_cents: number
}

/** What a cleaner sees before accepting: no name, phone or address. */
export interface Offer extends Work {
  booking_id: string
  offers_until: string
}

export interface Job
  extends Work,
    Pick<
      Booking,
      | 'id'
      | 'reference'
      | 'status'
      | 'cancel_reason'
      | 'starts_at'
      | 'photo_consent'
      | 'street'
      | 'unit'
      | 'postal_code'
      | 'contact_name'
      | 'access_method'
      | 'notes'
      | 'photo_paths'
      | 'tasks'
      | 'tasks_done'
      | 'focus'
      | 'late_minutes'
      | 'finish_photos'
      | 'late_cancel_cleaner_share_cents'
      | 'cancellation_fee_cents'
    > {
  /** Until the job is over. */
  contact_phone: string | null
  /** On the day only. */
  access_code: string | null
  arrived_at: string | null
  price_request: Omit<PriceRequest, 'id'> | null
}

/** The parts of the admin site that a job role opens. */
export const ADMIN_PARTS = [
  'prices',
  'services',
  'bookings',
  'cleaners',
  'reviews',
  'payments',
  'accounting',
  'promotions',
] as const
export type AdminPart = (typeof ADMIN_PARTS)[number]
export type AdminLevel = 'see' | 'change'

export interface JobRole {
  id: string
  name_en: string
  name_fr: string
  /** A part that is not named stays closed. */
  rights: Partial<Record<AdminPart, AdminLevel>>
}

export interface AdminUser {
  /** Null until they first open the admin site. */
  user_id: string | null
  email: string
  name: string
  /** Their title, in the owner's words. It gives no rights. */
  position: string
  /** May do everything, and is the only one who manages the team. */
  superadmin: boolean
  /** Nobody can change or remove it from the site. */
  main_account: boolean
  /** Null for a superadmin only. */
  job_role: JobRole | null
}

export interface AdminInput {
  email: string
  name: string
  position: string
  superadmin: boolean
  job_role_id: string | null
}

export interface Team {
  people: AdminUser[]
  job_roles: JobRole[]
}

/** The database checks the same, in private.can(). */
export function can(admin: AdminUser, part: AdminPart, level: AdminLevel): boolean {
  const right = admin.job_role?.rights[part]
  return admin.superadmin || right === 'change' || (level === 'see' && right === 'see')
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

/** The next visit of a weekly or monthly clean, booked once the customer says yes. */
export interface NextRepeat {
  plan_id: string
  /** The visit it follows. */
  booking_id: string
  visit_date: string
  window_start: number
  total_cents: number
}

export interface Repeats {
  /** The customer wants every next visit booked without being asked. */
  automatic: boolean
  /** The soonest first. */
  next: NextRepeat[]
}

/** What someone agreed to receive. Nothing is agreed to until they say so. */
export interface OfferChoices {
  email: boolean
  sms: boolean
  phone: string | null
}

export type OfferChannel = 'email' | 'sms'

export interface NewPromotion {
  code: string
  /** One of the two is set. Both are before tax. */
  percent_bps: number | null
  amount_cents: number | null
  min_subtotal_cents: number
  /** Null means every city. */
  city_ids: string[] | null
  /** Whole days, both included. */
  starts_on: string
  ends_on: string
  max_uses: number | null
  first_booking_only: boolean
}

export interface Promotion extends NewPromotion {
  id: string
  created_at: string
  stopped_at: string | null
  uses: number
  /** The discounts given so far, before tax. */
  given_cents: number
  /** People who agreed to receive offers and can use this code. */
  email_audience: number
  sms_audience: number
  sends: { channel: OfferChannel; created_at: string; people: number; sent: number; failed: number }[]
}

export interface Promotions {
  promotions: Promotion[]
  /** Shown in every offer, as the law asks. Nothing is sent without it. */
  mailing_address: string | null
  /** Is an account for text messages connected? */
  sms_ready: boolean
  email_people: number
  sms_people: number
}
