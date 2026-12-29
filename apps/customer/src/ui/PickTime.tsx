import { type Booking, formatMoney, formatWindow } from '@marketplace/core'
import {
  Body,
  Button,
  Calendar,
  Choices,
  ErrorText,
  api,
  errorText,
  queryClient,
} from '@marketplace/mobile'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { WINDOWS, useStrings } from '../store'
import { AfterHoursNote } from './Express'

/** A day and an arrival window for a visit that is already booked: the fields, and the button. */
export function usePickTime(props: {
  booking: Booking
  action: string
  run: (date: string, window: number, total: number) => Promise<void>
  onDone?: () => void
}) {
  const { lang, t } = useStrings()
  const { booking } = props
  const [date, setDate] = useState<string | null>(null)
  const [chosen, setWindow] = useState<number | null>(null)
  const [tried, setTried] = useState(false)
  const window = chosen ?? (booking.asap ? 9 : booking.window_start)
  const price = useQuery({
    queryKey: ['price-at', booking.id, window, date],
    queryFn: () => api.previewTime(booking.id, window, date),
    gcTime: 0,
  })
  const total = price.data
  const send = useMutation({
    mutationFn: ({ day, cents }: { day: string; cents: number }) => props.run(day, window, cents),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['bookings'] })
      props.onDone?.()
    },
    onError: () => price.refetch(),
  })
  const same =
    booking.status !== 'no_match' && date === booking.visit_date && window === booking.window_start
  const problem = !date ? t.dateRequired : same && t.sameTime
  const error = send.error ?? price.error
  const money = (cents: number) => formatMoney(cents, lang, true)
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
        <AfterHoursNote start={window} minutes={booking.quote.minutes} />
      </>
    ),
    button: (
      <>
        {total !== undefined && (
          <Body strong>
            {total === booking.quote.total
              ? t.samePrice(money(total))
              : t.otherPrice(money(total), money(booking.quote.total))}
          </Body>
        )}
        <ErrorText>{(tried && problem) || (error && errorText(error, t))}</ErrorText>
        <Button
          label={props.action}
          busy={send.isPending || price.isPending}
          onPress={() => {
            setTried(true)
            if (date && !same && total !== undefined) send.mutate({ day: date, cents: total })
          }}
        />
      </>
    ),
  }
}
