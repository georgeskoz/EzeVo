export interface SiteLink {
  label: string
  /** A page of this app. */
  screen?: string
  /** Another part of the website. */
  href?: string
  /** Left out on a phone, where there is no room for it. */
  wideOnly?: boolean
}

/** The menu at the top of the website. Phones have none: their screens have a title and a way back. */
export const SiteHeader = (_: { pro?: boolean; current: string; links: SiteLink[] }) => null
