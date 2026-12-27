import { type Booking, WINDOWS, formatWindow } from '@marketplace/core'
import { Button, Calendar, Choices, ErrorText, errorText, queryClient } from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useStrings } from '../store'

/** A day and an arrival window for a visit that is already booked: the fields, and the button. */
export function usePickTime(props: {
  booking: Booking | undefined
  action: string
  run: (date: string, window: number) => Promise<void>
  onDone?: () => void
}) {
  const { lang, t } = useStrings()
  const { booking } = props
  const [date, setDate] = useState<string | null>(null)
  const [chosen, setWindow] = useState<number | null>(null)
  const [tried, setTried] = useState(false)
  const window = chosen ?? booking?.window_start ?? 9
  const send = useMutation({
    mutationFn: (day: string) => props.run(day, window),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['bookings'] })
      props.onDone?.()
    },
  })
  const same =
    booking?.status !== 'no_match' &&
    date === booking?.visit_date &&
    window === booking?.window_start
  const problem = !date ? t.dateRequired : same && t.sameTime
  return {
    fields: (
      <>
        <Calendar label={t.date} value={date} onChange={setDate} />
        <Choices
          label={t.arrivalWindow}
          columns={2}
          value={window}
          onChange={setWindow}
          options={WINDOWS.map((value) => ({ value, label: formatWindow(value, lang) }))}
        />
      </>
    ),
    button: (
      <>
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
    ),
  }
}
