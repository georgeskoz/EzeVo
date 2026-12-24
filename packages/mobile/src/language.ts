import type { Lang } from '@marketplace/core'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { getLocales } from 'expo-localization'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { shared } from './strings'

export const useLanguage = create<{ lang: Lang; setLang(lang: Lang): void }>()(
  persist(
    (set) => ({
      lang: getLocales()[0]?.languageCode === 'fr' ? 'fr' : 'en',
      setLang: (lang) => set({ lang }),
    }),
    { name: 'language', storage: createJSONStorage(() => AsyncStorage) },
  ),
)

export const useSharedStrings = () => shared[useLanguage((s) => s.lang)]
