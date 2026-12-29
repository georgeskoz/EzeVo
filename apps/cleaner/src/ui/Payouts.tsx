import { formatDate, formatMoney } from '@marketplace/core'
import {
  Body,
  Button,
  Card,
  ErrorText,
  Heading,
  K,
  PriceRow,
  Rule,
  Tile,
  api,
  errorText,
  openStripePage,
  queryClient,
  useCatalogue,
} from '@marketplace/mobile'
import { useMutation, useQuery } from '@tanstack/react-query'
import { View } from 'react-native'
import { useStrings } from '../data'

/** Bank details at Stripe. Until they are in, a cleaner gets no offers that need paying. */
export function Payouts({ onlyWhenMissing }: { onlyWhenMissing?: boolean }) {
  const { lang, t } = useStrings()
  const { paymentMode } = useCatalogue()
  const status = useQuery({
    queryKey: ['payout-status'],
    queryFn: () => api.getPayoutStatus(),
    enabled: paymentMode !== 'off',
    refetchOnMount: 'always',
  }).data
  const open = useMutation({
    mutationFn: () =>
      openStripePage(
        (back) => api.payoutPage(back),
        async () => {
          await api.checkPayouts()
          await queryClient.invalidateQueries({ queryKey: ['payout-status'] })
        },
      ),
  })
  const paid = useQuery({
    queryKey: ['my-payouts'],
    queryFn: () => api.getMyPayouts(),
    enabled: status === 'ready' && !onlyWhenMissing,
    refetchOnMount: 'always',
  }).data
  const money = (cents: number) => formatMoney(cents, lang, true)
  const day = (date: string) => formatDate(date, lang, { month: 'long', day: 'numeric' })
  if (!status || (onlyWhenMissing && status === 'ready')) return null
  return (
    <Card>
      <View className="flex-row items-center gap-3">
        <Tile name="bank" {...(status !== 'ready' && { bg: K.sun, color: K.ink })} />
        <View className="flex-1">
          <Heading>{t.getPaid}</Heading>
        </View>
      </View>
      <Body>{{ none: t.getPaidNone, started: t.getPaidStarted, ready: t.getPaidReady, held: t.getPaidHeld }[status]}</Body>
      {paid && (
        <>
          <PriceRow strong label={t.nextPayout(day(paid.next_day))} amount={money(paid.next_cents)} />
          {paid.waiting_cents > 0 && <Body>{t.payoutWaiting(money(paid.waiting_cents))}</Body>}
          {paid.payouts.length > 0 && <Rule />}
          {paid.payouts.slice(0, 8).map((p) => (
            <PriceRow
              key={p.id}
              label={`${t.weekBefore(day(p.week))}${p.sent_at ? '' : `, ${t.payoutOnItsWay}`}`}
              amount={money(p.amount_cents)}
            />
          ))}
        </>
      )}
      <ErrorText>{open.error && errorText(open.error, t)}</ErrorText>
      <Button
        small
        kind={status === 'ready' || status === 'held' ? 'plain' : 'primary'}
        label={{ none: t.addBank, started: t.finishBank, ready: t.openPayouts, held: t.openPayouts }[status]}
        onPress={() => open.mutate()}
      />
      <Body muted small>
        {t.testPayments}
      </Body>
    </Card>
  )
}
