import type {
  AccessMethod,
  CleanType,
  Extra,
  Frequency,
  HomeType,
  Lang,
  Photo,
  WindowStart,
} from '@marketplace/core'
import { includedBathrooms } from '@marketplace/core'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { randomUUID } from 'expo-crypto'
import { getLocales } from 'expo-localization'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { strings } from './strings'

interface Preferences {
  lang: Lang
  cityId: string
  set(values: Partial<Pick<Preferences, 'lang' | 'cityId'>>): void
}

export const usePreferences = create<Preferences>()(
  persist(
    (set) => ({
      lang: getLocales()[0]?.languageCode === 'fr' ? 'fr' : 'en',
      cityId: 'toronto',
      set: (values) => set(values),
    }),
    { name: 'preferences', storage: createJSONStorage(() => AsyncStorage) },
  ),
)

export function useStrings() {
  const lang = usePreferences((s) => s.lang)
  return { lang, t: strings[lang] }
}

export interface Draft {
  /** Sent with the booking, so a retry never books twice. */
  requestId: string
  bedrooms: number
  bathrooms: number
  cleanType: CleanType
  extras: Extra[]
  street: string
  unit: string
  postalCode: string
  homeType: HomeType
  visitDate: string | null
  windowStart: WindowStart
  frequency: Frequency
  accessMethod: AccessMethod
  accessCode: string
  hasPets: boolean
  hasSupplies: boolean
  notes: string
  photos: Photo[]
  name: string
  phone: string
}

const emptyDraft = (): Draft => ({
  requestId: randomUUID(),
  bedrooms: 2,
  bathrooms: 1,
  cleanType: 'standard',
  extras: [],
  street: '',
  unit: '',
  postalCode: '',
  homeType: 'condo',
  visitDate: null,
  windowStart: 9,
  frequency: 'once',
  accessMethod: 'home',
  accessCode: '',
  hasPets: false,
  hasSupplies: false,
  notes: '',
  photos: [],
  name: '',
  phone: '',
})

interface DraftStore {
  draft: Draft
  update(values: Partial<Draft>): void
  setBedrooms(bedrooms: number): void
  setCleanType(cleanType: CleanType): void
  startOver(): void
}

export const useDraft = create<DraftStore>((set) => ({
  draft: emptyDraft(),
  update: (values) => set((s) => ({ draft: { ...s.draft, ...values } })),
  setBedrooms: (bedrooms) =>
    set((s) => ({ draft: { ...s.draft, bedrooms, bathrooms: includedBathrooms(bedrooms) } })),
  // A move-out clean happens once.
  setCleanType: (cleanType) =>
    set((s) => ({
      draft: {
        ...s.draft,
        cleanType,
        frequency: cleanType === 'move' ? 'once' : s.draft.frequency,
      },
    })),
  startOver: () => set({ draft: emptyDraft() }),
}))
