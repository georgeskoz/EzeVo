import type {
  AccessMethod,
  CleanType,
  Extra,
  Frequency,
  HomeType,
  Photo,
  WindowStart,
} from '@marketplace/core'
import { includedBathrooms } from '@marketplace/core'
import { shared, useLanguage } from '@marketplace/mobile'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { randomUUID } from 'expo-crypto'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { strings } from './strings'

interface Preferences {
  cityId: string
  setCity(cityId: string): void
}

export const usePreferences = create<Preferences>()(
  persist(
    (set) => ({
      cityId: 'toronto',
      setCity: (cityId) => set({ cityId }),
    }),
    { name: 'preferences', storage: createJSONStorage(() => AsyncStorage) },
  ),
)

const all = {
  en: { ...shared.en, ...strings.en },
  fr: { ...shared.fr, ...strings.fr },
}

export function useStrings() {
  const lang = useLanguage((s) => s.lang)
  return { lang, t: all[lang] }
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
  photoConsent: boolean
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
  photoConsent: false,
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
