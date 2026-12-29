import { type Api, ApiError, type Photo, type User } from '../api'
import { type BookEntry, type StatementLine, isTaxPayment, lastQuarters } from '../books'
import { addDays, isVisitDay, today } from '../dates'
import { cityForPostalCode, isOpen, serviceStatus } from '../places'
import { isAfterHours, quoteAt, quoteClean, settingValue, taxesOn, withPromotion } from '../pricing'
import {
  type AdminUser,
  type Cleaner,
  COMPLIMENTS,
  DAY_WINDOWS,
  type HistoryEntry,
  type Job,
  type Rating,
} from '../types'
import { SAMPLE_CUSTOMER } from './sample'
import {
  type DemoBooking,
  type DemoState,
  changeState,
  keepPhoto,
  payFor,
  readState,
  tasksFor,
} from './state'

export { demoCatalogue } from './state'

const now = () => new Date().toISOString()
const HOUR = 3_600_000
const startsAt = (date: string, window: number) =>
  new Date(`${date}T${String(window).padStart(2, '0')}:00:00-05:00`).toISOString()
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString()
const offersUntil = () => inHours(2)

const START_USER: Record<'customer' | 'cleaner' | 'admin', User | null> = {
  customer: SAMPLE_CUSTOMER,
  cleaner: { id: 'demo-ana', email: 'ana@example.com' },
  admin: { id: 'demo-admin', email: 'admin@example.com' },
}

/** As private.book_entries() in the database, except that a refund counts on the payment's day. */
function bookEntries(state: DemoState, withTests: boolean): BookEntry[] {
  const { gst_hst_since, qst_since } = state.taxSettings
  const income = (withTests ? state.payments : []).flatMap((p) => {
    const b = state.bookings.find((x) => x.id === p.booking_id)
    if (!b || p.kind === 'tip' || p.status !== 'captured') return []
    const taxOf = (qst: boolean) =>
      b.quote.taxes.filter((x) => (x.code === 'qst') === qst).reduce((sum, x) => sum + x.cents, 0)
    const line = (kind: BookEntry['kind'], total: number, part: number): BookEntry => {
      const gst_hst = Math.round((taxOf(false) * total) / b.total_cents)
      const qst = Math.round((taxOf(true) * total) / b.total_cents)
      const platform = Math.round(p.platform_cents * part)
      return {
        id: `${p.id}-${kind}`,
        day: today(new Date(p.created_at)),
        kind,
        label: p.reference,
        category: null,
        province: state.catalogue.cities.find((c) => c.id === b.city_id)?.province ?? null,
        total,
        gst_hst,
        qst,
        cleaner: total - platform,
        net: platform - gst_hst - qst,
        note: null,
        receipt_path: null,
      }
    }
    return [
      line(p.kind, p.captured_cents, 1),
      ...(p.refunded_cents
        ? [line('refund', -p.refunded_cents, -p.refunded_cents / p.captured_cents)]
        : []),
    ]
  })
  const spent = state.expenses.map((e): BookEntry => {
    const claim = (cents: number, since: string | null) =>
      since && e.paid_on >= since ? Math.trunc(e.category === 'meals' ? cents / 2 : cents) : 0
    const gst_hst = claim(e.gst_hst_cents, gst_hst_since)
    const qst = claim(e.qst_cents, qst_since)
    return {
      id: e.id,
      day: e.paid_on,
      kind: isTaxPayment(e.category) ? 'tax_payment' : 'expense',
      label: e.vendor,
      category: e.category,
      province: e.province,
      total: e.total_cents,
      gst_hst,
      qst,
      cleaner: 0,
      net: e.total_cents - gst_hst - qst,
      note: e.note,
      receipt_path: e.receipt_path,
    }
  })
  return [...income, ...spent]
}

/** The first Monday after a day. */
const nextMonday = (day: string) => addDays(day, 8 - (new Date(`${day}T12:00:00Z`).getUTCDay() || 7))

/** Finished visits, paid on the Monday after them. */
function payoutsOf(visits: DemoBooking[]) {
  const next_day = nextMonday(today())
  const paid = visits.filter((b) => nextMonday(b.visit_date) < next_day)
  const weeks = [...new Set(paid.map((b) => nextMonday(b.visit_date)))].sort().reverse()
  return {
    next_day,
    next: visits.filter((b) => !paid.includes(b)),
    sent: weeks.map((week) => {
      const those = paid.filter((b) => nextMonday(b.visit_date) === week)
      return {
        id: `${those[0]?.cleaner_id}-${week}`,
        week,
        amount_cents: those.reduce((sum, b) => sum + b.pay_cents, 0),
        sent_at: `${week}T14:00:00Z`,
        visits: those.length,
      }
    }),
  }
}

/**
 * A stand-in for the server, for previews and design work. Everything stays in the browser. The
 * three previews share one browser store, so a booking made in one shows in the others.
 */
export function createDemoApi(role: 'customer' | 'cleaner' | 'admin'): Api {
  // The address ending in ?new opens the preview as someone without an account.
  const isNew = typeof location !== 'undefined' && location.search === '?new'
  let user = isNew ? null : START_USER[role]
  const listeners = new Set<(user: User | null) => void>()
  const setUser = (next: User | null) => {
    user = next
    for (const listener of listeners) listener(user)
  }

  const superadmin = (): AdminUser | null =>
    user && {
      user_id: user.id,
      email: user.email,
      name: '',
      position: '',
      superadmin: true,
      main_account: true,
      job_role: null,
    }

  const feeFor = (b: DemoBooking) => {
    const early = Date.parse(b.starts_at) - Date.now() >= b.free_cancel_hours * HOUR
    const justBooked = Date.now() - Date.parse(b.created_at) <= 5 * 60_000
    if (b.status === 'requested') return 0
    return !b.express && (early || justBooked) ? 0 : b.late_cancel_fee_cents
  }
  const booking = (state: DemoState, id: string, ...statuses: DemoBooking['status'][]) => {
    const found = state.bookings.find((b) => b.id === id)
    if (!found || !statuses.includes(found.status)) throw new ApiError('job_changed')
    return found
  }
  const cancellable = (state: DemoState, id: string) => {
    const found = state.bookings.find((b) => b.id === id)
    if (!found || !['requested', 'accepted', 'on_the_way'].includes(found.status)) {
      throw new ApiError('cannot_cancel')
    }
    return found
  }
  const cleaner = (state: DemoState, id = user?.id): Cleaner => {
    const found = state.cleaners.find((c) => c.user_id === id)
    if (!found) throw new ApiError('not_allowed')
    return found
  }
  const areaOf = (state: DemoState, b: DemoBooking) =>
    state.catalogue.areas.find(
      (a) => a.city_id === b.city_id && a.prefixes.some((p) => b.postal_code.startsWith(p)),
    )?.id ?? ''

  const isOffered = (state: DemoState, c: Cleaner, b: DemoBooking) => {
    const slot = new Date(`${b.visit_date}T12:00:00Z`).getUTCDay() * 100 + b.window_start
    const suits =
      DAY_WINDOWS.includes(b.window_start) && !b.express
        ? c.slots.includes(slot)
        : c.takes_after_hours ||
          (b.express && !isAfterHours(state.catalogue.settings, b.city_id, b.window_start))
    const busy = state.bookings.some(
      (o) =>
        o.cleaner_id === c.user_id &&
        ['accepted', 'on_the_way', 'arrived', 'in_progress'].includes(o.status) &&
        o.visit_date === b.visit_date &&
        Math.abs(o.window_start - b.window_start) * 60 < 120 + Math.max(o.quote.minutes, b.quote.minutes),
    )
    return (
      b.status === 'requested' &&
      c.status === 'approved' &&
      c.areas.includes(areaOf(state, b)) &&
      (!b.express || c.takes_express) &&
      suits &&
      (c.has_supplies || b.customer_has_supplies) &&
      !b.refused_by.includes(c.user_id) &&
      (!b.preferred_cleaner_id || b.preferred_cleaner_id === c.user_id) &&
      !state.daysOff[c.user_id]?.includes(b.visit_date) &&
      !busy
    )
  }
  const side = role === 'cleaner' ? 'cleaner' : 'customer'
  const isShown = (state: DemoState, r: DemoState['reviews'][number]) =>
    !r.hidden_reason &&
    state.reviews.some((o) => o.booking_id === r.booking_id && o.author !== r.author)
  const shownReviews = (state: DemoState, cleanerId: string) =>
    state.reviews.filter(
      (r) => r.author === 'customer' && r.cleaner_id === cleanerId && isShown(state, r),
    )
  const complimentsOf = (state: DemoState, cleanerId: string) => {
    const all = shownReviews(state, cleanerId).flatMap((r) => r.compliments)
    return COMPLIMENTS.map((kind) => ({ kind, count: all.filter((c) => c === kind).length }))
      .filter((c) => c.count > 0)
      .sort((a, b) => b.count - a.count)
  }
  const ratingOf = (state: DemoState, cleanerId: string): Rating => {
    const shown = shownReviews(state, cleanerId)
    const sum = shown.reduce((total, r) => total + r.rating, 0)
    return {
      average: shown.length ? Math.round((sum / shown.length) * 10) / 10 : null,
      count: shown.length,
    }
  }
  const chatIsOpen = (b: DemoBooking | undefined) =>
    !!b?.cleaner_id && !b.blocked && b.status !== 'requested' && b.status !== 'no_match'

  // The preview takes the money at once. The real server holds it first, the day before.
  const charge = (
    state: DemoState,
    b: DemoBooking,
    kind: 'visit' | 'late_fee' | 'tip',
    amount: number,
    platform: number,
  ) => {
    if (!b.payment_required || !amount) return
    state.payments.unshift({
      id: crypto.randomUUID(),
      booking_id: b.id,
      reference: b.reference,
      kind,
      status: 'captured',
      amount_cents: amount,
      captured_cents: amount,
      refunded_cents: 0,
      platform_cents: platform,
      refund_pending_cents: 0,
      disputed_at: null,
      created_at: now(),
      last_error: null,
      stuck: false,
    })
  }

  const counts = (b: DemoBooking) => b.status !== 'cancelled' && b.status !== 'no_match'
  const usePromotion = (state: DemoState, text: string, cityId: string, subtotal: number) => {
    const code = text.toUpperCase().replace(/[\s-]/g, '')
    const p = state.promotions.find((x) => x.code === code)
    if (!p) throw new ApiError('promo_unknown')
    if (p.stopped_at || p.ends_on < today()) throw new ApiError('promo_ended')
    if (p.starts_on > today()) throw new ApiError('promo_not_started')
    if (p.city_ids && !p.city_ids.includes(cityId)) throw new ApiError('promo_not_here')
    if (subtotal < p.min_subtotal_cents) throw new ApiError('promo_minimum')
    const bookings = state.bookings.filter(counts)
    const uses = bookings.filter((b) => b.promotion_id === p.id)
    if (p.max_uses !== null && uses.length >= p.max_uses) throw new ApiError('promo_used_up')
    const mine = (b: DemoBooking) => !!user && b.customer_id === user.id
    if (uses.some(mine)) throw new ApiError('promo_used')
    if (p.first_booking_only && bookings.some(mine)) throw new ApiError('promo_first_only')
    const share = subtotal - payFor(subtotal, settingValue(state.catalogue.settings, 'commission', cityId))
    const wanted = p.amount_cents ?? Math.floor((subtotal * (p.percent_bps ?? 0) + 5_000) / 10_000)
    return { id: p.id, cents: Math.min(wanted, share) }
  }

  /** The next visit of a weekly or monthly clean, at the repeat price. */
  const nextVisit = (state: DemoState, last: DemoBooking) => {
    const month = new Date(`${last.visit_date}T12:00:00Z`)
    month.setUTCMonth(month.getUTCMonth() + 1)
    const visit_date =
      last.frequency === 'monthly'
        ? month.toISOString().slice(0, 10)
        : addDays(last.visit_date, last.frequency === 'weekly' ? 7 : 14)
    const kept = last.quote.lines.filter(
      (l) => !['adjustment', 'repeat_discount', 'promotion'].includes(l.code),
    )
    const full = kept.reduce((sum, l) => sum + l.cents, 0)
    const discount = Math.floor((full * (last.quote.discount_bps ?? 0) + 5_000) / 10_000)
    const subtotal = full - discount
    const lines = discount ? [...kept, { code: 'repeat_discount', cents: -discount }] : kept
    const { taxes, total } = taxesOn(state.catalogue, last.city_id, subtotal, visit_date)
    return { visit_date, quote: { ...last.quote, lines, subtotal, taxes, total, repeat_total: null } }
  }
  /** The last visits of this person's repeat plans, where the next one is not booked. */
  const waiting = (state: DemoState) => {
    const latest = new Map<string, DemoBooking>()
    for (const b of state.bookings) {
      if (b.customer_id !== user?.id || !b.plan || b.plan.stopped_at) continue
      const other = latest.get(b.plan.id)
      if (!other || b.visit_date > other.visit_date) latest.set(b.plan.id, b)
    }
    return [...latest.values()].filter((b) => ['finished', 'cancelled', 'no_match'].includes(b.status))
  }
  const bookNext = (state: DemoState, last: DemoBooking) => {
    const id = crypto.randomUUID()
    const { visit_date, quote } = nextVisit(state, last)
    state.bookings.unshift({
      ...last,
      id,
      reference: `HC-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`,
      status: 'requested',
      created_at: now(),
      visit_date,
      starts_at: startsAt(visit_date, last.window_start),
      quote,
      total_cents: quote.total,
      pay_cents: payFor(quote.subtotal, last.commission_bps),
      promotion_id: null,
      promo_cents: 0,
      cancelled_at: null,
      cancellation_fee_cents: null,
      cancel_reason: null,
      cleaner_id: null,
      offers_until: offersUntil(),
      tasks_done: [],
      late_minutes: null,
      arrived_at: null,
      finished_at: null,
      confirmed_at: null,
      finish_photos: {},
      price_requests: [],
      problems: [],
      refused_by: [],
      preferred_cleaner_id: null,
      preferred_until: null,
    })
    return id
  }
  /** For customers who want that. Others are asked. */
  const continuePlan = (state: DemoState, last: DemoBooking) => {
    if (!last.plan || last.plan.stopped_at) return
    if (state.autoRepeats?.includes(last.customer_id)) bookNext(state, last)
  }

  // The real search lasts two hours. Here it also ends as soon as everyone has said no.
  const refuse = (state: DemoState, b: DemoBooking) => {
    b.refused_by.push(cleaner(state).user_id)
    b.status = 'requested'
    b.cleaner_id = null
    b.late_minutes = null
    b.offers_until = offersUntil()
    b.preferred_cleaner_id = null
    b.preferred_until = null
    if (!state.cleaners.some((c) => isOffered(state, c, b))) b.status = 'no_match'
  }
  /** Asks one cleaner first, unless they cannot take this visit anyway. */
  const askFirst = (state: DemoState, b: DemoBooking, cleanerId: string | null) => {
    b.preferred_cleaner_id = cleanerId
    b.preferred_until = cleanerId && inHours(12)
    b.offers_until = inHours(cleanerId ? 14 : 2)
    if (!cleanerId || state.cleaners.some((c) => isOffered(state, c, b))) return
    askFirst(state, b, null)
  }
  /** What a booking costs at another hour, planned. A promotion is never more than our share. */
  const quoteFor = (state: DemoState, b: DemoBooking, window: number, day: string) => {
    const at = (promo: number) => quoteAt(state.catalogue, b.city_id, b.quote, window, false, promo, day)
    const full = at(0).subtotal
    return at(Math.min(b.promo_cents, full - payFor(full, b.commission_bps)))
  }
  /** Once the customer has seen the new price. */
  const reprice = (
    state: DemoState,
    b: DemoBooking,
    day: string,
    window: number,
    expectedTotal: number,
  ) => {
    const quote = quoteFor(state, b, window, day)
    if (quote.total !== expectedTotal) throw new ApiError('price_changed')
    b.quote = quote
    b.total_cents = quote.total
    b.promo_cents = -(quote.lines.find((l) => l.code === 'promotion')?.cents ?? 0)
    b.pay_cents = payFor(quote.subtotal + b.promo_cents, b.commission_bps)
    if (!b.express) return
    const setting = (key: string) => settingValue(state.catalogue.settings, key, b.city_id)
    b.express = false
    b.asap = false
    b.late_cancel_fee_cents = setting('late_cancel_fee')
    b.late_cancel_cleaner_share_cents = setting('late_cancel_cleaner_share')
  }
  const cancelAs = (
    state: DemoState,
    b: DemoBooking,
    reason: DemoBooking['cancel_reason'],
    fee: number,
  ) => {
    b.status = 'cancelled'
    b.cancelled_at = now()
    b.cancel_reason = reason
    b.cancellation_fee_cents = fee
    charge(state, b, 'late_fee', fee, fee - b.late_cancel_cleaner_share_cents)
    continuePlan(state, b)
  }

  const work = (state: DemoState, b: DemoBooking) => ({
    area_id: areaOf(state, b),
    city_id: b.city_id,
    visit_date: b.visit_date,
    window_start: b.window_start,
    express: b.express,
    asap: b.asap,
    frequency: b.frequency,
    home_type: b.home_type,
    bedrooms: b.bedrooms,
    bathrooms: b.bathrooms,
    clean_type: b.clean_type,
    extras: b.extras,
    has_pets: b.has_pets,
    customer_has_supplies: b.customer_has_supplies,
    minutes: b.quote.minutes,
    subtotal_cents: b.quote.subtotal + b.promo_cents,
    commission_bps: b.commission_bps,
    pay_cents: b.pay_cents,
  })
  const toJob = (state: DemoState, b: DemoBooking): Job => {
    const live = ['accepted', 'on_the_way', 'arrived', 'in_progress'].includes(b.status)
    const started = b.status !== 'accepted' || isVisitDay(b)
    return {
      ...b,
      ...work(state, b),
      contact_phone: live ? b.contact_phone : null,
      access_code: live && started ? b.access_code || null : null,
      price_request: b.price_requests[0] ?? null,
    }
  }

  const log = (
    state: DemoState,
    entry: Omit<HistoryEntry, 'id' | 'changed_at' | 'changed_by_email'>,
  ) =>
    state.history.unshift({
      ...entry,
      id: state.history.length + 1,
      changed_at: now(),
      changed_by_email: user?.email ?? null,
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
      const known = readState().cleaners.find((c) => c.email === email)
      setUser({ id: (role === 'cleaner' && known?.user_id) || `demo-${email}`, email })
    },
    signInWith: async () => {},
    signOut: async () => setUser(null),

    async deleteAccount() {
      const id = user?.id
      changeState((state) => {
        const mine = state.bookings.filter((b) => b.customer_id === id || b.cleaner_id === id)
        if (mine.some((b) => !['finished', 'cancelled', 'no_match'].includes(b.status))) {
          throw new ApiError('account_busy')
        }
        state.cards = state.cards.filter((c) => c !== id)
        state.cleaners = state.cleaners.filter((c) => c.user_id !== id)
        state.bookings = state.bookings.filter((b) => b.customer_id !== id)
      })
      setUser(null)
    },

    setLanguage: async () => {},
    savePushToken: async () => {},
    removePushToken: async () => {},

    getCatalogue: async () => readState().catalogue,
    // A photo's address here is the photo itself.
    fileUrl: async (_bucket, path) => path,
    uploadPhoto: async (_requestId, photo) => keepPhoto(photo.uri),
    createBooking: async (input, expectedTotal) =>
      changeState((state) => {
        const { catalogue } = state
        const repeat = state.bookings.find((b) => b.id === input.request_id)
        if (repeat) return { id: repeat.id, reference: repeat.reference }
        if (cityForPostalCode(catalogue, input.postal_code) !== input.city_id) {
          throw new ApiError('postal_code_not_served')
        }
        if (!isOpen(serviceStatus(catalogue, 'home_cleaning', input.city_id))) {
          throw new ApiError('service_not_open')
        }
        if (!input.express && input.visit_date < addDays(today(), 1)) {
          throw new ApiError('date_not_available')
        }
        if (user && state.blocked[user.id]) throw new ApiError('account_blocked')
        const payment_required = catalogue.paymentMode === 'test'
        if (payment_required && !state.cards.includes(user?.id ?? '')) {
          throw new ApiError('card_needed')
        }
        const full = quoteClean(catalogue, {
          cityId: input.city_id,
          bedrooms: input.bedrooms,
          bathrooms: input.bathrooms,
          cleanType: input.clean_type,
          extras: input.extras,
          frequency: input.frequency,
          start: input.window_start,
          express: input.express,
          day: input.visit_date,
        })
        const promo = input.promo_code
          ? usePromotion(state, input.promo_code, input.city_id, full.subtotal)
          : null
        const quote = promo ? withPromotion(catalogue, input.city_id, full, promo.cents, input.visit_date) : full
        if (quote.total !== expectedTotal) throw new ApiError('price_changed')
        const { request_id, promo_code: _, cleaner_id: wanted, ...rest } = input
        const setting = (key: string) => settingValue(catalogue.settings, key, input.city_id)
        const lastFocus =
          state.bookings
            .find((b) => b.customer_id === user?.id && b.street === input.street)
            ?.focus.filter((task) => tasksFor(input).includes(task)) ?? []
        const booking: DemoBooking = {
          ...rest,
          customer_id: user?.id ?? '',
          id: request_id,
          reference: `HC-${request_id.replace(/-/g, '').slice(0, 8).toUpperCase()}`,
          status: 'requested',
          created_at: now(),
          starts_at: startsAt(input.visit_date, input.window_start),
          quote,
          total_cents: quote.total,
          late_cancel_fee_cents: setting(input.express ? 'express_fee' : 'late_cancel_fee'),
          late_cancel_cleaner_share_cents: input.express
            ? payFor(setting('express_fee'), setting('commission'))
            : setting('late_cancel_cleaner_share'),
          free_cancel_hours: setting('free_cancel_hours'),
          commission_bps: setting('commission'),
          promotion_id: promo?.id ?? null,
          promo_cents: promo?.cents ?? 0,
          pay_cents: payFor(full.subtotal, setting('commission')),
          cancelled_at: null,
          cancellation_fee_cents: null,
          cancel_reason: null,
          cleaner_id: null,
          offers_until: offersUntil(),
          tasks: tasksFor(input),
          tasks_done: [],
          focus: lastFocus,
          late_minutes: null,
          arrived_at: null,
          finished_at: null,
          confirmed_at: null,
          finish_photos: {},
          price_requests: [],
          problems: [],
          refused_by: [],
          payment_required,
          payments: [],
          plan: input.frequency === 'once' ? null : { id: request_id, stopped_at: null },
          preferred_cleaner_id: null,
          preferred_until: null,
        }
        askFirst(state, booking, input.express ? null : wanted)
        state.bookings.unshift(booking)
        return { id: booking.id, reference: booking.reference }
      }),
    checkPromotion: async (code, cityId, subtotal) =>
      usePromotion(readState(), code, cityId, subtotal).cents,
    getBookings: async () =>
      changeState((state) => {
        for (const b of state.bookings) {
          if (b.status === 'requested' && b.offers_until <= now()) b.status = 'no_match'
        }
        const mine = state.bookings
          .filter((b) => role === 'admin' || b.customer_id === user?.id)
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
        return mine.map((b) => ({
          ...b,
          payments: state.payments.filter((p) => p.booking_id === b.id),
        }))
      }),
    previewCancellation: async (id) => feeFor(cancellable(readState(), id)),
    cancelBooking: async (id) =>
      changeState((state) => {
        const b = cancellable(state, id)
        const fee = feeFor(b)
        cancelAs(state, b, 'customer', fee)
        return fee
      }),

    async getMyCleaner(id) {
      const state = readState()
      const b = state.bookings.find((x) => x.id === id)
      if (!b?.cleaner_id) return null
      const c = cleaner(state, b.cleaner_id)
      const approved = c.documents.filter((d) => d.status === 'approved')
      return {
        name: c.display_name ?? '',
        languages: c.languages,
        phone: b.status === 'finished' || b.status === 'cancelled' ? null : c.phone,
        photo_path: approved.find((d) => d.kind === 'profile_photo')?.path ?? null,
        rating: ratingOf(state, c.user_id),
        compliments: complimentsOf(state, c.user_id),
        checks: (['id', 'insurance', 'record_check'] as const).filter((k) =>
          approved.some((d) => d.kind === k),
        ),
      }
    },
    answerPrice: async (requestId, approve) =>
      changeState((state) => {
        const b = state.bookings.find((x) => x.price_requests.some((r) => r.id === requestId))
        const request = b?.price_requests[0]
        if (b?.status !== 'arrived' || request?.status !== 'pending') {
          throw new ApiError('job_changed')
        }
        request.status = approve ? 'approved' : 'declined'
        if (!approve) return
        const subtotal = b.quote.subtotal + request.extra_cents
        const { taxes, total } = taxesOn(state.catalogue, b.city_id, subtotal, b.visit_date)
        const lines = [...b.quote.lines, { code: 'adjustment', cents: request.extra_cents }]
        b.quote = { ...b.quote, lines, subtotal, taxes, total }
        b.total_cents = total
        b.pay_cents = payFor(subtotal + b.promo_cents, b.commission_bps)
      }),
    async previewTime(id, window, date) {
      const state = readState()
      const b = booking(state, id, 'requested', 'accepted', 'no_match')
      return quoteFor(state, b, window, date ?? b.visit_date).total
    },
    chooseAnotherTime: async (id, date, window, expectedTotal) =>
      changeState((state) => {
        const b = booking(state, id, 'no_match')
        reprice(state, b, date, window, expectedTotal)
        b.status = 'requested'
        b.visit_date = date
        b.window_start = window
        b.starts_at = startsAt(date, window)
        b.offers_until = offersUntil()
        b.refused_by = []
      }),
    moveBooking: async (id, date, window, expectedTotal) =>
      changeState((state) => {
        const b = booking(state, id, 'requested', 'accepted')
        const late = Date.parse(b.starts_at) - Date.now() < b.free_cancel_hours * HOUR
        if (b.status === 'accepted' && late) throw new ApiError('move_too_late')
        reprice(state, b, date, window, expectedTotal)
        const last = b.cleaner_id ?? b.preferred_cleaner_id
        b.status = 'requested'
        b.cleaner_id = null
        b.late_minutes = null
        b.visit_date = date
        b.window_start = window
        b.starts_at = startsAt(date, window)
        b.refused_by = []
        askFirst(state, b, last)
      }),
    setFocus: async (id, tasks) =>
      changeState((state) => {
        booking(state, id, 'requested', 'accepted', 'on_the_way', 'arrived').focus = tasks.slice(0, 3)
      }),
    async getMyCleaners() {
      const state = readState()
      const done = state.bookings.filter((b) => b.status === 'finished' && b.customer_id === user?.id)
      return state.cleaners
        .filter((c) => c.status === 'approved' && done.some((b) => b.cleaner_id === c.user_id))
        .map((c) => {
          const visits = done.filter((b) => b.cleaner_id === c.user_id).map((b) => b.visit_date)
          return {
            id: c.user_id,
            name: c.display_name ?? '',
            visits: visits.length,
            last_visit: visits.sort().at(-1) ?? '',
            photo_path: c.documents.find((d) => d.kind === 'profile_photo')?.path ?? null,
            rating: ratingOf(state, c.user_id),
          }
        })
        .sort((a, b) => b.last_visit.localeCompare(a.last_visit))
    },
    confirmJob: async (id) =>
      changeState((state) => {
        booking(state, id, 'finished').confirmed_at = now()
      }),
    async reportProblem(id, kind, details, photos) {
      const photo_paths = await Promise.all(photos.map((p) => keepPhoto(p.uri)))
      changeState((state) => {
        booking(state, id, 'finished').problems.push({
          id: `${id}-${Date.now()}`,
          kind,
          reported_by: user?.id ?? '',
          details,
          photo_paths,
          created_at: now(),
          resolved_at: null,
          resolution: null,
        })
      })
    },

    getRepeats: async () => {
      const state = readState()
      return {
        automatic: !!state.autoRepeats?.includes(user?.id ?? ''),
        next: waiting(state)
          .map((b) => {
            const { visit_date, quote } = nextVisit(state, b)
            const { window_start } = b
            const plan_id = b.plan?.id ?? ''
            return { plan_id, booking_id: b.id, visit_date, window_start, total_cents: quote.total }
          })
          .sort((a, b) => a.visit_date.localeCompare(b.visit_date)),
      }
    },
    requestNextVisit: async (planId) =>
      changeState((state) => {
        const last = waiting(state).find((b) => b.plan?.id === planId)
        if (!last) throw new ApiError('job_changed')
        return bookNext(state, last)
      }),
    setAutoRepeat: async (on) =>
      changeState((state) => {
        const id = user?.id ?? ''
        state.autoRepeats = (state.autoRepeats ?? []).filter((x) => x !== id)
        if (!on) return
        state.autoRepeats.push(id)
        for (const b of waiting(state)) bookNext(state, b)
      }),
    stopRepeating: async (planId) =>
      changeState((state) => {
        for (const b of state.bookings) if (b.plan?.id === planId) b.plan.stopped_at = now()
      }),
    getPosition: async (id) => readState().positions[id] ?? null,

    hasAcceptedTerms: async (kind, version) =>
      (readState().terms ?? []).includes(`${user?.id} ${kind} ${version}`),
    acceptTerms: async (kind, version) =>
      changeState((state) => {
        state.terms = [...(state.terms ?? []), `${user?.id} ${kind} ${version}`]
      }),

    getOfferChoices: async () => readState().offerChoices[user?.id ?? ''] ?? null,
    saveOfferChoices: async ({ email, sms, phone }) =>
      changeState((state) => {
        if (!user) throw new ApiError('not_allowed')
        state.offerChoices[user.id] = { email, sms, phone }
      }),
    stopOffers: async () => true,
    getMailingAddress: async () => readState().mailingAddress,

    async getMyCard() {
      return readState().cards.includes(user?.id ?? '') ? { brand: 'visa', last4: '4242' } : null
    },
    // No Stripe page here: asking for it adds the sample card.
    cardPage: async () =>
      changeState((state) => {
        if (user) state.cards.push(user.id)
        return ''
      }),
    checkCard: async () => {},
    addTip: async (id, cents) =>
      changeState((state) => charge(state, booking(state, id, 'finished'), 'tip', cents, 0)),

    async getReviews(id) {
      const state = readState()
      const reviews = state.reviews.filter((r) => r.booking_id === id)
      const theirs = reviews.find((r) => r.author !== side)
      return {
        mine: reviews.find((r) => r.author === side) ?? null,
        theirs: theirs && isShown(state, theirs) ? theirs : null,
        open: true,
      }
    },
    leaveReview: async (id, rating, comment, compliments) =>
      changeState((state) => {
        const b = booking(state, id, 'finished')
        state.reviews.unshift({
          booking_id: id,
          author: side,
          cleaner_id: b.cleaner_id ?? '',
          rating,
          comment: comment.trim() || null,
          compliments: side === 'customer' && rating >= 4 ? compliments : [],
          created_at: now(),
          hidden_reason: null,
        })
      }),
    async getChat(id) {
      const state = readState()
      const messages = state.chats.filter((m) => m.booking_id === id)
      // Saved only when something changes, or the previews would keep waking each other.
      if (messages.some((m) => m.sender !== side && !m.read)) {
        changeState((s) => {
          for (const m of s.chats) if (m.booking_id === id && m.sender !== side) m.read = true
        })
      }
      return {
        open: chatIsOpen(state.bookings.find((b) => b.id === id)),
        messages: messages.map((m) => ({ ...m, mine: m.sender === side })),
      }
    },
    sendChatMessage: async (id, message) =>
      changeState((state) => {
        if (!chatIsOpen(state.bookings.find((b) => b.id === id))) throw new ApiError('chat_closed')
        state.chats.push({
          ...message,
          booking_id: id,
          sender: side,
          created_at: now(),
          read: false,
        })
      }),
    reportPerson: async (id, details, block) =>
      changeState((state) => {
        const b = state.bookings.find((x) => x.id === id)
        if (!b?.cleaner_id) throw new ApiError('job_changed')
        b.problems.push({
          id: `${id}-${Date.now()}`,
          kind: 'conduct',
          reported_by: user?.id ?? '',
          details,
          photo_paths: [],
          created_at: now(),
          resolved_at: null,
          resolution: null,
        })
        if (block) b.blocked = true
      }),
    async getUnread() {
      const unread: Record<string, number> = {}
      for (const m of readState().chats) {
        if (m.sender !== side && !m.read) unread[m.booking_id] = (unread[m.booking_id] ?? 0) + 1
      }
      return unread
    },
    getMyPayouts: async () => {
      const dues = readState().bookings.filter((b) => b.cleaner_id === user?.id && b.status === 'finished')
      const { sent, next, next_day } = payoutsOf(dues)
      return {
        next_day,
        next_cents: next.reduce((sum, b) => sum + b.pay_cents, 0),
        waiting_cents: 0,
        payouts: sent,
      }
    },
    getPayoutStatus: async () =>
      readState().bookings.some(
        (b) => b.cleaner_id === user?.id && b.payment_required && b.problems.some((p) => !p.resolved_at),
      )
        ? 'held'
        : 'ready',
    payoutPage: async () => '',
    checkPayouts: async () => {},
    async getStatementPayouts() {
      const state = readState()
      const paid = new Set(state.payments.filter((p) => p.status === 'captured').map((p) => p.booking_id))
      return payoutsOf(state.bookings.filter((b) => b.cleaner_id === user?.id && paid.has(b.id)))
        .sent.map((p) => ({ id: p.id, day: p.week, cents: p.amount_cents, test: true }))
        .reverse()
    },
    async getStatementLines() {
      const state = readState()
      const mine = (id: string) => state.bookings.find((b) => b.id === id && b.cleaner_id === user?.id)
      return state.payments
        .flatMap((p): StatementLine[] => {
          const b = mine(p.booking_id)
          if (!b || p.status !== 'captured') return []
          const pay = p.captured_cents - p.platform_cents
          const taxed = p.kind === 'tip' ? 0 : b.quote.taxes.reduce((sum, x) => sum + x.cents, 0)
          const tax = Math.round((taxed * p.captured_cents) / b.total_cents)
          const price =
            p.kind === 'tip'
              ? 0
              : p.kind === 'visit'
                ? b.quote.subtotal + b.promo_cents
                : p.captured_cents - tax
          const line = (kind: StatementLine['kind'], part: number): StatementLine => {
            const share = Math.round(pay * part)
            const whole = Math.round(price * part)
            return {
              id: `${p.id}-${kind}`,
              day: today(new Date(p.created_at)),
              kind,
              reference: p.reference,
              province: state.catalogue.cities.find((c) => c.id === b.city_id)?.province ?? '',
              price: whole,
              fee: p.kind === 'tip' ? 0 : whole - share,
              pay: share,
              tax: Math.round(tax * part),
              test: true,
            }
          }
          return [
            line(p.kind, 1),
            ...(p.refunded_cents ? [line('refund', -p.refunded_cents / p.captured_cents)] : []),
          ]
        })
        .sort((a, b) => a.day.localeCompare(b.day))
    },
    async getJobPayments() {
      const { bookings, payments } = readState()
      return Object.fromEntries(
        bookings
          .filter((b) => b.cleaner_id === user?.id && b.payment_required)
          .map((b) => {
            const own = payments.filter((p) => p.booking_id === b.id)
            return [
              b.id,
              {
                waiting: false,
                paid: own.some((p) => p.kind !== 'tip'),
                tip_cents: own.find((p) => p.kind === 'tip')?.captured_cents ?? 0,
              },
            ]
          }),
      )
    },
    async getMyRating() {
      const state = readState()
      const id = user?.id ?? ''
      return {
        ...ratingOf(state, id),
        comments: shownReviews(state, id).filter((r) => r.comment),
      }
    },
    sharePosition: async (id, latitude, longitude) =>
      changeState((state) => {
        booking(state, id, 'on_the_way')
        state.positions[id] = { latitude, longitude, updated_at: now() }
      }),
    stopSharingPosition: async (id) =>
      changeState((state) => {
        delete state.positions[id]
      }),

    getCleaner: async () => readState().cleaners.find((c) => c.user_id === user?.id) ?? null,
    startApplication: async () =>
      changeState((state) => {
        if (!user || state.cleaners.some((c) => c.user_id === user?.id)) return
        state.cleaners.push({
          user_id: user.id,
          email: user.email,
          status: 'draft',
          display_name: null,
          legal_name: null,
          phone: null,
          birth_date: null,
          home_address: null,
          hst_number: null,
          reference_contacts: [],
          languages: [],
          has_supplies: false,
          areas: [],
          slots: [],
          submitted_at: null,
          references_checked: false,
          call_done: false,
          decision_note: null,
          documents: [],
          takes_express: false,
          takes_after_hours: false,
        })
      }),
    saveCleanerDetails: async (details) =>
      changeState((state) => {
        const age = addDays(today(), -Math.round(18 * 365.25))
        if (details.birth_date && details.birth_date > age) throw new ApiError('too_young')
        Object.assign(cleaner(state), details)
      }),
    saveCleanerAvailability: async (availability) =>
      changeState((state) => {
        Object.assign(cleaner(state), availability)
      }),
    async addCleanerDocument(kind, file) {
      const path = await keepPhoto(file.uri)
      changeState((state) => {
        cleaner(state).documents.unshift({
          id: file.id,
          kind,
          path,
          uploaded_at: now(),
          status: 'pending',
          expires_on: null,
          note: null,
          file_deleted_at: null,
        })
      })
    },
    submitApplication: async () =>
      changeState((state) => {
        const c = cleaner(state)
        c.status = 'submitted'
        c.submitted_at = now()
        c.decision_note = null
      }),
    getDaysOff: async () => readState().daysOff[user?.id ?? ''] ?? [],
    setDayOff: async (day, off) =>
      changeState((state) => {
        const { user_id } = cleaner(state)
        const others = (state.daysOff[user_id] ?? []).filter((d) => d !== day)
        state.daysOff[user_id] = off ? [...others, day].sort() : others
      }),
    // Unlike the real app, a preview job can run late before its day.
    reportLate: async (id, minutes) =>
      changeState((state) => {
        booking(state, id, 'accepted', 'on_the_way').late_minutes = minutes
      }),
    async getMyMilestones() {
      const state = readState()
      const done = state.bookings.filter((b) => b.cleaner_id === user?.id && b.status === 'finished')
      const customers = done.map((b) => b.customer_id)
      return {
        jobs: done.length,
        compliments: complimentsOf(state, user?.id ?? ''),
        returning_customers: new Set(customers.filter((id, i) => customers.indexOf(id) !== i)).size,
        five_stars: shownReviews(state, user?.id ?? '').filter((r) => r.rating === 5).length,
      }
    },
    getExamplePay: async (cityId) => {
      const { catalogue } = readState()
      const { subtotal } = quoteClean(catalogue, {
        cityId,
        bedrooms: 2,
        bathrooms: 1,
        cleanType: 'standard',
        extras: [],
        frequency: 'once',
      })
      return payFor(subtotal, settingValue(catalogue.settings, 'commission', cityId))
    },
    setExtraWork: async (express, afterHours) =>
      changeState((state) => {
        Object.assign(cleaner(state), { takes_express: express, takes_after_hours: afterHours })
      }),
    async getOffers() {
      const state = readState()
      const c = cleaner(state)
      return state.bookings
        .filter((b) => isOffered(state, c, b) && b.offers_until > now())
        .map((b) => ({ ...work(state, b), booking_id: b.id, offers_until: b.offers_until }))
        .sort(
          (a, b) =>
            Number(b.express) - Number(a.express) || a.visit_date.localeCompare(b.visit_date),
        )
    },
    answerOffer: async (id, accept) =>
      changeState((state) => {
        const c = cleaner(state)
        const b = state.bookings.find((x) => x.id === id)
        if (!b || !isOffered(state, c, b)) throw new ApiError('offer_gone')
        if (!accept) return refuse(state, b)
        b.status = 'accepted'
        b.cleaner_id = c.user_id
        if (b.asap) {
          b.starts_at = now()
          b.visit_date = today()
        }
      }),
    async getJobs() {
      const state = readState()
      return state.bookings
        .filter((b) => b.cleaner_id === user?.id)
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
        .map((b) => toJob(state, b))
    },
    cancelJob: async (id) =>
      changeState((state) => refuse(state, booking(state, id, 'accepted', 'on_the_way'))),
    // Unlike the real app, a preview job can start before its day.
    advanceJob: async (id, to) =>
      changeState((state) => {
        const from = { on_the_way: 'accepted', arrived: 'on_the_way', in_progress: 'arrived' } as const
        const b = booking(state, id, from[to])
        if (to === 'in_progress' && b.price_requests[0]?.status === 'pending') {
          throw new ApiError('price_pending')
        }
        if (to === 'arrived') {
          b.arrived_at = now()
          delete state.positions[id]
        }
        b.status = to
      }),
    setTask: async (id, task, done) =>
      changeState((state) => {
        const b = booking(state, id, 'in_progress')
        b.tasks_done = b.tasks_done.filter((t) => t !== task)
        if (done) b.tasks_done.push(task)
      }),
    async finishJob(id, photos) {
      const keep = async (p?: Photo) => (p ? keepPhoto(p.uri) : undefined)
      const kept = { kitchen: await keep(photos?.kitchen), bathroom: await keep(photos?.bathroom) }
      changeState((state) => {
        const b = booking(state, id, 'in_progress')
        if (b.tasks.some((t) => !b.tasks_done.includes(t))) throw new ApiError('tasks_left')
        b.status = 'finished'
        b.finished_at = now()
        if (photos) b.finish_photos = kept
        charge(state, b, 'visit', b.total_cents, b.total_cents - b.pay_cents)
        continuePlan(state, b)
      })
    },
    reportNoAccess: async (id) =>
      changeState((state) => {
        const b = booking(state, id, 'arrived')
        const since = Date.now() - Date.parse(b.arrived_at ?? now())
        if (since < 20 * 60_000) throw new ApiError('wait_longer')
        cancelAs(state, b, 'no_access', b.late_cancel_fee_cents)
      }),
    leaveJob: async (id, reason) =>
      changeState((state) => {
        const b = booking(state, id, 'arrived', 'in_progress')
        cancelAs(state, b, 'cleaner_left', 0)
        b.problems.push({
          id: `${id}-left`,
          kind: 'left',
          reported_by: b.cleaner_id ?? '',
          details: reason,
          photo_paths: [],
          created_at: now(),
          resolved_at: null,
          resolution: null,
        })
      }),
    requestPrice: async (id, extra_cents, reason) =>
      changeState((state) => {
        const b = booking(state, id, 'arrived')
        if (extra_cents > b.quote.subtotal) throw new ApiError('value_out_of_range')
        if (b.price_requests.length) throw new ApiError('price_already_asked')
        b.price_requests.push({ id: `${id}-price`, extra_cents, reason, status: 'pending' })
      }),

    getAdmin: async () => superadmin(),
    getTeam: async () => {
      const { team, jobRoles } = readState()
      const me = superadmin()
      return {
        people: [
          ...(me ? [me] : []),
          ...team.map(({ job_role_id, ...person }) => ({
            ...person,
            user_id: null,
            main_account: false,
            job_role: jobRoles.find((r) => r.id === job_role_id) ?? null,
          })),
        ],
        job_roles: jobRoles,
      }
    },
    saveAdmin: async (admin) =>
      changeState((state) => {
        if (admin.email === user?.email) throw new ApiError('not_yourself')
        state.team = state.team.filter((a) => a.email !== admin.email)
        state.team.push(admin)
      }),
    removeAdmin: async (email) =>
      changeState((state) => {
        state.team = state.team.filter((a) => a.email !== email)
      }),
    saveJobRole: async ({ id, ...role }) =>
      changeState((state) => {
        const existing = state.jobRoles.find((r) => r.id === id)
        if (existing) Object.assign(existing, role)
        else state.jobRoles.push({ ...role, id: crypto.randomUUID() })
      }),
    deleteJobRole: async (id) =>
      changeState((state) => {
        if (state.team.some((a) => a.job_role_id === id)) throw new ApiError('job_role_in_use')
        state.jobRoles = state.jobRoles.filter((r) => r.id !== id)
      }),
    getBlockedCustomers: async () => readState().blocked,
    blockCustomer: async (id, reason) =>
      changeState((state) => {
        if (reason === null) delete state.blocked[id]
        else state.blocked[id] = reason
      }),
    saveSettings: async (category_id, changes) =>
      changeState((state) => {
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
      }),
    setServiceStatus: async (category_id, city_id, status) =>
      changeState((state) => {
        const ready = state.catalogue.categories.find((c) => c.id === category_id)?.ready
        if (isOpen(status) && !ready) throw new ApiError('service_not_ready')
        const row = state.catalogue.categoryCities.find(
          (c) => c.category_id === category_id && c.city_id === city_id,
        )
        if (!row) throw new ApiError('unknown')
        log(state, {
          category_id,
          item: 'status',
          city_id,
          old_value: row.status,
          new_value: status,
        })
        row.status = status
      }),
    getHistory: async () => readState().history,
    getApplications: async () => readState().cleaners,
    async getCleanerSummaries() {
      const { cleaners, bookings } = readState()
      return cleaners.map((c) => ({
        user_id: c.user_id,
        name: c.display_name ?? '',
        status: c.status,
        jobs_finished: bookings.filter(
          (b) => b.cleaner_id === c.user_id && b.status === 'finished',
        ).length,
        recent_cancellations: 0,
      }))
    },
    reviewDocument: async (id, decision) =>
      changeState((state) => {
        const document = state.cleaners.flatMap((c) => c.documents).find((d) => d.id === id)
        if (!document) throw new ApiError('unknown')
        if (decision.approve && document.kind === 'insurance' && (decision.expiresOn ?? '') <= today()) {
          throw new ApiError('expiry_required')
        }
        if (!decision.approve && !decision.note.trim()) throw new ApiError('reason_required')
        document.status = decision.approve ? 'approved' : 'rejected'
        document.expires_on = decision.expiresOn
        document.note = decision.note.trim() || null
      }),
    saveCleanerChecks: async (id, referencesChecked, callDone) =>
      changeState((state) => {
        const c = cleaner(state, id)
        c.references_checked = referencesChecked
        c.call_done = callDone
      }),
    decideCleaner: async (id, status, note) =>
      changeState((state) => {
        const c = cleaner(state, id)
        const approved = new Set(
          c.documents.filter((d) => d.status === 'approved').map((d) => d.kind),
        )
        if (status === 'approved') {
          if (!c.references_checked || !c.call_done || approved.size < 5) {
            throw new ApiError('checks_incomplete')
          }
        } else if (!note.trim()) {
          throw new ApiError('reason_required')
        }
        c.status = status
        c.decision_note = note.trim() || null
      }),
    resolveProblem: async (id, resolution) =>
      changeState((state) => {
        const problem = state.bookings.flatMap((b) => b.problems).find((p) => p.id === id)
        if (!problem || !resolution.trim()) throw new ApiError('reason_required')
        problem.resolved_at = now()
        problem.resolution = resolution.trim()
      }),
    getPayments: async () => readState().payments,
    getPayouts: async () => {
      const state = readState()
      const all = state.cleaners.map((c) => ({
        cleaner: c.display_name ?? c.email,
        ...payoutsOf(state.bookings.filter((b) => b.cleaner_id === c.user_id && b.status === 'finished')),
      }))
      return {
        next_day: nextMonday(today()),
        owed_cents: all.flatMap((x) => x.next).reduce((sum, b) => sum + b.pay_cents, 0),
        waiting_cents: 0,
        payouts: all
          .flatMap(({ cleaner, sent }) =>
            sent.map((p) => ({ ...p, cleaner, stuck: false, last_error: null })),
          )
          .sort((a, b) => b.week.localeCompare(a.week)),
      }
    },
    retryPayout: async () => {},
    refundPayment: async (id, cents, reason) =>
      changeState((state) => {
        if (!reason.trim()) throw new ApiError('reason_required')
        const payment = state.payments.find((p) => p.id === id)
        if (!payment || !(cents > 0) || cents > payment.captured_cents - payment.refunded_cents) {
          throw new ApiError('value_out_of_range')
        }
        payment.refunded_cents += cents
      }),
    setPaymentMode: async (mode) =>
      changeState((state) => {
        log(state, {
          category_id: 'home_cleaning',
          item: 'payments',
          city_id: null,
          old_value: state.catalogue.paymentMode,
          new_value: mode,
        })
        state.catalogue.paymentMode = mode
      }),
    async getBooks(from, to, withTests) {
      const all = bookEntries(readState(), withTests).filter((e) => e.day <= to)
      const owed = (tax: 'gst_hst' | 'qst') =>
        all.reduce((sum, e) => {
          if (e.kind === 'expense') return sum - e[tax]
          if (e.kind === 'tax_payment') return e.category === `tax_${tax}` ? sum - e.total : sum
          return sum + e[tax]
        }, 0)
      return {
        entries: all.filter((e) => e.day >= from).sort((a, b) => b.day.localeCompare(a.day)),
        owed: { gst_hst: owed('gst_hst'), qst: owed('qst') },
      }
    },
    getExpense: async (id) => {
      const expense = readState().expenses.find((e) => e.id === id)
      if (!expense) throw new ApiError('job_changed')
      return expense
    },
    async saveExpense(expense, receipt, replaces) {
      const receipt_path = receipt ? await keepPhoto(receipt.uri) : expense.receipt_path
      changeState((state) => {
        state.expenses = state.expenses.filter((e) => e.id !== replaces)
        state.expenses.push({ ...expense, receipt_path })
      })
    },
    voidExpense: async (id) =>
      changeState((state) => {
        state.expenses = state.expenses.filter((e) => e.id !== id)
      }),
    getTaxSettings: async () => readState().taxSettings,
    saveTaxSettings: async (settings) =>
      changeState((state) => {
        state.taxSettings = {
          ...settings,
          other_sales_on: settings.other_sales_year === null ? null : today(),
        }
        for (const tax of state.catalogue.taxes) {
          tax.since =
            tax.code === 'qst'
              ? settings.qst_number && settings.qst_since
              : settings.gst_hst_number && settings.gst_hst_since
        }
      }),
    async getSales(withTests) {
      const state = readState()
      const entries = bookEntries(state, withTests).filter((e) =>
        ['visit', 'late_fee', 'refund'].includes(e.kind),
      )
      return {
        quarters: lastQuarters(today()).map((start, i, all) => ({
          start,
          cents: entries
            .filter((e) => e.day >= start && (!i || e.day < (all[i - 1] ?? '')))
            .reduce((sum, e) => sum + e.total - e.gst_hst - e.qst, 0),
        })),
        untaxed: state.bookings.filter(
          (b) =>
            b.status !== 'cancelled' &&
            b.status !== 'no_match' &&
            b.quote.taxes.length < taxesOn(state.catalogue, b.city_id, 100, b.visit_date).taxes.length,
        ).length,
      }
    },
    async getPromotions() {
      const state = readState()
      const choices = Object.values(state.offerChoices)
      const email_people = choices.filter((c) => c.email).length
      const sms_people = choices.filter((c) => c.sms).length
      return {
        mailing_address: state.mailingAddress,
        sms_ready: true,
        email_people,
        sms_people,
        promotions: state.promotions.map((p) => {
          const uses = state.bookings.filter((b) => counts(b) && b.promotion_id === p.id)
          return {
            ...p,
            uses: uses.length,
            given_cents: uses.reduce((sum, b) => sum + b.promo_cents, 0),
            email_audience: email_people,
            sms_audience: sms_people,
          }
        }),
      }
    },
    createPromotion: async (promotion) =>
      changeState((state) => {
        const p = { ...promotion, code: promotion.code.toUpperCase().replace(/[\s-]/g, '') }
        if (p.ends_on < today()) throw new ApiError('promo_ended')
        if (state.promotions.some((x) => x.code === p.code)) throw new ApiError('code_taken')
        for (const city of p.city_ids ?? state.catalogue.cities.map((c) => c.id)) {
          const setting = (key: string) => settingValue(state.catalogue.settings, key, city)
          const smallest = Math.max(setting('base_1'), p.min_subtotal_cents)
          const share = smallest - payFor(smallest, setting('commission'))
          const wanted = p.amount_cents ?? Math.floor((smallest * (p.percent_bps ?? 0) + 5_000) / 10_000)
          if (wanted > share) throw new ApiError('discount_above_share')
        }
        state.promotions.unshift({
          ...p,
          id: crypto.randomUUID(),
          created_at: now(),
          stopped_at: null,
          sends: [],
        })
      }),
    stopPromotion: async (id) =>
      changeState((state) => {
        const p = state.promotions.find((x) => x.id === id)
        if (p) p.stopped_at = now()
      }),
    saveMailingAddress: async (address) =>
      changeState((state) => {
        state.mailingAddress = address.trim()
      }),
    sendPromotion: async (id, channel, note, test) =>
      changeState((state) => {
        const p = state.promotions.find((x) => x.id === id)
        if (!p || p.stopped_at) throw new ApiError('promo_ended')
        if (!state.mailingAddress) throw new ApiError('address_needed')
        if (!note.en.trim() !== !note.fr.trim()) throw new ApiError('note_needs_both')
        if (test) return 1
        const people = Object.values(state.offerChoices).filter((c) => c[channel]).length
        if (!people) throw new ApiError('nobody_to_send')
        p.sends.push({ channel, created_at: now(), people, sent: people, failed: 0 })
        return people
      }),
    async getApplicationWarnings(id) {
      const { cleaners } = readState()
      const c = cleaners.find((x) => x.user_id === id)
      const others = cleaners.filter((x) => x.user_id !== id)
      return others.some((o) => o.phone && o.phone === c?.phone) ? ['same_phone'] : []
    },
    async getAllReviews() {
      const state = readState()
      return state.reviews.map((r) => ({
        ...r,
        reference: state.bookings.find((b) => b.id === r.booking_id)?.reference ?? '',
      }))
    },
    hideReview: async (id, author, reason) =>
      changeState((state) => {
        if (!reason.trim()) throw new ApiError('reason_required')
        const review = state.reviews.find((r) => r.booking_id === id && r.author === author)
        if (review) review.hidden_reason = reason.trim()
      }),
    readChat: async (id) => readState().chats.filter((m) => m.booking_id === id),
  }
}
