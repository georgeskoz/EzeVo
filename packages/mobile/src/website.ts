import { citySiteAt } from '@marketplace/core'
import { Platform } from 'react-native'
import { isDemo } from './connect'

export const isWeb = Platform.OS === 'web'

/** The live website says it is a test, until the launch. The apps and the preview do not. */
export const isBeta = isWeb && !isDemo

/** The city site people are on, as at toronto.ezevo.ca. Nothing in the apps or at the main address. */
export const citySite = isWeb ? citySiteAt(window.location.hostname) : undefined

/** Where this app sits on the website: empty at the top of it, or for example "/pro". */
export const basePath = process.env.EXPO_BASE_URL ?? ''

const RETURNED = 'returned'

/** Where a page opened in another tab sends people back to. That tab then closes itself. */
export const returnAddress = () => `${window.location.origin}${basePath}/?${RETURNED}=1`

export const isReturnTab = () =>
  isWeb && !isDemo && new URLSearchParams(window.location.search).has(RETURNED)

/** The other half of the website: customers at the top of it, cleaners at /pro. */
export const CUSTOMER_SITE = isDemo ? '../customer/index.html' : '/'
export const CLEANER_SITE = isDemo ? '../cleaner/index.html' : '/pro'
