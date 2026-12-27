import { type Booking, formatMoney } from '@marketplace/core'
import { Body, Card, Heading, Tile, useUser } from '@marketplace/mobile'
import { View } from 'react-native'
import { useStrings } from '../store'
import { PaymentCard } from './PaymentCard'

export function PaymentState({ booking }: { booking: Booking }) {
  const { lang, t } = useStrings()
  const user = useUser()
  if (!booking.payment_required) return null
  const payments = booking.payments
    .filter((p) => p.kind !== 'tip')
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
  const money = (cents: number) => formatMoney(cents, lang, true)
  const paid = payments.find((p) => p.status === 'captured')
  const latest = payments[0]
  const live = ['accepted', 'on_the_way', 'arrived'].includes(booking.status)
  const owes = live || !!booking.cancellation_fee_cents

  if (latest?.status === 'failed' && owes && !paid && user) {
    return <PaymentCard user={user} title={t.cardRefused} help={t.cardRefusedText} />
  }
  let text: string | null = null
  if (paid) text = t.paymentPaid(money(paid.captured_cents))
  else if (latest?.status === 'held' && live) text = t.paymentHeld(money(latest.amount_cents))
  else if (live && !latest && !booking.express) text = t.paymentLater(booking.free_cancel_hours)
  else if (live || booking.status === 'finished' || owes) text = t.paymentSoon
  if (!text) return null
  return (
    <Card>
      <View className="flex-row items-center gap-3">
        <Tile name="card" />
        <View className="flex-1">
          <Heading>{t.payment}</Heading>
          <Body>{text}</Body>
        </View>
      </View>
      {!!paid?.refunded_cents && <Body>{t.paymentRefunded(money(paid.refunded_cents))}</Body>}
      <Body muted small>
        {t.testPayments}
      </Body>
    </Card>
  )
}
