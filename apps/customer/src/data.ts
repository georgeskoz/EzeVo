import { type Booking, type Catalogue, type Quote, type User, quoteClean } from '@marketplace/core'
import { LIVE, api, useCatalogue } from '@marketplace/mobile'
import { useQuery } from '@tanstack/react-query'
import { type Draft, useDraft, usePreferences } from './store'

export const quoteDraft = (catalogue: Catalogue, draft: Draft, cityId: string) =>
  quoteClean(catalogue, {
    cityId,
    bedrooms: draft.bedrooms,
    bathrooms: draft.bathrooms,
    cleanType: draft.cleanType,
    extras: draft.extras,
    frequency: draft.frequency,
  })

export function useQuote() {
  const catalogue = useCatalogue()
  const cityId = usePreferences((s) => s.cityId)
  const draft = useDraft((s) => s.draft)
  return quoteDraft(catalogue, draft, cityId)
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

const isOver = (b: Booking) =>
  b.status === 'cancelled' || b.status === 'no_match' || b.status === 'finished'

export const useBookingsQuery = (user: User | null | undefined) =>
  useQuery({
    queryKey: ['bookings', user?.id],
    queryFn: () => api.getBookings(),
    enabled: !!user,
    ...LIVE,
    refetchInterval: (query) => (query.state.data?.every(isOver) ? false : LIVE.refetchInterval),
  })
