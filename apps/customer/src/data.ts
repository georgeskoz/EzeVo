import { type Booking, type Catalogue, type User, quoteClean } from '@marketplace/core'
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
