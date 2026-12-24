import type {
  AdminUser,
  Booking,
  BookingInput,
  Catalogue,
  Cleaner,
  CleanerAvailability,
  CleanerDetails,
  CleanerSummary,
  DocumentKind,
  HistoryEntry,
  Job,
  Lang,
  MyCleaner,
  Offer,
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

export type Bucket = 'booking-photos' | 'cleaner-documents' | 'job-photos'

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
  'job_changed',
  'not_today',
  'price_pending',
  'price_already_asked',
  'tasks_left',
  'wait_longer',
  'too_late',
  'expiry_required',
  'reason_required',
  'checks_incomplete',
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
  signOut(): Promise<void>

  getCatalogue(): Promise<Catalogue>
  /** A short-lived address for a private photo or document. */
  fileUrl(bucket: Bucket, path: string): Promise<string>

  uploadPhoto(requestId: string, photo: Photo): Promise<string>
  createBooking(
    input: BookingInput,
    expectedTotal: number,
  ): Promise<{ id: string; reference: string }>
  getBookings(): Promise<Booking[]>
  previewCancellation(bookingId: string): Promise<number>
  cancelBooking(bookingId: string, expectedFee: number): Promise<number>

  getMyCleaner(bookingId: string): Promise<MyCleaner | null>
  answerPrice(requestId: string, approve: boolean): Promise<void>
  chooseAnotherTime(bookingId: string, date: string, window: number): Promise<void>
  confirmJob(bookingId: string): Promise<void>
  reportProblem(
    bookingId: string,
    kind: 'missed' | 'damage',
    details: string,
    photos: Photo[],
  ): Promise<void>

  /** The signed-in person's own application, or null before they start one. */
  getCleaner(): Promise<Cleaner | null>
  startApplication(language: Lang): Promise<void>
  saveCleanerDetails(details: CleanerDetails): Promise<void>
  saveCleanerAvailability(availability: CleanerAvailability): Promise<void>
  addCleanerDocument(kind: DocumentKind, file: Photo, consent: boolean): Promise<void>
  submitApplication(): Promise<void>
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

  getAdmin(): Promise<AdminUser | null>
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
}
