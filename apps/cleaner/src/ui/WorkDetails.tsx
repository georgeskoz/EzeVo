import {
  type Job,
  type Offer,
  formatDate,
  formatHours,
  formatMoney,
  formatPercent,
  formatArrival,
} from '@marketplace/core'
import { Badge, Body, Card, Fact, Heading, PriceRow, Rule, capital } from '@marketplace/mobile'
import { useArea, useStrings } from '../data'

/** What the job is, before and after accepting. */
export function WorkDetails({ work }: { work: Offer | Job }) {
  const { lang, t } = useStrings()
  const area = useArea(work.area_id, lang)
  const extras = work.extras.map((e) => t.extras[e]).join(', ')
  return (
    <Card>
      {'id' in work && work.express && (
        <Badge tone="express" icon="bolt">
          Express
        </Badge>
      )}
      <Heading>{t.summary(work.clean_type, work.bedrooms, work.bathrooms)}</Heading>
      <Fact icon="calendar" label={capital(formatDate(work.visit_date, lang))}>
        {capital(formatArrival(work, lang))}
      </Fact>
      <Fact icon="clock" label={t.timeNeeded}>
        {t.about(formatHours(work.minutes, lang))}
      </Fact>
      <Fact icon="pin" label={t.area}>
        {area}
      </Fact>
      <Fact icon="home" label={t.home}>
        {t.homeTypes[work.home_type]}
      </Fact>
      {extras !== '' && (
        <Fact icon="sparkle" label={t.extrasLabel}>
          {extras}
        </Fact>
      )}
      <Fact icon="spray" label={t.supplies}>
        {work.customer_has_supplies ? t.customerHas : t.youBring}
      </Fact>
      <Fact icon="paw" label={t.pets}>
        {work.has_pets ? t.yes : t.no}
      </Fact>
      {work.frequency !== 'once' && (
        <Fact icon="repeat" label={t.repeats}>
          {t.frequencies[work.frequency]}
        </Fact>
      )}
    </Card>
  )
}

/** How the pay follows from the price. */
export function PayDetails({ work }: { work: Offer | Job }) {
  const { lang, t } = useStrings()
  const money = (cents: number) => formatMoney(cents, lang, true)
  return (
    <Card>
      <PriceRow label={t.jobSummary.customerPays} amount={money(work.subtotal_cents)} />
      <PriceRow
        label={t.jobSummary.serviceFee(formatPercent(work.commission_bps / 100, lang))}
        amount={`−${money(work.subtotal_cents - work.pay_cents)}`}
      />
      <Rule />
      <PriceRow strong label={t.jobSummary.receive} amount={money(work.pay_cents)} />
      {work.express && <Body small>{t.extraIncluded}</Body>}
      <Body muted small>
        {t.jobSummary.receiveNote}
      </Body>
    </Card>
  )
}
