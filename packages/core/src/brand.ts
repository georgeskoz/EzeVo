import brand from './brand.json'
import links from './links.json'
import sites from './sites.json'

/** Working name, not cleared yet. Changing brand.json renames both apps. */
export const APP_NAME = brand.name

/**
 * The store's reviewers cannot receive our codes, so these two addresses sign in with a password.
 * Their accounts are made by the Deploy action, and only ever meet each other.
 */
export const isReviewer = (email: string) => Object.values(brand.reviewers).includes(email)

export interface CitySite {
  /** The part of the address before the domain, as in toronto.ezevo.ca. */
  name: string
  /** The first one is chosen when somebody arrives. */
  cities: string[]
}

/** One website per area, all served by the same build. */
export const CITY_SITES: CitySite[] = sites

export const citySiteUrl = (site: CitySite) => `https://${site.name}.${brand.domain}/`

export const citySiteAt = (hostname: string) =>
  CITY_SITES.find((site) => site.name === hostname.split('.')[0])

/** Pages both stores ask for. An empty one is not shown: the texts wait for the lawyer. */
export const LINKS: Record<'privacy' | 'terms' | 'cleanerTerms', { en: string; fr: string }> & {
  email: string
} = links

/** Raise it in links.json when the terms change, and everyone is asked again. */
export const TERMS_VERSION = links.termsVersion
