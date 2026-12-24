import type { Catalogue, ServiceStatus } from './types'

/** Returns "M6K 3P6", or null while the code is incomplete or impossible. */
export function normalizePostalCode(text: string): string | null {
  const compact = text.toUpperCase().replace(/[\s-]/g, '')
  return /^[A-Z]\d[A-Z]\d[A-Z]\d$/.test(compact)
    ? `${compact.slice(0, 3)} ${compact.slice(3)}`
    : null
}

/** Returns "+14165550123", or null if it is not a Canadian or US number. */
export function normalizePhone(text: string): string | null {
  const digits = text.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '')
  return /^[2-9]\d{9}$/.test(digits) ? `+1${digits}` : null
}

export function cityForPostalCode(catalogue: Catalogue, postalCode: string): string | null {
  const match = catalogue.postalPrefixes
    .filter((p) => postalCode.startsWith(p.prefix))
    .sort((a, b) => b.prefix.length - a.prefix.length)[0]
  return match?.city_id ?? null
}

export function serviceStatus(
  catalogue: Catalogue,
  categoryId: string,
  cityId: string,
): ServiceStatus {
  return (
    catalogue.categoryCities.find((c) => c.category_id === categoryId && c.city_id === cityId)
      ?.status ?? 'hidden'
  )
}

export const isOpen = (status: ServiceStatus) => status === 'pilot' || status === 'active'
