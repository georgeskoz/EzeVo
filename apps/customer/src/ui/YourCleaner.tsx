import type { Booking } from '@marketplace/core'
import {
  Avatar,
  Body,
  Button,
  Card,
  ChatButton,
  ComplimentCounts,
  Heading,
  Icon,
  K,
  Pair,
  RatingLine,
  Rule,
  StoredPhoto,
} from '@marketplace/mobile'
import { Linking, View } from 'react-native'
import { useCleaner } from '../data'
import { useStrings } from '../store'
import { OnTheWay } from './OnTheWay'

/** Who is coming, and exactly which checks a person on our team has approved. */
export function YourCleaner({ booking, onChat }: { booking: Booking; onChat: () => void }) {
  const { t } = useStrings()
  const cleaner = useCleaner(booking)
  if (!cleaner) return null
  const chat = <ChatButton bookingId={booking.id} onPress={onChat} />
  return (
    <>
      {booking.status === 'on_the_way' && <OnTheWay booking={booking} name={cleaner.name} />}
      <Card>
        <View className="flex-row items-center gap-4">
          {cleaner.photo_path ? (
            <StoredPhoto
              bucket="cleaner-documents"
              path={cleaner.photo_path}
              label={cleaner.name}
              className="h-16 w-16 rounded-full"
            />
          ) : (
            <Avatar name={cleaner.name} size={64} />
          )}
          <View className="flex-1">
            <Body muted small>
              {t.yourCleaner}
            </Body>
            <Heading large>{cleaner.name}</Heading>
            <RatingLine rating={cleaner.rating} />
          </View>
        </View>
        <Body muted>{t.speaks(cleaner.languages.map((l) => t.languages[l]).join(', '))}</Body>
        <ComplimentCounts counts={cleaner.compliments} />
        {cleaner.phone ? (
          <Pair>
            {chat}
            <Button
              small
              kind="plain"
              icon="phone"
              label={t.call(cleaner.name)}
              onPress={() => Linking.openURL(`tel:${cleaner.phone}`)}
            />
          </Pair>
        ) : (
          chat
        )}
        <Rule />
        <View className="gap-2">
          <Body strong>{t.checked}</Body>
          {cleaner.checks.map((kind) => (
            <View key={kind} className="flex-row items-center gap-2.5">
              <Icon name="shield" size={20} color={K.leaf} />
              <Body>{t.checks[kind]}</Body>
            </View>
          ))}
        </View>
      </Card>
    </>
  )
}
