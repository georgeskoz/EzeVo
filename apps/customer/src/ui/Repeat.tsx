import type { Booking } from '@marketplace/core'
import {
  Body,
  Button,
  Card,
  ErrorText,
  Heading,
  api,
  errorText,
  queryClient,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useStrings } from '../store'

export function Repeat({ booking }: { booking: Booking }) {
  const { t } = useStrings()
  const [asking, setAsking] = useState(false)
  const { plan } = booking
  const stop = useMutation({
    mutationFn: () => api.stopRepeating(plan?.id ?? ''),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['bookings'] }),
  })
  if (!plan) return null
  return (
    <Card>
      <Heading>{t.frequencies[booking.frequency]}</Heading>
      {plan.stopped_at ? (
        <Body>{t.repeatStopped}</Body>
      ) : (
        <>
          <Body muted>{t.repeatText}</Body>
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
            <Button kind="plain" label={t.stopRepeat} onPress={() => setAsking(true)} />
          )}
        </>
      )}
    </Card>
  )
}
