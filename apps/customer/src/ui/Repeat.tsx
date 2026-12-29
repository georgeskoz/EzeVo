import type { Booking } from '@marketplace/core'
import {
  Body,
  Button,
  Card,
  ErrorText,
  Heading,
  Tile,
  api,
  errorText,
  queryClient,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'
import { useRepeats } from '../data'
import { useStrings } from '../store'

export function Repeat({ booking }: { booking: Booking }) {
  const { t } = useStrings()
  const [asking, setAsking] = useState(false)
  const { plan } = booking
  const repeats = useRepeats()
  const stop = useMutation({
    mutationFn: () => api.stopRepeating(plan?.id ?? ''),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['bookings'] }),
  })
  if (!plan) return null
  return (
    <Card>
      <View className="flex-row items-center gap-3">
        <Tile name="repeat" />
        <View className="flex-1">
          <Heading>{t.frequencies[booking.frequency]}</Heading>
        </View>
      </View>
      {plan.stopped_at ? (
        <Body>{t.repeatStopped}</Body>
      ) : (
        <>
          <Body muted>{repeats?.automatic ? t.repeatTextAuto : t.repeatText}</Body>
          <ErrorText>{stop.error && errorText(stop.error, t)}</ErrorText>
          {asking ? (
            <>
              <Body>{t.stopRepeatText}</Body>
              <Button
                kind="danger"
                label={t.stopRepeatConfirm}
                busy={stop.isPending}
                onPress={() => stop.mutate()}
              />
              <Button kind="plain" label={t.back} onPress={() => setAsking(false)} />
            </>
          ) : (
            <Button small kind="plain" label={t.stopRepeat} onPress={() => setAsking(true)} />
          )}
        </>
      )}
    </Card>
  )
}
