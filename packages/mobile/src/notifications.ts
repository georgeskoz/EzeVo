import Constants from 'expo-constants'
import * as Notifications from 'expo-notifications'
import { useEffect } from 'react'
import { Platform } from 'react-native'
import { api, isDemo } from './connect'
import { useLanguage } from './language'
import { shared } from './strings'

const projectId: string | undefined = Constants.expoConfig?.extra?.eas?.projectId
const available = !isDemo && !!projectId
let token: string | null = null

if (available) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  })
}

async function register(app: 'customer' | 'cleaner') {
  if (Platform.OS === 'android') {
    // Android asks for permission only once a channel exists.
    await Notifications.setNotificationChannelAsync('default', {
      name: shared[useLanguage.getState().lang].notificationsAbout,
      importance: Notifications.AndroidImportance.HIGH,
    })
  }
  const { granted } = await Notifications.requestPermissionsAsync()
  if (!granted) return
  token = (await Notifications.getExpoPushTokenAsync({ projectId })).data
  await api.savePushToken(token, app)
}

/** Asks for permission once `wanted`: when there is something to be notified about. */
export function usePhoneNotifications(app: 'customer' | 'cleaner', wanted: boolean) {
  useEffect(() => {
    // Without notifications the same news still arrives by email.
    if (available && wanted) register(app).catch(() => {})
  }, [app, wanted])
}

/** Opens the booking when its notification is tapped, also when that started the app. */
export function useTappedNotification(open: (bookingId: string) => void) {
  useEffect(() => {
    if (!available) return
    const follow = (response: Notifications.NotificationResponse | null) => {
      const id = response?.notification.request.content.data?.bookingId
      if (typeof id !== 'string') return
      Notifications.clearLastNotificationResponse()
      open(id)
    }
    follow(Notifications.getLastNotificationResponse())
    const subscription = Notifications.addNotificationResponseReceivedListener(follow)
    return () => subscription.remove()
  }, [open])
}

/** The next person to use this phone must not get this one's notifications. */
export async function signOut() {
  if (token) {
    await api.removePushToken(token)
    token = null
  }
  await api.signOut()
}
