import {
  type Booking,
  type Catalogue,
  type Lang,
  type Quote,
  type User,
  currentHour,
  formatPercent,
  isOpen,
  quoteClean,
  serviceStatus,
  today,
} from '@marketplace/core'
import { LIVE, api, nameOf, useCatalogue, useUser } from '@marketplace/mobile'
import { useQuery } from '@tanstack/react-query'
import { draftFrom, type Draft, useDraft, usePreferences } from './store'

/** When the visit is, from the form. As soon as possible is priced at the hour it is asked. */
export function timeOf(draft: Draft) {
  if (!draft.express) {
    return {
      visit_date: draft.visitDate ?? '',
      window_start: draft.windowStart,
      frequency: draft.frequency,
      express: false,
      asap: false,
    }
  }
  const hour = currentHour()
  const asap = draft.asap || draft.windowStart <= hour
  return {
    visit_date: today(),
    window_start: asap ? hour : draft.windowStart,
    frequency: 'once' as const,
    express: true,
    asap,
  }
}

export function quoteDraft(catalogue: Catalogue, draft: Draft, cityId: string) {
  const time = timeOf(draft)
  return quoteClean(catalogue, {
    cityId,
    bedrooms: draft.bedrooms,
    bathrooms: draft.bathrooms,
    cleanType: draft.cleanType,
    extras: draft.extras,
    frequency: time.frequency,
    start: time.window_start,
    express: time.express,
    day: time.visit_date,
  })
}

export function useQuote() {
  const catalogue = useCatalogue()
  const cityId = usePreferences((s) => s.cityId)
  const draft = useDraft((s) => s.draft)
  return quoteDraft(catalogue, draft, cityId)
}

/** "HST (13%)" */
export function taxLabel(catalogue: Catalogue, cityId: string, code: string, lang: Lang) {
  const province = catalogue.cities.find((c) => c.id === cityId)?.province
  const tax = catalogue.taxes.find((x) => x.code === code && x.province === province)
  // A visit keeps its tax even if we stop charging it later.
  const old: Record<string, [string, string]> = { hst: ['HST', 'TVH'], gst: ['GST', 'TPS'], qst: ['QST', 'TVQ'] }
  return tax
    ? `${nameOf(tax, lang)} (${formatPercent(tax.rate / 1000, lang)})`
    : (old[code]?.[lang === 'fr' ? 1 : 0] ?? '')
}

/** What the code takes off this price, checked again when the price, city or person changes. */
export const usePromotion = (quote: Quote, user: User | null | undefined) => {
  const cityId = usePreferences((s) => s.cityId)
  const code = useDraft((s) => s.draft.promoCode)
  return useQuery({
    queryKey: ['promotion', code, cityId, quote.subtotal, user?.id],
    queryFn: () => api.checkPromotion(code, cityId, quote.subtotal),
    enabled: !!code && user !== undefined,
    staleTime: 0,
    retry: false,
  })
}

export const useMailingAddress = () =>
  useQuery({ queryKey: ['mailing-address'], queryFn: () => api.getMailingAddress() }).data

export const useOfferChoices = (user: User | null | undefined) =>
  useQuery({
    queryKey: ['offer-choices', user?.id],
    queryFn: () => api.getOfferChoices(),
    enabled: !!user,
  })

export const isOver = (b: Booking) =>
  b.status === 'cancelled' || b.status === 'no_match' || b.status === 'finished'

export const useBookingsQuery = (user: User | null | undefined) =>
  useQuery({
    queryKey: ['bookings', user?.id],
    queryFn: () => api.getBookings(),
    enabled: !!user,
    ...LIVE,
    refetchInterval: (query) => (query.state.data?.every(isOver) ? false : LIVE.refetchInterval),
  })

/** What to ask about repeat visits. Read again when a visit begins or ends. */
export function useRepeats() {
  const user = useUser()
  const bookings = useBookingsQuery(user).data
  const visits = bookings?.filter((b) => b.plan).map((b) => `${b.id} ${b.status}`)
  return useQuery({
    queryKey: ['bookings', user?.id, 'repeats', visits],
    queryFn: () => api.getRepeats(),
    enabled: !!user && !!bookings,
    placeholderData: (before) => before,
  }).data
}

/** Who finished a visit here before, and can be asked first. */
export const useMyCleaners = (user: User | null | undefined) =>
  useQuery({
    queryKey: ['my-cleaners', user?.id],
    queryFn: () => api.getMyCleaners(),
    enabled: !!user,
    refetchOnMount: 'always',
  }).data

/** The booking a page is about. */
export function useBooking(id: string) {
  const user = useUser()
  const bookings = useBookingsQuery(user)
  return { user, bookings, booking: bookings.data?.find((b) => b.id === id) }
}

/** Who comes, once someone has accepted. */
export const useCleaner = (booking: Booking | undefined) =>
  useQuery({
    queryKey: ['my-cleaner', booking?.id, booking?.cleaner_id, booking?.status],
    queryFn: () => api.getMyCleaner(booking?.id ?? ''),
    enabled: !!booking?.cleaner_id,
  }).data

/** The soonest visit still to come, and the latest one finished. */
export function nextAndLast(bookings: Booking[] | undefined) {
  const by = (list: Booking[] = []) => list.sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  return {
    next: by(bookings?.filter((b) => !isOver(b)))[0],
    last: by(bookings?.filter((b) => b.status === 'finished')).at(-1),
  }
}

/** The price today of a clean like this one, or null where bookings are closed. */
export const priceAgain = (catalogue: Catalogue, booking: Booking) =>
  isOpen(serviceStatus(catalogue, 'home_cleaning', booking.city_id))
    ? quoteDraft(catalogue, { ...useDraft.getState().draft, ...draftFrom(booking) }, booking.city_id)
        .subtotal
    : null

/** Fills in the form from an earlier visit. Only the day, and any code to get in, are left. */
export function startAgain(booking: Booking, express = false) {
  const { startOver, update } = useDraft.getState()
  usePreferences.getState().setCity(booking.city_id)
  startOver()
  update({ ...draftFrom(booking), cleanerId: booking.cleaner_id, express })
}
