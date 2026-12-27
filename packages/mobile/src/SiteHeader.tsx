import type { IconName } from './Icon'
import type { Tone } from './ui'

export interface SiteLink {
  label: string
  /** Shown in place of the words on a phone. */
  icon?: IconName
  /** A page of this app. */
  screen?: string
  /** Another part of the website. */
  href?: string
  /** Left out on a phone, where there is no room for it. */
  wideOnly?: boolean
}

export interface SiteHeaderProps {
  current: string
  links: SiteLink[]
  /** The colour of the top of the page below, which runs on into the menu. */
  tone?: Tone
}

/** The menu at the top of the website. Phones have none: their screens have a title and a way back. */
export const SiteHeader = (_: SiteHeaderProps) => null
