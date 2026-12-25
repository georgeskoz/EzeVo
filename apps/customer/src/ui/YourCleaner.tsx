import type { Booking } from '@marketplace/core'
import {
  Body,
  Button,
  Card,
  ChatButton,
  ComplimentCounts,
  Heading,
  RatingLine,
  StoredPhoto,
  api,
} from '@marketplace/mobile'
import { useQuery } from '@tanstack/react-query'
import { Linking, View } from 'react-native'
import { useStrings } from '../store'
import { OnTheWay } from './OnTheWay'

/** Who is coming, and exactly which checks a person on our team has approved. */
export function YourCleaner({ booking, onChat }: { booking: Booking; onChat: () => void }) {
  const { t } = useStrings()
  const { data: cleaner } = useQuery({
    queryKey: ['my-cleaner', booking.id, booking.cleaner_id, booking.status],
    queryFn: () => api.getMyCleaner(booking.id),
  })
  if (!cleaner) return null
  return (
    <>
      {booking.status === 'on_the_way' && <OnTheWay booking={booking} name={cleaner.name} />}
      <Card>
        <View className="flex-row items-center gap-4">
          {cleaner.photo_path && (
            <StoredPhoto
              bucket="cleaner-documents"
              path={cleaner.photo_path}
              label={cleaner.name}
              className="h-16 w-16 rounded-full"
            />
          )}
          <View className="flex-1">
            <Body muted>{t.yourCleaner}</Body>
            <Heading>{cleaner.name}</Heading>
            <RatingLine rating={cleaner.rating} />
            <Body muted>{t.speaks(cleaner.languages.map((l) => t.languages[l]).join(', '))}</Body>
          </View>
        </View>
        <ComplimentCounts counts={cleaner.compliments} />
        <View>
          <Body>{t.checked}</Body>
          {cleaner.checks.map((kind) => (
            <Body key={kind} muted>
              ✓ {t.checks[kind]}
            </Body>
          ))}
        </View>
        <ChatButton bookingId={booking.id} onPress={onChat} />
        {cleaner.phone && (
          <Button
            kind="plain"
            label={t.call(cleaner.name)}
            onPress={() => Linking.openURL(`tel:${cleaner.phone}`)}
          />
        )}
      </Card>
    </>
  )
}
