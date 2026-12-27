import type {
  AccessMethod,
  Booking,
  CleanType,
  Extra,
  Frequency,
  HomeType,
  Photo,
} from '@marketplace/core'
import { DAY_WINDOWS, EVENING_WINDOWS, includedBathrooms, normalizePhone, normalizePostalCode } from '@marketplace/core'
import { citySite, isDemo, isWeb, shared, useLanguage } from '@marketplace/mobile'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { randomUUID } from 'expo-crypto'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { strings } from './strings'

/** As the database reads it: "hello 20" is HELLO20. */
export const tidyCode = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20)

interface Preferences {
  cityId: string
  setCity(cityId: string): void
}

export const usePreferences = create<Preferences>()(
  persist(
    (set) => ({
      cityId: citySite?.cities[0] ?? 'toronto',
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
  /** Today, for a fee. The day and how often are then not asked. */
  express: boolean
  /** Express with no window: whoever accepts comes right away. */
  asap: boolean
  visitDate: string | null
  windowStart: number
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
  promoCode: string
  /** Asked first, if they still can be. */
  cleanerId: string | null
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
  express: false,
  asap: true,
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
  promoCode: '',
  cleanerId: null,
})

/** The home and the person, which rarely change. */
export const homeFrom = (b: Booking): Partial<Draft> => ({
  street: b.street,
  unit: b.unit ?? '',
  postalCode: b.postal_code,
  homeType: b.home_type,
  accessMethod: b.access_method,
  accessCode: '',
  hasPets: b.has_pets,
  hasSupplies: b.customer_has_supplies,
  photoConsent: b.photo_consent,
  notes: b.notes ?? '',
  name: b.contact_name,
  phone: b.contact_phone.replace(/^\+1/, ''),
})

export const WINDOWS = [...DAY_WINDOWS, ...EVENING_WINDOWS]

export const draftFrom = (b: Booking): Partial<Draft> => ({
  ...homeFrom(b),
  bedrooms: b.bedrooms,
  bathrooms: b.bathrooms,
  cleanType: b.clean_type,
  extras: b.extras,
  express: false,
  windowStart: b.asap ? 9 : b.window_start,
  frequency: 'once',
})

interface DraftStore {
  draft: Draft
  update(values: Partial<Draft>): void
  setBedrooms(bedrooms: number): void
  setCleanType(cleanType: CleanType): void
  /** The first step of a new request, keeping what is already filled in. */
  begin(express: boolean): void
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
  begin: (express) => set((s) => ({ draft: { ...s.draft, express, asap: true } })),
  startOver: () => set({ draft: emptyDraft() }),
}))

// A browser may reload the page halfway through. The form comes back in the same tab, except the
// door code, which is not written down anywhere, and the photos, which cannot be.
if (isWeb && !isDemo) {
  try {
    const saved = sessionStorage.getItem('draft')
    if (saved) useDraft.getState().update(JSON.parse(saved))
  } catch {
    // Without it, the form starts empty.
  }
  useDraft.subscribe(({ draft: { accessCode, photos, ...rest } }) => {
    try {
      sessionStorage.setItem('draft', JSON.stringify(rest))
    } catch {
      // Same as above.
    }
  })
}

// The links in our offers and posts carry the code: toronto.ezevo.ca/?code=HELLO20
if (isWeb && !isDemo) {
  const code = new URLSearchParams(window.location.search).get('code')
  if (code) useDraft.getState().update({ promoCode: tidyCode(code) })
}

/** The first page with something still missing, as after a reload. Nothing when all is there. */
export function unfinished(draft: Draft): 'Time' | 'Place' | 'Photos' | null {
  const { accessMethod } = draft
  if (!draft.visitDate && !draft.express) return 'Time'
  if (
    draft.street.trim().length < 3 ||
    !normalizePostalCode(draft.postalCode) ||
    !draft.name.trim() ||
    !normalizePhone(draft.phone) ||
    ((accessMethod === 'lockbox' || accessMethod === 'door_code') && !draft.accessCode.trim())
  ) {
    return 'Place'
  }
  return draft.cleanType === 'move' && draft.photos.length === 0 ? 'Photos' : null
}
