import { formatDate, formatMoney, sumStatement, today } from '@marketplace/core'
import {
  Body,
  Card,
  Heading,
  Loading,
  PriceRow,
  Rule,
  Screen,
  provinceName,
} from '@marketplace/mobile'
import { useCleaner, useStatementLines, useStatementPayouts, useStrings } from '../data'
import type { ScreenProps } from '../navigation'

export function StatementScreen({ navigation, route }: ScreenProps<'Statement'>) {
  const { lang, t } = useStrings()
  const { month } = route.params
  const { data, isError, refetch } = useStatementLines()
  const payouts = (useStatementPayouts().data ?? []).filter((p) => p.day.startsWith(month))
  const cleaner = useCleaner()
  if (!data) return <Loading failed={isError} onRetry={refetch} />

  const money = (cents: number) =>
    cents < 0 ? `−${formatMoney(-cents, lang, true)}` : formatMoney(cents, lang, true)
  const year = month.slice(0, 4)
  const lines = data.filter((l) => l.day.startsWith(month))
  const sums = sumStatement(lines)
  const soFar = sumStatement(data.filter((l) => l.day.startsWith(year) && l.day.slice(0, 7) <= month))
  return (
    <Screen
      title={t.statementOf(formatDate(`${month}-01`, lang, { month: 'long', year: 'numeric' }))}
      onBack={navigation.goBack}
    >
      {[...lines, ...payouts].some((x) => x.test) && <Body strong>{t.testStatement}</Body>}
      <Card>
        {today().startsWith(month) && <Body muted>{t.soFar}</Body>}
        {cleaner?.legal_name && <PriceRow label={t.forWhom} amount={cleaner.legal_name} />}
        {cleaner?.hst_number && <PriceRow label={t.taxNumber} amount={cleaner.hst_number} />}
        <PriceRow label={t.cleanPrice} amount={money(sums.price)} />
        <PriceRow label={t.ourFee} amount={money(-sums.fee)} />
        <PriceRow label={t.yourPay} amount={money(sums.pay)} />
        <PriceRow label={t.tips} amount={money(sums.tips)} />
        <Rule />
        <PriceRow strong label={t.youEarned} amount={money(sums.total)} />
        {sums.tax !== 0 && (
          <Body muted small>
            {t.statementTax(money(sums.tax))}
          </Body>
        )}
      </Card>
      {!lines.length && !payouts.length && <Body muted>{t.noStatement}</Body>}
      {lines.map((l) => (
        <Card key={l.id}>
          <PriceRow
            label={`${formatDate(l.day, lang, { month: 'short', day: 'numeric' })}, ${t.lineKinds[l.kind]}`}
            amount={money(l.pay)}
          />
          <Body muted small>
            {`${l.reference}, ${provinceName(l.province, t)}${
              l.fee ? `. ${money(l.price)} − ${money(l.fee)}` : ''
            }`}
          </Body>
        </Card>
      ))}
      {payouts.length > 0 && (
        <Card>
          <Heading>{t.sentToYou}</Heading>
          {payouts.map((p) => (
            <PriceRow
              key={p.id}
              label={formatDate(p.day, lang, { month: 'long', day: 'numeric' })}
              amount={money(p.cents)}
            />
          ))}
          <Body muted small>
            {t.payoutsText}
          </Body>
        </Card>
      )}
      <Card>
        <Heading>{t.yearSoFar(year)}</Heading>
        <PriceRow label={t.cleanPrice} amount={money(soFar.price)} />
        <PriceRow label={t.ourFee} amount={money(-soFar.fee)} />
        <PriceRow label={t.tips} amount={money(soFar.tips)} />
        <Rule />
        <PriceRow strong label={t.youEarned} amount={money(soFar.total)} />
      </Card>
      <Body muted small>
        {t.ownTaxes}
      </Body>
    </Screen>
  )
}
