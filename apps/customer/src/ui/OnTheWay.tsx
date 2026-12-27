import type { Booking } from '@marketplace/core'
import { Body, Button, Card, Heading, api } from '@marketplace/mobile'
import { useQuery } from '@tanstack/react-query'
import { Linking } from 'react-native'
import { useStrings } from '../store'
import { CleanerMap } from './CleanerMap'

/** Where the cleaner is. Shows only while they are on the way and choose to share it. */
export function OnTheWay({ booking, name }: { booking: Booking; name: string }) {
  const { t } = useStrings()
  const { data: position } = useQuery({
    queryKey: ['position', booking.id],
    queryFn: () => api.getPosition(booking.id),
    staleTime: 0,
    refetchInterval: 4_000,
  })
  if (!position) return null
  const minutes = Math.floor((Date.now() - Date.parse(position.updated_at)) / 60_000)
  const map = `https://www.google.com/maps/search/?api=1&query=${position.latitude},${position.longitude}`
  return (
    <Card>
      <Heading>{t.whereIs(name)}</Heading>
      <CleanerMap position={position} name={name} />
      <Body muted>{minutes < 1 ? t.updatedNow : t.updatedAgo(minutes)}</Body>
      <Button small kind="plain" icon="directions" label={t.openMap} onPress={() => Linking.openURL(map)} />
    </Card>
  )
}
