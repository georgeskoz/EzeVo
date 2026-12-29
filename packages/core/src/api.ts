import type { Books, Expense, Sales, StatementLine, StatementPayout, TaxSettings } from './books'
import type {
  AdminPayment,
  AdminPayouts,
  AdminReview,
  AdminInput,
  AdminUser,
  Team,
  ApplicationWarning,
  Booking,
  BookingInput,
  BookingReviews,
  Catalogue,
  Chat,
  Cleaner,
  Compliment,
  CleanerAvailability,
  CleanerSummary,
  DetailsSoFar,
  DocumentKind,
  HistoryEntry,
  Job,
  JobPayment,
  JobRole,
  Lang,
  Milestones,
  MyCleaner,
  MyPayouts,
  NewPromotion,
  Offer,
  OfferChannel,
  OfferChoices,
  PastCleaner,
  PaymentMode,
  PayoutStatus,
  Position,
  Promotions,
  Rating,
  Repeats,
  Review,
  SavedCard,
  ServiceStatus,
  SettingChange,
  Task,
} from './types'

export interface User {
  id: string
  email: string
}

export interface Photo {
  id: string
  uri: string
  mimeType: string
}

export type SignInProvider = 'apple' | 'google'

export type Bucket = 'booking-photos' | 'cleaner-documents' | 'job-photos' | 'receipts'

/** Raised by name in the database functions. */
export const DATABASE_ERRORS = [
  'not_allowed',
  'price_changed',
  'service_not_open',
  'postal_code_not_served',
  'date_not_available',
  'photo_missing',
  'cannot_cancel',
  'fee_changed',
  'changed_by_someone_else',
  'value_out_of_range',
  'cleaner_share_above_fee',
  'service_not_ready',
  'too_young',
  'application_incomplete',
  'offer_gone',
  'time_conflict',
  'access_code_required',
  'job_changed',
  'not_today',
  'price_pending',
  'price_already_asked',
  'tasks_left',
  'wait_longer',
  'too_late',
  'move_too_late',
  'expiry_required',
  'reason_required',
  'checks_incomplete',
  'chat_closed',
  'card_needed',
  'payment_waiting',
  'account_busy',
  'account_blocked',
  'no_such_user',
  'not_yourself',
  'main_account',
  'job_role_in_use',
  'promo_unknown',
  'promo_not_started',
  'promo_ended',
  'promo_not_here',
  'promo_minimum',
  'promo_first_only',
  'promo_used',
  'promo_used_up',
  'code_taken',
  'discount_above_share',
  'address_needed',
  'sms_not_ready',
  'phone_needed',
  'note_needs_both',
  'already_sent',
  'nobody_to_send',
] as const

export type ErrorCode =
  | 'network'
  | 'unknown'
  | 'wrong_code'
  | 'too_many_requests'
  | (typeof DATABASE_ERRORS)[number]

export class ApiError extends Error {
  constructor(readonly code: ErrorCode, detail?: string) {
    super(detail ?? code)
    this.name = 'ApiError'
  }
}

/** Everything the apps ask of the server. */
export interface Api {
  getUser(): Promise<User | null>
  onUserChange(listener: (user: User | null) => void): () => void
  sendCode(email: string): Promise<void>
  verifyCode(email: string, code: string): Promise<void>
  /** `open` shows the provider's page, and gives the address it came back to, or null if closed. */
  signInWith(
    provider: SignInProvider,
    back: string,
    open: (address: string) => Promise<string | null>,
  ): Promise<void>
  signOut(): Promise<void>
  /** Deletes the account for good. Refused while a visit, payment or problem is still open. */
  deleteAccount(): Promise<void>
  /** The phone this person wants notifications on. */
  /** The language of emails and notifications, for someone signed in. */
  setLanguage(language: Lang): Promise<void>
  savePushToken(token: string, app: 'customer' | 'cleaner'): Promise<void>
  removePushToken(token: string): Promise<void>

  getCatalogue(): Promise<Catalogue>
  /** A short-lived address for a private photo or document. */
  fileUrl(bucket: Bucket, path: string): Promise<string>

  uploadPhoto(requestId: string, photo: Photo): Promise<string>
  createBooking(
    input: BookingInput,
    expectedTotal: number,
  ): Promise<{ id: string; reference: string }>
  /** The discount in cents before tax. Refused with the reason when the code does not apply. */
  checkPromotion(code: string, cityId: string, subtotal: number): Promise<number>
  getBookings(): Promise<Booking[]>
  previewCancellation(bookingId: string): Promise<number>
  cancelBooking(bookingId: string, expectedFee: number): Promise<number>

  getMyCleaner(bookingId: string): Promise<MyCleaner | null>
  answerPrice(requestId: string, approve: boolean): Promise<void>
  /** What this visit costs, with any tax, at another hour. The day decides the tax: null is its own day. */
  previewTime(bookingId: string, window: number, date: string | null): Promise<number>
  /** `expectedTotal` is the price on screen. */
  chooseAnotherTime(bookingId: string, date: string, window: number, expectedTotal: number): Promise<void>
  /** Only while cancelling is free; whoever had accepted is asked again, first. */
  moveBooking(bookingId: string, date: string, window: number, expectedTotal: number): Promise<void>
  /** Up to three tasks, until the clean starts. */
  setFocus(bookingId: string, tasks: Task[]): Promise<void>
  /** The latest first. */
  getMyCleaners(): Promise<PastCleaner[]>
  confirmJob(bookingId: string): Promise<void>
  reportProblem(
    bookingId: string,
    kind: 'missed' | 'damage',
    details: string,
    photos: Photo[],
  ): Promise<void>

  getRepeats(): Promise<Repeats>
  /** Books the next visit on the day the customer saw. Returns its booking. */
  requestNextVisit(planId: string, visitDate: string): Promise<string>
  /** Turned on, it also books the next visits that wait for an answer. */
  setAutoRepeat(on: boolean): Promise<void>
  /** Ends a weekly or monthly clean. The visit already booked stays. */
  stopRepeating(planId: string): Promise<void>
  /** Where the cleaner is, while they are on the way and share it. */
  getPosition(bookingId: string): Promise<Position | null>

  /** Null for someone who was never asked. */
  hasAcceptedTerms(kind: 'customer' | 'cleaner', version: string): Promise<boolean>
  acceptTerms(kind: 'customer' | 'cleaner', version: string, language: Lang): Promise<void>

  getOfferChoices(): Promise<OfferChoices | null>
  saveOfferChoices(
    choices: OfferChoices & { city_id: string; language: Lang; place: 'booking' | 'offers_page' },
  ): Promise<void>
  /** From the link in an offer, without signing in. False when the link is unknown. */
  stopOffers(token: string): Promise<boolean>
  getMailingAddress(): Promise<string | null>

  getMyCard(): Promise<SavedCard | null>
  /** The address of a Stripe page for typing a card. `back` is where it returns to. */
  cardPage(language: Lang, back: string): Promise<string>
  /** Asks Stripe whether the card was saved. */
  checkCard(): Promise<void>
  addTip(bookingId: string, cents: number): Promise<void>

  // Both sides of a booking
  getReviews(bookingId: string): Promise<BookingReviews>
  leaveReview(
    bookingId: string,
    rating: number,
    comment: string,
    compliments: Compliment[],
  ): Promise<void>
  /** Also marks the other side's messages as read. */
  getChat(bookingId: string): Promise<Chat>
  sendChatMessage(bookingId: string, message: { id: string; body: string }): Promise<void>
  /** Tells our team about the other person in a booking. Blocked, the two are never matched again. */
  reportPerson(bookingId: string, details: string, block: boolean): Promise<void>
  /** How many messages wait for this person, by booking. */
  getUnread(): Promise<Record<string, number>>

  /** The signed-in person's own application, or null before they start one. */
  getCleaner(): Promise<Cleaner | null>
  startApplication(language: Lang): Promise<void>
  /** Replaces all of them: send the answers so far with the new one. */
  saveCleanerDetails(details: DetailsSoFar): Promise<void>
  saveCleanerAvailability(availability: CleanerAvailability): Promise<void>
  addCleanerDocument(kind: DocumentKind, file: Photo, consent: boolean): Promise<void>
  submitApplication(): Promise<void>
  /** What a standard clean of two bedrooms pays in this city today. */
  getExamplePay(cityId: string): Promise<number>
  /** Express and after-hours jobs come only to those who want them. */
  setExtraWork(express: boolean, afterHours: boolean): Promise<void>
  getOffers(): Promise<Offer[]>
  answerOffer(bookingId: string, accept: boolean): Promise<void>
  getJobs(): Promise<Job[]>
  cancelJob(bookingId: string): Promise<void>
  advanceJob(bookingId: string, to: 'on_the_way' | 'arrived' | 'in_progress'): Promise<void>
  setTask(bookingId: string, task: Task, done: boolean): Promise<void>
  finishJob(bookingId: string, photos: { kitchen: Photo; bathroom: Photo } | null): Promise<void>
  reportNoAccess(bookingId: string): Promise<void>
  leaveJob(bookingId: string, reason: string): Promise<void>
  requestPrice(bookingId: string, extraCents: number, reason: string): Promise<void>

  /** Today and later. */
  getDaysOff(): Promise<string[]>
  setDayOff(day: string, off: boolean): Promise<void>
  getMyMilestones(): Promise<Milestones>
  /** Tells the customer, once for each new number of minutes. */
  reportLate(jobId: string, minutes: number): Promise<void>
  getMyRating(): Promise<Rating & { comments: Review[] }>
  sharePosition(bookingId: string, latitude: number, longitude: number): Promise<void>
  stopSharingPosition(bookingId: string): Promise<void>

  getPayoutStatus(): Promise<PayoutStatus>
  getMyPayouts(): Promise<MyPayouts>
  /** Stripe's page for bank details, or for the cleaner's payouts once those are in. */
  payoutPage(back: string): Promise<string>
  checkPayouts(): Promise<void>
  /** By booking. Only bookings made while payments are on. */
  getJobPayments(): Promise<Record<string, JobPayment>>
  /** Every payment of this year and last year, oldest first, for the monthly statements. */
  getStatementLines(): Promise<StatementLine[]>
  getStatementPayouts(): Promise<StatementPayout[]>

  /** Null for someone who is not on the team. Lets in someone who was added before signing in. */
  getAdmin(): Promise<AdminUser | null>
  getTeam(): Promise<Team>
  saveAdmin(admin: AdminInput): Promise<void>
  removeAdmin(email: string): Promise<void>
  /** Adds a job role when there is no id. */
  saveJobRole(role: Omit<JobRole, 'id'> & { id: string | null }): Promise<void>
  deleteJobRole(id: string): Promise<void>
  /** Why, by customer. */
  getBlockedCustomers(): Promise<Record<string, string>>
  /** Stops new bookings and repeat visits. No reason lifts the block. */
  blockCustomer(customerId: string, reason: string | null): Promise<void>
  saveSettings(categoryId: string, changes: SettingChange[]): Promise<void>
  setServiceStatus(categoryId: string, cityId: string, status: ServiceStatus): Promise<void>
  getHistory(): Promise<HistoryEntry[]>
  /** Full applications, for admins allowed to review them. */
  getApplications(): Promise<Cleaner[]>
  getCleanerSummaries(): Promise<CleanerSummary[]>
  reviewDocument(
    documentId: string,
    decision: { approve: boolean; note: string; expiresOn: string | null },
  ): Promise<void>
  saveCleanerChecks(cleanerId: string, referencesChecked: boolean, callDone: boolean): Promise<void>
  /** 'draft' sends the application back for changes. */
  decideCleaner(
    cleanerId: string,
    status: 'approved' | 'draft' | 'rejected' | 'paused',
    note: string,
  ): Promise<void>
  resolveProblem(problemId: string, resolution: string): Promise<void>
  getPayments(): Promise<AdminPayment[]>
  getPayouts(): Promise<AdminPayouts>
  /** After we stopped trying. */
  retryPayout(payoutId: string): Promise<void>
  refundPayment(paymentId: string, cents: number, reason: string): Promise<void>
  setPaymentMode(mode: PaymentMode): Promise<void>
  /** What came in and went out between two days. Test payments are left out unless asked for. */
  getBooks(from: string, to: string, withTests: boolean): Promise<Books>
  /** As it was typed. */
  getExpense(id: string): Promise<Expense>
  /** `replaces` is the expense this one corrects. The old one is kept, but no longer counts. */
  saveExpense(expense: Expense, receipt: Photo | null, replaces: string | null): Promise<void>
  voidExpense(id: string): Promise<void>
  getTaxSettings(): Promise<TaxSettings>
  /** Customers pay sales tax from the days in here, once the numbers are there too. */
  saveTaxSettings(settings: TaxSettings): Promise<void>
  /** For the $30,000 limit. */
  getSales(withTests: boolean): Promise<Sales>
  getPromotions(): Promise<Promotions>
  createPromotion(promotion: NewPromotion): Promise<void>
  /** Bookings already made keep their discount. */
  stopPromotion(id: string): Promise<void>
  saveMailingAddress(address: string): Promise<void>
  /** To everyone who agreed, once per channel, or as a test to the signed-in owner only. */
  sendPromotion(
    id: string,
    channel: OfferChannel,
    note: { en: string; fr: string },
    test: boolean,
  ): Promise<number>
  /** Signs that an applicant may already have, or have had, an account. */
  getApplicationWarnings(cleanerId: string): Promise<ApplicationWarning[]>
  getAllReviews(): Promise<AdminReview[]>
  hideReview(bookingId: string, author: 'customer' | 'cleaner', reason: string): Promise<void>
  /** The conversation about a booking, for settling a problem. */
  readChat(
    bookingId: string,
  ): Promise<{ id: string; sender: 'customer' | 'cleaner'; body: string; created_at: string }[]>
}
