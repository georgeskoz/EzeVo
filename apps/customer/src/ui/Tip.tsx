import { type Booking, formatMoney } from '@marketplace/core'
import {
  Body,
  Button,
  Card,
  Choices,
  ErrorText,
  Heading,
  K,
  Note,
  Tile,
  api,
  errorText,
  queryClient,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'
import { useCleaner } from '../data'
import { useStrings } from '../store'

const DAY = 24 * 3_600_000
const AMOUNTS = [1000, 2000, 3000, 5000]

export function Tip({ booking }: { booking: Booking }) {
  const { lang, t } = useStrings()
  const [cents, setCents] = useState(2000)
  const cleaner = useCleaner(booking)
  const send = useMutation({
    mutationFn: () => api.addTip(booking.id, cents),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['bookings'] }),
  })
  const tips = booking.payments.filter((p) => p.kind === 'tip')
  const given = tips.find((p) => p.status !== 'failed')
  const money = (amount: number) => formatMoney(amount, lang)
  if (given) {
    return (
      <Note icon="heart" tone="sunSoft">
        <Body strong>{t.tipSent(money(given.amount_cents))}</Body>
      </Note>
    )
  }
  if (!cleaner || Date.now() - Date.parse(booking.finished_at ?? '') > 14 * DAY) return null
  return (
    <Card tone="sunSoft">
      <View className="flex-row items-center gap-3">
        <Tile name="heart" bg={K.sun} color={K.ink} />
        <View className="flex-1">
          <Heading>{t.tipTitle(cleaner.name)}</Heading>
          <Body>{t.tipHelp}</Body>
        </View>
      </View>
      <Choices
        label={t.tipTitle(cleaner.name)}
        hideLabel
        columns={4}
        value={cents}
        onChange={setCents}
        options={AMOUNTS.map((value) => ({ value, label: money(value) }))}
      />
      <ErrorText>
        {send.error ? errorText(send.error, t) : tips.length > 0 && t.tipFailed}
      </ErrorText>
      <Button
        kind="dark"
        label={t.tipSend(money(cents))}
        busy={send.isPending}
        onPress={() => send.mutate()}
      />
    </Card>
  )
}
