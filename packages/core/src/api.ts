import type {
  AdminUser,
  Booking,
  BookingInput,
  Catalogue,
  HistoryEntry,
  ServiceStatus,
  SettingChange,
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

export type ErrorCode =
  | 'network'
  | 'unknown'
  | 'wrong_code'
  | 'too_many_requests'
  | 'not_allowed'
  | 'price_changed'
  | 'service_not_open'
  | 'postal_code_not_served'
  | 'date_not_available'
  | 'photo_missing'
  | 'cannot_cancel'
  | 'fee_changed'
  | 'changed_by_someone_else'
  | 'value_out_of_range'
  | 'cleaner_share_above_fee'
  | 'service_not_ready'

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
  uploadPhoto(requestId: string, photo: Photo): Promise<string>
  createBooking(
    input: BookingInput,
    expectedTotal: number,
  ): Promise<{ id: string; reference: string }>
  getBookings(): Promise<Booking[]>
  previewCancellation(bookingId: string): Promise<number>
  cancelBooking(bookingId: string, expectedFee: number): Promise<number>

  getAdmin(): Promise<AdminUser | null>
  saveSettings(categoryId: string, changes: SettingChange[]): Promise<void>
  setServiceStatus(categoryId: string, cityId: string, status: ServiceStatus): Promise<void>
  getHistory(): Promise<HistoryEntry[]>
}
