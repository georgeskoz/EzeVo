import { type Api, ApiError, type User } from '../api'
import { addDays, today } from '../dates'
import { cityForPostalCode, isOpen, serviceStatus } from '../places'
import { quoteClean, settingValue } from '../pricing'
import type { Booking, Catalogue, HistoryEntry } from '../types'
import catalogueJson from './catalogue.json'

// A stand-in for the server, for previews and design work. Everything stays in the browser.

export const demoCatalogue = catalogueJson as unknown as Catalogue

interface DemoState {
  catalogue: Catalogue
  bookings: Booking[]
  history: HistoryEntry[]
}

const KEY = 'marketplace-demo-v1'
const fresh = (): DemoState => structuredClone({ catalogue: demoCatalogue, bookings: [], history: [] })

/** The customer and admin previews share one browser store, so a price saved in one shows in the other. */
export function createDemoApi(role: 'customer' | 'admin'): Api {
  let memory = fresh()
  const read = (): DemoState => {
    try {
      const saved = localStorage.getItem(KEY)
      if (saved) return JSON.parse(saved)
    } catch {
      // No browser storage here: keep going from memory.
    }
    return memory
  }
  const write = (state: DemoState) => {
    memory = state
    try {
      localStorage.setItem(KEY, JSON.stringify(state))
    } catch {
      // Same as above.
    }
  }

  const demoUser: User = { id: `demo-${role}`, email: `${role}@example.com` }
  let user: User | null = role === 'admin' ? demoUser : null
  const listeners = new Set<(user: User | null) => void>()
  const setUser = (next: User | null) => {
    user = next
    for (const listener of listeners) listener(user)
  }

  const feeFor = (b: Booking) => {
    const early = Date.parse(b.starts_at) - Date.now() >= b.free_cancel_hours * 3_600_000
    const justBooked = Date.now() - Date.parse(b.created_at) <= 5 * 60_000
    return b.status === 'requested' || early || justBooked ? 0 : b.late_cancel_fee_cents
  }
  const find = (state: DemoState, id: string) => {
    const booking = state.bookings.find((b) => b.id === id)
    if (!booking || !['requested', 'accepted'].includes(booking.status)) {
      throw new ApiError('cannot_cancel')
    }
    return booking
  }

  const log = (state: DemoState, entry: Omit<HistoryEntry, 'id' | 'changed_at' | 'changed_by_email'>) =>
    state.history.unshift({
      ...entry,
      id: state.history.length + 1,
      changed_at: new Date().toISOString(),
      changed_by_email: demoUser.email,
    })

  return {
    getUser: async () => user,
    onUserChange(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    sendCode: async () => {},
    async verifyCode(email, code) {
      if (!/^\d{6}$/.test(code)) throw new ApiError('wrong_code')
      setUser({ ...demoUser, email })
    },
    signOut: async () => setUser(null),

    getCatalogue: async () => read().catalogue,
    uploadPhoto: async (requestId, photo) => `demo/${requestId}/${photo.id}`,
    async createBooking(input, expectedTotal) {
      const state = read()
      const { catalogue } = state
      const repeat = state.bookings.find((b) => b.id === input.request_id)
      if (repeat) return { id: repeat.id, reference: repeat.reference }
      if (cityForPostalCode(catalogue, input.postal_code) !== input.city_id) {
        throw new ApiError('postal_code_not_served')
      }
      if (!isOpen(serviceStatus(catalogue, 'home_cleaning', input.city_id))) {
        throw new ApiError('service_not_open')
      }
      if (input.visit_date < addDays(today(), 1)) throw new ApiError('date_not_available')
      const quote = quoteClean(catalogue, {
        cityId: input.city_id,
        bedrooms: input.bedrooms,
        bathrooms: input.bathrooms,
        cleanType: input.clean_type,
        extras: input.extras,
        frequency: input.frequency,
      })
      if (quote.total !== expectedTotal) throw new ApiError('price_changed')
      const { request_id, access_code: _hidden, ...rest } = input
      const setting = (key: string) => settingValue(catalogue.settings, key, input.city_id)
      const booking: Booking = {
        ...rest,
        id: request_id,
        reference: `HC-${request_id.replace(/-/g, '').slice(0, 8).toUpperCase()}`,
        status: 'requested',
        created_at: new Date().toISOString(),
        starts_at: new Date(
          `${input.visit_date}T${String(input.window_start).padStart(2, '0')}:00:00-05:00`,
        ).toISOString(),
        quote,
        total_cents: quote.total,
        late_cancel_fee_cents: setting('late_cancel_fee'),
        late_cancel_cleaner_share_cents: setting('late_cancel_cleaner_share'),
        free_cancel_hours: setting('free_cancel_hours'),
        cancelled_at: null,
        cancellation_fee_cents: null,
      }
      state.bookings.unshift(booking)
      write(state)
      return { id: booking.id, reference: booking.reference }
    },
    getBookings: async () => read().bookings,
    previewCancellation: async (id) => feeFor(find(read(), id)),
    async cancelBooking(id) {
      const state = read()
      const booking = find(state, id)
      const fee = feeFor(booking)
      booking.status = 'cancelled'
      booking.cancelled_at = new Date().toISOString()
      booking.cancellation_fee_cents = fee
      write(state)
      return fee
    },

    getAdmin: async () =>
      user && { user_id: user.id, email: user.email, role: 'owner', can_edit_prices: true },
    async saveSettings(category_id, changes) {
      const state = read()
      for (const change of changes) {
        const row = state.catalogue.settings.find(
          (s) => s.key === change.key && s.city_id === change.city_id,
        )
        if (row?.value !== change.old) throw new ApiError('changed_by_someone_else')
        row.value = change.value
        log(state, {
          category_id,
          item: change.key,
          city_id: change.city_id,
          old_value: String(change.old),
          new_value: String(change.value),
        })
      }
      write(state)
    },
    async setServiceStatus(categoryId, cityId, status) {
      const state = read()
      const ready = state.catalogue.categories.find((c) => c.id === categoryId)?.ready
      if (isOpen(status) && !ready) throw new ApiError('service_not_ready')
      const row = state.catalogue.categoryCities.find(
        (c) => c.category_id === categoryId && c.city_id === cityId,
      )
      if (!row) throw new ApiError('unknown')
      log(state, {
        category_id: categoryId,
        item: 'status',
        city_id: cityId,
        old_value: row.status,
        new_value: status,
      })
      row.status = status
      write(state)
    },
    getHistory: async () => read().history,
  }
}
