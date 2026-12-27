import { type Booking, daysUntil, formatDate, formatWindow } from '@marketplace/core'
import { Avatar, Body, Button, Title, capital } from '@marketplace/mobile'
import { Text, View } from 'react-native'
import { useCleaner } from '../data'
import { useStrings } from '../store'

/** What matters now to someone who has booked: the visit to come. For the blue top of a page. */
export function NextVisit({ booking, onOpen }: { booking: Booking; onOpen: () => void }) {
  const { lang, t } = useStrings()
  const cleaner = useCleaner(booking)
  return (
    <>
      <View className="gap-1.5">
        <Text className="font-bold text-base text-sun">{t.nextVisit}</Text>
        <Title>{t.inDays(Math.max(0, daysUntil(booking.visit_date)))}</Title>
        <Body>
          {capital(
            t.arriving(formatDate(booking.visit_date, lang), formatWindow(booking.window_start, lang)),
          )}
        </Body>
      </View>
      <View className="flex-row items-center gap-3">
        {cleaner && <Avatar name={cleaner.name} size={46} />}
        <View className="flex-1">
          <Body strong>{cleaner ? t.isComing(cleaner.name) : t.statuses[booking.status]}</Body>
          <Body small>{t.summary(booking.clean_type, booking.bedrooms, booking.bathrooms)}</Body>
        </View>
      </View>
      <Button kind="white" label={t.seeVisit} onPress={onOpen} />
    </>
  )
}
