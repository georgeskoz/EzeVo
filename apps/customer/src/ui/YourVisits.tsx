import { type Booking, daysUntil, formatDate, formatMoney, formatWindow } from '@marketplace/core'
import { Body, Button, Card, Heading, useCatalogue } from '@marketplace/mobile'
import { Text } from 'react-native'
import { priceAgain, startAgain } from '../data'
import { useStrings } from '../store'

/** What matters now to someone who has booked: the visit to come. */
export function NextVisit({ booking, onOpen }: { booking: Booking; onOpen: () => void }) {
  const { lang, t } = useStrings()
  return (
    <Card>
      <Text className="font-semibold text-[15px] text-brand">{t.nextVisit}</Text>
      <Text role="heading" aria-level={2} className="font-display text-[26px] leading-[30px] text-ink">
        {t.inDays(Math.max(0, daysUntil(booking.visit_date)))}
      </Text>
      <Body>
        {t.arriving(formatDate(booking.visit_date, lang), formatWindow(booking.window_start, lang))}
      </Body>
      <Body muted>{t.statuses[booking.status]}</Body>
      <Button label={t.seeVisit} onPress={onOpen} />
    </Card>
  )
}

/** Starts a new booking from an earlier one. Nothing where bookings are closed. */
export function BookAgain({ booking, onStart }: { booking: Booking; onStart: () => void }) {
  const { lang, t } = useStrings()
  const price = priceAgain(useCatalogue(), booking)
  if (price === null) return null
  return (
    <Card>
      <Heading>{t.bookAgainTitle}</Heading>
      <Body>{t.summary(booking.clean_type, booking.bedrooms, booking.bathrooms)}</Body>
      <Body muted>{t.bookAgainPrice(formatMoney(price, lang))}</Body>
      <Button
        label={t.bookAgain}
        onPress={() => {
          startAgain(booking)
          onStart()
        }}
      />
    </Card>
  )
}
