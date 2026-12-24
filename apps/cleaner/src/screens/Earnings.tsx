import { type Job, formatDate, formatMoney } from '@marketplace/core'
import {
  Banner,
  Body,
  Card,
  Heading,
  Loading,
  PriceRow,
  RatingLine,
  ReviewText,
  Screen,
  api,
} from '@marketplace/mobile'
import { useQuery } from '@tanstack/react-query'
import { useJobsQuery, useStrings } from '../data'
import type { ScreenProps } from '../navigation'

/** What a job brings in: the pay for a finished one, the share of the fee for a late cancellation. */
const earned = (job: Job) =>
  job.status === 'finished'
    ? job.pay_cents
    : job.status === 'cancelled' && job.cancellation_fee_cents
      ? job.late_cancel_cleaner_share_cents
      : 0

export function EarningsScreen({ navigation }: ScreenProps<'Earnings'>) {
  const { lang, t } = useStrings()
  const jobs = useJobsQuery()
  const rating = useQuery({
    queryKey: ['my-rating'],
    queryFn: () => api.getMyRating(),
    refetchOnMount: 'always',
  })
  if (!jobs.data) return <Loading failed={jobs.isError} onRetry={jobs.refetch} />

  const money = (cents: number) => formatMoney(cents, lang, true)
  const paid = jobs.data.filter((j) => earned(j) > 0).reverse()
  const sum = (list: Job[]) => list.reduce((total, j) => total + earned(j), 0)
  const months = [...new Set(paid.map((j) => j.visit_date.slice(0, 7)))]
  return (
    <Screen title={t.earnings} onBack={navigation.goBack}>
      <Banner title={money(sum(paid))}>
        <Body>{t.earnedSoFar(paid.length)}</Body>
        <Body>{t.noPayYet}</Body>
      </Banner>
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
                label={`${formatDate(j.visit_date, lang, { month: 'short', day: 'numeric' })}, ${j.reference}`}
                amount={money(earned(j))}
              />
            ))}
            <PriceRow strong label={t.monthTotal} amount={money(sum(list))} />
          </Card>
        )
      })}
      {rating.data && (
        <Card>
          <Heading>{t.yourRating}</Heading>
          <RatingLine rating={rating.data} />
          {rating.data.comments.map((review, i) => (
            <ReviewText key={i} review={review} />
          ))}
        </Card>
      )}
    </Screen>
  )
}
