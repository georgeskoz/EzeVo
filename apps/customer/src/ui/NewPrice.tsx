import { type Booking, formatMoney } from '@marketplace/core'
import {
  Body,
  Button,
  Card,
  ErrorText,
  Figure,
  Heading,
  K,
  Note,
  Tile,
  api,
  errorText,
  queryClient,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { View } from 'react-native'
import { useStrings } from '../store'

/** A higher price asked for at the door, which only the customer can approve. */
export function NewPrice({ booking }: { booking: Booking }) {
  const { lang, t } = useStrings()
  const request = booking.price_requests[0]
  const answer = useMutation({
    mutationFn: (approve: boolean) => api.answerPrice(request?.id ?? '', approve),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['bookings'] }),
  })
  if (request?.status === 'declined') {
    return (
      <Note icon="tag">
        <Body>{t.priceDeclined}</Body>
      </Note>
    )
  }
  if (request?.status !== 'pending') return null
  return (
    <Card>
      <View className="flex-row items-center gap-3">
        <Tile name="tag" bg={K.sunSoft} color={K.ink} />
        <View className="flex-1">
          <Heading>{t.newPrice}</Heading>
        </View>
      </View>
      <Figure size={44}>+{formatMoney(request.extra_cents, lang)}</Figure>
      <Body>{t.newPriceText(formatMoney(request.extra_cents, lang))}</Body>
      <View className="rounded-[22px] rounded-tl-md bg-ground px-4 py-3.5">
        <Body>“{request.reason}”</Body>
      </View>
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
