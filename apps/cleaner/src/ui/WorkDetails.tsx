import {
  type Job,
  type Offer,
  formatDate,
  formatHours,
  formatMoney,
  formatPercent,
  formatWindow,
} from '@marketplace/core'
import { Body, Card, PriceRow } from '@marketplace/mobile'
import { Text, View } from 'react-native'
import { useArea, useStrings } from '../data'

/** What the job is and what it pays, before and after accepting. */
export function WorkDetails({ work }: { work: Offer | Job }) {
  const { lang, t } = useStrings()
  const money = (cents: number) => formatMoney(cents, lang, true)
  const area = useArea(work.area_id, lang)
  const facts = [
    [t.when, `${formatDate(work.visit_date, lang)}, ${formatWindow(work.window_start, lang)}`],
    [t.timeNeeded, t.about(formatHours(work.minutes, lang))],
    [t.area, area],
    [t.home, t.homeTypes[work.home_type]],
    [t.extrasLabel, work.extras.map((e) => t.extras[e]).join(', ') || t.none],
    [t.supplies, work.customer_has_supplies ? t.customerHas : t.youBring],
    [t.pets, work.has_pets ? t.yes : t.no],
    ...(work.frequency === 'once' ? [] : [[t.repeats, t.frequencies[work.frequency]]]),
  ]
  return (
    <>
      <Card>
        <Text className="font-title text-lg text-ink">
          {t.summary(work.clean_type, work.bedrooms, work.bathrooms)}
        </Text>
        {facts.map(([label, value]) => (
          <View key={label} className="flex-row gap-4">
            <Text className="w-28 font-body text-base text-muted">{label}</Text>
            <Text className="flex-1 font-body text-base text-ink">{value}</Text>
          </View>
        ))}
      </Card>
      <Card>
        <PriceRow label={t.jobSummary.customerPays} amount={money(work.subtotal_cents)} />
        <PriceRow
          label={t.jobSummary.serviceFee(formatPercent(work.commission_bps / 100, lang))}
          amount={`−${money(work.subtotal_cents - work.pay_cents)}`}
        />
        <View className="border-t border-line pt-3">
          <PriceRow strong label={t.jobSummary.receive} amount={money(work.pay_cents)} />
        </View>
        <Body muted>{t.jobSummary.receiveNote}</Body>
      </Card>
    </>
  )
}
