import { type Booking, WINDOWS, formatWindow } from '@marketplace/core'
import { Button, Calendar, Choices, ErrorText, errorText, queryClient } from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useStrings } from '../store'

/** A day and an arrival window for a visit that is already booked. */
export function PickTime(props: {
  booking: Booking
  action: string
  run: (date: string, window: number) => Promise<void>
  onDone?: () => void
}) {
  const { lang, t } = useStrings()
  const { booking } = props
  const [date, setDate] = useState<string | null>(null)
  const [window, setWindow] = useState(booking.window_start)
  const [tried, setTried] = useState(false)
  const send = useMutation({
    mutationFn: (day: string) => props.run(day, window),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['bookings'] })
      props.onDone?.()
    },
  })
  const same =
    booking.status !== 'no_match' &&
    date === booking.visit_date &&
    window === booking.window_start
  const problem = !date ? t.dateRequired : same && t.sameTime
  return (
    <>
      <Calendar label={t.date} value={date} onChange={setDate} />
      <Choices
        label={t.arrivalWindow}
        columns={2}
        value={window}
        onChange={setWindow}
        options={WINDOWS.map((value) => ({ value, label: formatWindow(value, lang) }))}
      />
      <ErrorText>{(tried && problem) || (send.error && errorText(send.error, t))}</ErrorText>
      <Button
        label={props.action}
        busy={send.isPending}
        onPress={() => {
          setTried(true)
          if (date && !same) send.mutate(date)
        }}
      />
    </>
  )
}
