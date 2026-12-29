import { formatDate, formatMoney } from '@marketplace/core'
import {
  Body,
  Card,
  Columns,
  Figure,
  Heading,
  Loading,
  PriceRow,
  Rule,
  Screen,
  capital,
  useCatalogue,
} from '@marketplace/mobile'
import { type Income, useIncome, useStrings } from '../data'
import { Payouts } from '../ui/Payouts'
import { Statements } from '../ui/Statements'
import { Tabs } from '../ui/Tabs'
import { WeekGoal, Weeks } from '../ui/Weeks'

export function EarningsScreen() {
  const { lang, t } = useStrings()
  const { jobs, list } = useIncome()
  const { paymentMode } = useCatalogue()
  if (!jobs.data) return <Loading failed={jobs.isError} onRetry={jobs.refetch} />

  const money = (cents: number) => formatMoney(cents, lang, true)
  const sum = (some: Income) => some.reduce((total, x) => total + x.cents, 0)
  const months = [...new Set(list.map((x) => x.date.slice(0, 7)))]
  return (
    <Screen wide title={t.tabs.Earnings} tabs={<Tabs />}>
      <Columns
        main={
          <>
            <WeekGoal income={list} />
            <Weeks income={list} />
          </>
        }
        side={
          <>
            <Payouts />
            <Statements />
            <Card>
              <Figure size={38}>{money(sum(list))}</Figure>
              <Body muted>{t.earnedSoFar(list.length)}</Body>
              {paymentMode === 'off' && <Body muted>{t.noPayYet}</Body>}
            </Card>
            {months.map((month) => {
              const those = list.filter((x) => x.date.startsWith(month))
              return (
                <Card key={month}>
                  <Heading>
                    {capital(formatDate(`${month}-01`, lang, { month: 'long', year: 'numeric' }))}
                  </Heading>
                  {those.map((x) => (
                    <PriceRow
                      key={x.id}
                      label={`${formatDate(x.date, lang, { month: 'short', day: 'numeric' })}${
                        x.tip ? `, ${t.tip} ${money(x.tip)}` : ''
                      }`}
                      amount={money(x.cents)}
                    />
                  ))}
                  <Rule />
                  <PriceRow strong label={t.monthTotal} amount={money(sum(those))} />
                </Card>
              )
            })}
          </>
        }
      />
    </Screen>
  )
}
