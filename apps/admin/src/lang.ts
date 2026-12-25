import { type Lang, formatDate } from '@marketplace/core'
import { useSyncExternalStore } from 'react'

const KEY = 'admin-language'
const listeners = new Set<() => void>()

/** English first, then French. */
export type Words = [en: string, fr: string]

export let lang: Lang = (globalThis.localStorage?.getItem(KEY) ??
  globalThis.navigator?.language?.slice(0, 2)) === 'fr' ? 'fr' : 'en'

/** The words to show now. App draws every page again when the language changes. */
export const t = (...[en, fr]: Words) => (lang === 'fr' ? fr : en)

export function setLang(next: Lang) {
  lang = next
  localStorage.setItem(KEY, next)
  for (const listener of listeners) listener()
}

export const useLang = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => lang,
  )

export const nameOf = (item: { name_en: string; name_fr: string }) => t(item.name_en, item.name_fr)

const format = (iso: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(t('en-CA', 'fr-CA'), options).format(new Date(iso))

export const formatDay = (iso: string) => format(iso, { dateStyle: 'medium' })
export const formatMoment = (iso: string) => format(iso, { dateStyle: 'medium', timeStyle: 'short' })
export const formatLongDate = (date: string) => formatDate(date.slice(0, 10), lang, { dateStyle: 'long' })
