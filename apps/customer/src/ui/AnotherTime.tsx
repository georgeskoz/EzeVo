import { type Booking, WINDOWS, formatWindow } from '@marketplace/core'
import {
  Body,
  Button,
  Card,
  Choices,
  ErrorText,
  Heading,
  api,
  errorText,
  queryClient,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useStrings } from '../store'
import { Calendar } from './Calendar'

export function AnotherTime({ booking }: { booking: Booking }) {
  const { lang, t } = useStrings()
  const [date, setDate] = useState<string | null>(null)
  const [window, setWindow] = useState(booking.window_start)
  const [tried, setTried] = useState(false)
  const ask = useMutation({
    mutationFn: (day: string) => api.chooseAnotherTime(booking.id, day, window),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['bookings'] }),
  })
  return (
    <Card>
      <Heading>{t.tryAnotherTime}</Heading>
      <Body muted>{t.samePrice}</Body>
      <Calendar value={date} onChange={setDate} />
      <Choices
        label={t.arrivalWindow}
        columns={2}
        value={window}
        onChange={setWindow}
        options={WINDOWS.map((value) => ({ value, label: formatWindow(value, lang) }))}
      />
      <ErrorText>
        {(tried && !date && t.dateRequired) || (ask.error && errorText(ask.error, t))}
      </ErrorText>
      <Button
        label={t.askAgain}
        busy={ask.isPending}
        onPress={() => {
          setTried(true)
          if (date) ask.mutate(date)
        }}
      />
    </Card>
  )
}
