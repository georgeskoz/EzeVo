import * as Linking from 'expo-linking'
import * as WebBrowser from 'expo-web-browser'
import { Platform } from 'react-native'
import { isDemo } from './connect'

/**
 * Opens a page at Stripe, and waits until the person comes back. A phone shows it over the app; a
 * browser opens a second tab, and `whenBack` runs when this one is in front again.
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
  const back = Linking.createURL('/')
  if (Platform.OS !== 'web') {
    await WebBrowser.openAuthSessionAsync(await getAddress(back), back)
    await whenBack()
    return
  }
  // Opened before anything else happens, or the browser blocks it as a pop-up.
  const tab = window.open('', '_blank')
  try {
    const address = await getAddress(back)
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
