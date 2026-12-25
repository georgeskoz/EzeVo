import brand from './brand.json'
import sites from './sites.json'

/** Working name, not cleared yet. Changing brand.json renames both apps. */
export const APP_NAME = brand.name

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
