import {
  type Quote,
  formatDate,
  formatHours,
  formatMoney,
  formatPercent,
  formatWindow,
  type Booking,
} from '@marketplace/core'
import { View } from 'react-native'
import { nameOf, useCatalogue } from '../data'
import { useStrings } from '../store'
import { Body, Card, Heading, PriceRow } from '.'

export type Details = Pick<
  Booking,
  | 'clean_type'
  | 'bedrooms'
  | 'bathrooms'
  | 'visit_date'
  | 'window_start'
  | 'street'
  | 'unit'
  | 'city_id'
  | 'frequency'
>

export function BookingDetails({ booking, quote }: { booking: Details; quote: Quote }) {
  const { lang, t } = useStrings()
  const catalogue = useCatalogue()
  const city = catalogue.cities.find((c) => c.id === booking.city_id)
  const money = (cents: number) => formatMoney(cents, lang, true)
  const address = [booking.unit?.trim(), booking.street.trim()].filter(Boolean).join(' - ')

  return (
    <>
      <Card>
        <Heading>{t.summary(booking.clean_type, booking.bedrooms, booking.bathrooms)}</Heading>
        <View>
          <Body muted>
            {t.arriving(
              formatDate(booking.visit_date, lang),
              formatWindow(booking.window_start, lang),
            )}
          </Body>
          <Body muted>
            {address}
            {city && `, ${nameOf(city, lang)}`}
          </Body>
          <Body muted>{t.about(formatHours(quote.minutes, lang))}</Body>
        </View>
      </Card>
      <Card>
        {quote.lines.map((line) => (
          <PriceRow key={line.code} label={t.lines[line.code] ?? ''} amount={money(line.cents)} />
        ))}
        {quote.taxes.map((line) => {
          const tax = catalogue.taxes.find(
            (x) => x.code === line.code && x.province === city?.province,
          )
          return (
            <PriceRow
              key={line.code}
              label={tax ? `${nameOf(tax, lang)} (${formatPercent(tax.rate / 1000, lang)})` : ''}
              amount={money(line.cents)}
            />
          )
        })}
        <View className="border-t border-line pt-3">
          <PriceRow strong label={t.total} amount={money(quote.total)} />
        </View>
        {quote.repeat_total !== null && (
          <Body muted>{t.fromVisit2(booking.frequency, money(quote.repeat_total))}</Body>
        )}
      </Card>
    </>
  )
}
