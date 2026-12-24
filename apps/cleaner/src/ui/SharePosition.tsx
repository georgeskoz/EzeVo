import { Body, Card, Check, ErrorText, api, isDemo } from '@marketplace/mobile'
import * as Location from 'expo-location'
import { useEffect, useState } from 'react'
import { useStrings } from '../data'

/** Off until the cleaner turns it on. Stops on arrival, and whenever this page closes. */
export function SharePosition({ bookingId }: { bookingId: string }) {
  const { t } = useStrings()
  const [on, setOn] = useState(false)
  const [refused, setRefused] = useState(false)

  useEffect(() => {
    if (!on) return
    let stopped = false
    let watch: Location.LocationSubscription | undefined
    const send = (latitude: number, longitude: number) => {
      // A lost update does not matter: the next one follows in seconds.
      if (!stopped) api.sharePosition(bookingId, latitude, longitude).catch(() => {})
    }
    const start = async () => {
      if (isDemo) return send(43.6426, -79.3871)
      const { granted } = await Location.requestForegroundPermissionsAsync()
      if (!granted) throw new Error('refused')
      const subscription = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, timeInterval: 4_000, distanceInterval: 20 },
        ({ coords }) => send(coords.latitude, coords.longitude),
      )
      if (stopped) subscription.remove()
      else watch = subscription
    }
    start().catch(() => {
      if (stopped) return
      setRefused(true)
      setOn(false)
    })
    return () => {
      stopped = true
      watch?.remove()
      api.stopSharingPosition(bookingId).catch(() => {})
    }
  }, [bookingId, on])

  return (
    <Card>
      <Check
        label={t.sharePosition}
        checked={on}
        onChange={(next) => {
          setRefused(false)
          setOn(next)
        }}
      />
      <Body muted>{t.sharePositionHelp}</Body>
      <ErrorText>{refused && t.positionRefused}</ErrorText>
    </Card>
  )
}
