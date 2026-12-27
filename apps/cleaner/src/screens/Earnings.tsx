import { type Job, formatDate, formatMoney } from '@marketplace/core'
import {
  Banner,
  Body,
  Card,
  Heading,
  Loading,
  PriceRow,
  Screen,
  useCatalogue,
} from '@marketplace/mobile'
import { useJobPayments, useJobsQuery, useStrings } from '../data'
import { Payouts } from '../ui/Payouts'
import { Tabs } from '../ui/Tabs'
import { Weeks } from '../ui/Weeks'

/** What a job brings in: the pay for a finished one, the share of the fee for a late cancellation. */
const earned = (job: Job) =>
  job.status === 'finished'
    ? job.pay_cents
    : job.status === 'cancelled' && job.cancellation_fee_cents
      ? job.late_cancel_cleaner_share_cents
      : 0

export function EarningsScreen() {
  const { lang, t } = useStrings()
  const jobs = useJobsQuery()
  const payments = useJobPayments()
  const { paymentMode } = useCatalogue()
  if (!jobs.data) return <Loading failed={jobs.isError} onRetry={jobs.refetch} />

  const money = (cents: number) => formatMoney(cents, lang, true)
  const tip = (job: Job) => payments?.[job.id]?.tip_cents ?? 0
  const paid = jobs.data.filter((j) => earned(j) > 0).reverse()
  const sum = (list: Job[]) => list.reduce((total, j) => total + earned(j) + tip(j), 0)
  const months = [...new Set(paid.map((j) => j.visit_date.slice(0, 7)))]
  return (
    <Screen title={t.tabs.Earnings} tabs={<Tabs />}>
      <Banner title={money(sum(paid))}>
        <Body>{t.earnedSoFar(paid.length)}</Body>
        {paymentMode === 'off' && <Body>{t.noPayYet}</Body>}
      </Banner>
      <Weeks income={paid.map((j) => ({ date: j.visit_date, cents: earned(j) + tip(j) }))} />
      <Payouts />
      {months.map((month) => {
        const list = paid.filter((j) => j.visit_date.startsWith(month))
        return (
          <Card key={month}>
            <Heading>
              {formatDate(`${month}-01`, lang, { month: 'long', year: 'numeric' })}
            </Heading>
            {list.map((j) => (
              <PriceRow
                key={j.id}
                label={`${formatDate(j.visit_date, lang, { month: 'short', day: 'numeric' })}, ${j.reference}${
                  tip(j) ? `, ${t.tip} ${money(tip(j))}` : ''
                }`}
                amount={money(earned(j) + tip(j))}
              />
            ))}
            <PriceRow strong label={t.monthTotal} amount={money(sum(list))} />
          </Card>
        )
      })}
    </Screen>
  )
}
