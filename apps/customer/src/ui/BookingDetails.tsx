import {
  type Booking,
  type Quote,
  formatDate,
  formatHours,
  formatMoney,
  formatArrival,
} from '@marketplace/core'
import { Badge, Body, Card, Fact, Heading, PriceRow, Rule, capital, usePlaceName } from '@marketplace/mobile'
import { useStrings } from '../store'
import { PriceLines } from './PriceSoFar'

export type Details = Pick<
  Booking,
  | 'clean_type'
  | 'bedrooms'
  | 'bathrooms'
  | 'visit_date'
  | 'window_start'
  | 'express'
  | 'asap'
  | 'street'
  | 'unit'
  | 'city_id'
>

export function BookingDetails({ booking, minutes }: { booking: Details; minutes: number }) {
  const { lang, t } = useStrings()
  const placeName = usePlaceName()
  const address = [booking.unit?.trim(), booking.street.trim()].filter(Boolean).join(' - ')
  return (
    <Card>
      {booking.express && (
        <Badge tone="express" icon="bolt">
          {t.express}
        </Badge>
      )}
      <Heading>{t.summary(booking.clean_type, booking.bedrooms, booking.bathrooms)}</Heading>
      <Fact icon="calendar" label={capital(formatDate(booking.visit_date, lang))}>
        {capital(formatArrival(booking, lang))}
      </Fact>
      <Fact icon="pin" label={placeName(booking.city_id)}>
        {address}
      </Fact>
      <Fact icon="clock" label={t.timeNeeded}>
        {t.about(formatHours(minutes, lang))}
      </Fact>
    </Card>
  )
}

export function PriceCard(props: {
  quote: Quote
  booking: Pick<Booking, 'city_id' | 'frequency'>
}) {
  const { lang, t } = useStrings()
  const { quote, booking } = props
  const money = (cents: number) => formatMoney(cents, lang, true)
  return (
    <Card>
      <PriceLines quote={quote} cityId={booking.city_id} />
      <Rule />
      <PriceRow strong label={t.total} amount={money(quote.total)} />
      {quote.repeat_total !== null && (
        <Body muted>{t.fromVisit2(booking.frequency, money(quote.repeat_total))}</Body>
      )}
    </Card>
  )
}
