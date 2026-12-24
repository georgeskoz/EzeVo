import { ApiError, type Bucket, type Catalogue, type Lang, type User } from '@marketplace/core'
import { QueryClient, focusManager, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { AppState, Platform } from 'react-native'
import { api, isDemo } from './connect'
import type { SharedStrings } from './strings'

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, retry: 1 } },
})

/** For things other people change: checked regularly, and whenever the app comes back to the front. */
export const LIVE = { staleTime: 0, refetchOnMount: 'always', refetchInterval: 15_000 } as const

export const useCatalogueQuery = () =>
  useQuery({
    queryKey: ['catalogue'],
    queryFn: () => api.getCatalogue(),
    refetchOnMount: 'always',
  })

/** For screens shown only once the catalogue has loaded. */
export function useCatalogue(): Catalogue {
  const { data } = useCatalogueQuery()
  if (!data) throw new Error('The catalogue has not loaded')
  return data
}

export function useUser(): User | null | undefined {
  const [user, setUser] = useState<User | null>()
  useEffect(() => {
    api.getUser().then(setUser, () => setUser(null))
    return api.onUserChange(setUser)
  }, [])
  return user
}

export const useFileUrl = (bucket: Bucket, path: string | null | undefined) =>
  useQuery({
    queryKey: ['file', bucket, path],
    queryFn: () => api.fileUrl(bucket, path ?? ''),
    enabled: !!path,
    staleTime: 30 * 60_000,
  }).data

export const nameOf = (item: { name_en: string; name_fr: string }, lang: Lang) =>
  lang === 'fr' ? item.name_fr : item.name_en

export function errorText(error: unknown, t: SharedStrings): string {
  const code = error instanceof ApiError ? error.code : 'unknown'
  return t.errors[code] ?? t.errors.unknown ?? ''
}

// The browser already reports this by itself.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'))
}

// The previews share one browser store, so what happens in one shows in the others straight away.
if (isDemo && Platform.OS === 'web') {
  window.addEventListener('storage', () => queryClient.invalidateQueries())
}
