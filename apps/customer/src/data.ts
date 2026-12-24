import {
  ApiError,
  type Catalogue,
  type Lang,
  type User,
  type City,
  quoteClean,
} from '@marketplace/core'
import { QueryClient, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Platform } from 'react-native'
import { api, isDemo } from './api'
import { type Draft, type useStrings, useDraft, usePreferences } from './store'

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, retry: 1 } },
})

export const useCatalogueQuery = () =>
  useQuery({ queryKey: ['catalogue'], queryFn: api.getCatalogue, refetchOnMount: 'always' })

/** For screens shown only once the catalogue has loaded. */
export function useCatalogue(): Catalogue {
  const { data } = useCatalogueQuery()
  if (!data) throw new Error('The catalogue has not loaded')
  return data
}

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

export function useUser(): User | null | undefined {
  const [user, setUser] = useState<User | null>()
  useEffect(() => {
    api.getUser().then(setUser, () => setUser(null))
    return api.onUserChange(setUser)
  }, [])
  return user
}

export const useBookingsQuery = (user: User | null | undefined) =>
  useQuery({
    queryKey: ['bookings', user?.id],
    queryFn: api.getBookings,
    enabled: !!user,
    refetchOnMount: 'always',
  })

export const nameOf = (item: Pick<City, 'name_en' | 'name_fr'>, lang: Lang) =>
  lang === 'fr' ? item.name_fr : item.name_en

export function errorText(error: unknown, t: ReturnType<typeof useStrings>['t']): string {
  const code = error instanceof ApiError ? error.code : 'unknown'
  return t.errors[code] ?? t.errors.unknown ?? ''
}

// In a preview, a price saved in the admin tab shows here straight away.
if (isDemo && Platform.OS === 'web') {
  window.addEventListener('storage', () => queryClient.invalidateQueries())
}
