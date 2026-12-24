import { type Booking, formatMoney } from '@marketplace/core'
import { useMutation } from '@tanstack/react-query'
import { Text, View } from 'react-native'
import { api } from '../api'
import { errorText, queryClient, useBookingsQuery, useUser } from '../data'
import type { ScreenProps } from '../navigation'
import { useStrings } from '../store'
import { Body, Button, Card, ErrorText, Heading, Loading, Screen } from '../ui'
import { BookingDetails } from '../ui/BookingDetails'

/** Shows what cancelling costs right now, before anything is cancelled. */
function Cancel({ booking }: { booking: Booking }) {
  const { lang, t } = useStrings()
  const preview = useMutation({ mutationFn: () => api.previewCancellation(booking.id) })
  const cancel = useMutation({
    mutationFn: (fee: number) => api.cancelBooking(booking.id, fee),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['bookings'] }),
    onError: () => preview.reset(),
  })
  const error = cancel.error ?? preview.error
  const fee = preview.data

  if (fee === undefined) {
    return (
      <View className="gap-3">
        <ErrorText>{error && errorText(error, t)}</ErrorText>
        <Button
          kind="plain"
          label={t.cancel}
          busy={preview.isPending}
          onPress={() => {
            cancel.reset()
            preview.mutate()
          }}
        />
      </View>
    )
  }
  return (
    <Card>
      <Heading>{t.cancel}</Heading>
      <Body>{fee === 0 ? t.cancelFree : t.cancelFee(formatMoney(fee, lang))}</Body>
      <Button
        kind="danger"
        label={t.cancelConfirm}
        busy={cancel.isPending}
        onPress={() => cancel.mutate(fee)}
      />
      <Button kind="plain" label={t.keep} onPress={() => preview.reset()} />
    </Card>
  )
}

export function BookingScreen({ navigation, route }: ScreenProps<'Booking'>) {
  const { lang, t } = useStrings()
  const user = useUser()
  const bookings = useBookingsQuery(user)
  const booking = bookings.data?.find((b) => b.id === route.params.id)
  if (!booking) {
    return <Loading failed={!bookings.isFetching && !!user} onRetry={bookings.refetch} />
  }

  const fee = booking.cancellation_fee_cents
  return (
    <Screen title={t.yourBooking} onBack={navigation.goBack}>
      <View
        className={`gap-1.5 rounded-[20px] p-[22px] ${booking.status === 'cancelled' ? 'bg-line' : 'bg-sun'}`}
      >
        <Text role="heading" className="font-display text-[26px] leading-[30px] text-ink">
          {t.statuses[booking.status]}
        </Text>
        {booking.status === 'requested' && <Body>{t.requestedText}</Body>}
        {booking.status === 'cancelled' && (
          <Body>{fee ? t.cancelledFee(formatMoney(fee, lang)) : t.cancelledFree}</Body>
        )}
        <Body>{t.reference(booking.reference)}</Body>
      </View>
      <BookingDetails booking={booking} quote={booking.quote} />
      {(booking.status === 'requested' || booking.status === 'accepted') && (
        <Cancel booking={booking} />
      )}
    </Screen>
  )
}
