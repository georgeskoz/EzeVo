import { type NextRepeat as Next, formatDate, formatMoney, formatWindow } from '@marketplace/core'
import {
  Body,
  Button,
  Card,
  ErrorText,
  Heading,
  api,
  capital,
  errorText,
  queryClient,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useStrings } from '../store'

/** The next visit of a repeat clean. Nothing is booked until the customer says so here. */
export function NextRepeat({ next, onBooked }: { next: Next; onBooked: (id: string) => void }) {
  const { lang, t } = useStrings()
  const book = useMutation({
    mutationFn: () => api.requestNextVisit(next.plan_id, next.visit_date),
    onSuccess: async (id) => {
      await queryClient.invalidateQueries({ queryKey: ['bookings'] })
      onBooked(id)
    },
    onError: () => queryClient.invalidateQueries({ queryKey: ['bookings'] }),
  })
  return (
    <Card>
      <Heading>{t.repeatAskTitle}</Heading>
      <Body strong>
        {capital(t.arriving(formatDate(next.visit_date, lang), formatWindow(next.window_start, lang)))}
      </Body>
      <Body muted>{t.repeatAskPrice(formatMoney(next.total_cents, lang))}</Body>
      <ErrorText>{book.error && errorText(book.error, t)}</ErrorText>
      <Button
        icon="repeat"
        label={t.repeatAskButton}
        busy={book.isPending}
        onPress={() => book.mutate()}
      />
    </Card>
  )
}
