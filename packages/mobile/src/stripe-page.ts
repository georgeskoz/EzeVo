import * as Linking from 'expo-linking'
import * as WebBrowser from 'expo-web-browser'
import { isDemo } from './connect'
import { isWeb, returnAddress } from './website'

/**
 * Opens a page at Stripe, and waits until the person comes back. A phone shows it over the app; a
 * browser opens a second tab, which closes itself on the way back, and `whenBack` runs when this one
 * is in front again.
 */
export async function openStripePage(
  getAddress: (back: string) => Promise<string>,
  whenBack: () => Promise<unknown>,
) {
  if (isDemo) {
    await getAddress('')
    await whenBack()
    return
  }
  if (!isWeb) {
    const back = Linking.createURL('/')
    await WebBrowser.openAuthSessionAsync(await getAddress(back), back)
    await whenBack()
    return
  }
  // Opened before anything else happens, or the browser blocks it as a pop-up.
  const tab = window.open('', '_blank')
  try {
    const address = await getAddress(returnAddress())
    if (tab) tab.location.href = address
    else window.location.href = address
  } catch (error) {
    tab?.close()
    throw error
  }
  await new Promise<void>((resolve) => {
    window.addEventListener('focus', () => resolve(), { once: true })
  })
  await whenBack()
}
