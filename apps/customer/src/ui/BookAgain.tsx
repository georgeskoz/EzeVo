import { type Booking, formatMoney, taxesOn } from '@marketplace/core'
import { Body, Button, Card, Heading, useCatalogue } from '@marketplace/mobile'
import { priceAgain, startAgain } from '../data'
import { useStrings } from '../store'

/** Starts a new booking from an earlier one. Nothing where bookings are closed. */
export function BookAgain({ booking, onStart }: { booking: Booking; onStart: () => void }) {
  const { lang, t } = useStrings()
  const catalogue = useCatalogue()
  const price = priceAgain(catalogue, booking)
  if (price === null) return null
  const taxed = taxesOn(catalogue, booking.city_id, price).taxes.length > 0
  return (
    <Card>
      <Heading>{t.bookAgainTitle}</Heading>
      <Body>{t.summary(booking.clean_type, booking.bedrooms, booking.bathrooms)}</Body>
      <Body muted>{t.bookAgainPrice(formatMoney(price, lang), taxed)}</Body>
      <Button
        icon="repeat"
        label={t.bookAgain}
        onPress={() => {
          startAgain(booking)
          onStart()
        }}
      />
    </Card>
  )
}
