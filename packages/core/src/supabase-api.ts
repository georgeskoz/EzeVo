import type { SupabaseClient } from '@supabase/supabase-js'
import { type Api, ApiError, type ErrorCode, type User } from './api'
import type {
  AdminUser,
  Booking,
  Category,
  CategoryCity,
  City,
  HistoryEntry,
  PostalPrefix,
  Setting,
  Tax,
} from './types'

const DATABASE_ERRORS = new Set<string>([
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
])

const BOOKING_COLUMNS = `id, reference, status, created_at, starts_at, language, contact_name,
  contact_phone, street, unit, postal_code, city_id, home_type, bedrooms, bathrooms, clean_type,
  extras, has_pets, customer_has_supplies, access_method, notes, photo_paths, visit_date,
  window_start, frequency, quote, total_cents, late_cancel_fee_cents,
  late_cancel_cleaner_share_cents, free_cancel_hours, cancelled_at, cancellation_fee_cents`

interface Failure {
  message: string
  code?: string
  status?: number
}

function toApiError(error: Failure): ApiError {
  if (DATABASE_ERRORS.has(error.message)) return new ApiError(error.message as ErrorCode)
  if (error.status === 429) return new ApiError('too_many_requests', error.message)
  if (/fetch|network/i.test(error.message)) return new ApiError('network', error.message)
  return new ApiError('unknown', error.message)
}

async function run<T>(request: PromiseLike<{ data: unknown; error: Failure | null }>): Promise<T> {
  const { data, error } = await request
  if (error) throw toApiError(error)
  return data as T
}

const toUser = (user: { id: string; email?: string } | null | undefined): User | null =>
  user ? { id: user.id, email: user.email ?? '' } : null

export function createSupabaseApi(client: SupabaseClient): Api {
  const getUser = async () => toUser((await client.auth.getSession()).data.session?.user)

  return {
    getUser,
    onUserChange(listener) {
      const { data } = client.auth.onAuthStateChange((_event, session) =>
        listener(toUser(session?.user)),
      )
      return () => data.subscription.unsubscribe()
    },
    async sendCode(email) {
      const { error } = await client.auth.signInWithOtp({ email })
      if (error) throw toApiError(error)
    },
    async verifyCode(email, token) {
      const { error } = await client.auth.verifyOtp({ email, token, type: 'email' })
      if (!error) return
      const known = toApiError(error)
      throw known.code === 'unknown' ? new ApiError('wrong_code', error.message) : known
    },
    async signOut() {
      const { error } = await client.auth.signOut({ scope: 'local' })
      if (error) throw toApiError(error)
    },

    async getCatalogue() {
      const [cities, taxes, categories, categoryCities, postalPrefixes, settings] =
        await Promise.all([
          run<City[]>(client.from('cities').select('*').order('sort')),
          run<Tax[]>(client.from('province_taxes').select('*').order('sort')),
          run<Category[]>(client.from('categories').select('*').order('sort')),
          run<CategoryCity[]>(client.from('category_cities').select('*')),
          run<PostalPrefix[]>(client.from('postal_prefixes').select('*')),
          run<Setting[]>(
            client.from('settings').select('key, city_id, value').eq('category_id', 'home_cleaning'),
          ),
        ])
      return { cities, taxes, categories, categoryCities, postalPrefixes, settings }
    },

    async uploadPhoto(requestId, photo) {
      const user = await getUser()
      if (!user) throw new ApiError('not_allowed')
      const path = `${user.id}/${requestId}/${photo.id}`
      const body = await (await fetch(photo.uri)).arrayBuffer()
      const { error } = await client.storage
        .from('booking-photos')
        .upload(path, body, { contentType: photo.mimeType })
      // Already there means an earlier attempt got this far.
      if (error && !/already exists/i.test(error.message)) throw toApiError(error)
      return path
    },
    createBooking: (input, expectedTotal) =>
      run(client.rpc('create_booking', { p: input, p_expected_total: expectedTotal })),
    getBookings: () =>
      run<Booking[]>(
        client
          .from('bookings')
          .select(BOOKING_COLUMNS)
          .order('created_at', { ascending: false })
          .limit(200),
      ),
    previewCancellation: (id) => run(client.rpc('preview_cancellation', { p_booking: id })),
    cancelBooking: (id, fee) =>
      run(client.rpc('cancel_booking', { p_booking: id, p_expected_fee: fee })),

    async getAdmin() {
      const user = await getUser()
      if (!user) return null
      return run<AdminUser | null>(
        client.from('admin_users').select('*').eq('user_id', user.id).maybeSingle(),
      )
    },
    async saveSettings(categoryId, changes) {
      await run(client.rpc('save_settings', { p_category: categoryId, p_changes: changes }))
    },
    async setServiceStatus(categoryId, cityId, status) {
      await run(
        client.rpc('set_service_status', {
          p_category: categoryId,
          p_city: cityId,
          p_status: status,
        }),
      )
    },
    async getHistory() {
      type Row = Omit<HistoryEntry, 'changed_by_email'> & { changed_by: string | null }
      const [rows, admins] = await Promise.all([
        run<Row[]>(
          client.from('change_history').select('*').order('id', { ascending: false }).limit(50),
        ),
        run<AdminUser[]>(client.from('admin_users').select('*')),
      ])
      return rows.map(({ changed_by, ...row }) => ({
        ...row,
        changed_by_email: admins.find((a) => a.user_id === changed_by)?.email ?? null,
      }))
    },
  }
}
