import { formatHours, formatMoney, type Quote } from '@marketplace/core'
import {
  Badge,
  Body,
  Figure,
  Heading,
  PriceRow,
  capital,
  useCatalogue,
  usePlaceName,
  useRoomy,
} from '@marketplace/mobile'
import { View } from 'react-native'
import { taxLabel, useQuote } from '../data'
import { useDraft, usePreferences, useStrings } from '../store'

/** Each part of the price, then the taxes. */
export function PriceLines({ quote, cityId }: { quote: Quote; cityId: string }) {
  const { lang, t } = useStrings()
  const catalogue = useCatalogue()
  const money = (cents: number) => formatMoney(cents, lang, true)
  return (
    <>
      {quote.lines.map((line) => (
        <PriceRow
          key={line.code}
          saving={line.cents < 0}
          label={t.lines[line.code] ?? ''}
          amount={money(line.cents)}
        />
      ))}
      {quote.taxes.map((line) => (
        <PriceRow
          key={line.code}
          label={taxLabel(catalogue, cityId, line.code, lang)}
          amount={money(line.cents)}
        />
      ))}
    </>
  )
}

/** The price while booking: one line on a phone, every part of it beside the page on a computer. */
export function PriceSoFar() {
  const { lang, t } = useStrings()
  const quote = useQuote()
  const cityId = usePreferences((s) => s.cityId)
  const { cleanType, bedrooms, bathrooms } = useDraft((s) => s.draft)
  const placeName = usePlaceName()
  const time = <Badge icon="clock">{t.about(formatHours(quote.minutes, lang))}</Badge>
  if (useRoomy()) {
    return (
      <View className="gap-3.5" aria-live="polite">
        <Heading>{capital(t.summary(cleanType, bedrooms, bathrooms))}</Heading>
        <Body muted>{placeName(cityId)}</Body>
        {time}
        <PriceLines quote={quote} cityId={cityId} />
        <View className="h-px bg-white/25" />
        <PriceRow strong label={t.total} amount={formatMoney(quote.total, lang, true)} />
      </View>
    )
  }
  return (
    <View className="flex-row items-center justify-between gap-3" aria-live="polite">
      <View className="shrink">
        <Body muted small>
          {quote.taxes.length ? t.beforeTax : t.total}
        </Body>
        <Figure>{formatMoney(quote.subtotal, lang)}</Figure>
      </View>
      <View>{time}</View>
    </View>
  )
}
