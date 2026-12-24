import { type Booking, formatMoney } from '@marketplace/core'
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
import { useStrings } from '../store'

/** A higher price asked for at the door, which only the customer can approve. */
export function NewPrice({ booking }: { booking: Booking }) {
  const { lang, t } = useStrings()
  const request = booking.price_requests[0]
  const answer = useMutation({
    mutationFn: (approve: boolean) => api.answerPrice(request?.id ?? '', approve),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['bookings'] }),
  })
  if (request?.status === 'declined') return <Body>{t.priceDeclined}</Body>
  if (request?.status !== 'pending') return null
  return (
    <Card>
      <Heading>{t.newPrice}</Heading>
      <Body>{t.newPriceText(formatMoney(request.extra_cents, lang))}</Body>
      <Body>“{request.reason}”</Body>
      <ErrorText>{answer.error && errorText(answer.error, t)}</ErrorText>
      <Button
        label={t.approvePrice}
        busy={answer.isPending && answer.variables}
        disabled={answer.isPending}
        onPress={() => answer.mutate(true)}
      />
      <Button
        kind="plain"
        label={t.declinePrice}
        busy={answer.isPending && !answer.variables}
        disabled={answer.isPending}
        onPress={() => answer.mutate(false)}
      />
    </Card>
  )
}
