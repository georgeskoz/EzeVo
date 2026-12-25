import { type Booking, type CancelReason, formatMoney } from '@marketplace/core'
import {
  Banner,
  Body,
  Button,
  Card,
  ErrorText,
  Heading,
  Loading,
  Reviews,
  Screen,
  SignIn,
  api,
  errorText,
  queryClient,
  usePhoneNotifications,
  useUser,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { View } from 'react-native'
import { useBookingsQuery } from '../data'
import type { ScreenProps } from '../navigation'
import { useStrings } from '../store'
import { AnotherTime } from '../ui/AnotherTime'
import { BookingDetails } from '../ui/BookingDetails'
import { Finish } from '../ui/Finish'
import { NewPrice } from '../ui/NewPrice'
import { PaymentState } from '../ui/PaymentState'
import { Repeat } from '../ui/Repeat'
import { Tip } from '../ui/Tip'
import { YourCleaner } from '../ui/YourCleaner'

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
      {booking.plan && !booking.plan.stopped_at && <Body>{t.cancelOneVisit}</Body>}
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
  usePhoneNotifications('customer', !!booking)
  if (user === null) {
    return (
      <Screen title={t.yourBooking} onBack={navigation.goBack}>
        <Body>{t.signInForBookings}</Body>
        <SignIn />
      </Screen>
    )
  }
  if (!booking) {
    return <Loading failed={!bookings.isFetching && !!user} onRetry={bookings.refetch} />
  }

  const fee = booking.cancellation_fee_cents
  const { status } = booking
  const ended: Record<CancelReason, string | null> = {
    customer: null,
    no_access: t.noAccessText,
    cleaner_left: t.cleanerLeftText,
    payment_failed: t.paymentFailedText,
  }
  return (
    <Screen title={t.yourBooking} onBack={navigation.goBack}>
      <Banner title={t.statuses[status]} quiet={status === 'cancelled'}>
        {status === 'requested' && <Body>{t.requestedText}</Body>}
        {status === 'no_match' && <Body>{t.noMatchText}</Body>}
        {status === 'in_progress' && (
          <Body>{t.progress(booking.tasks_done.length, booking.tasks.length)}</Body>
        )}
        {status === 'cancelled' && (
          <>
            {booking.cancel_reason && ended[booking.cancel_reason] && (
              <Body>{ended[booking.cancel_reason]}</Body>
            )}
            <Body>{fee ? t.cancelledFee(formatMoney(fee, lang)) : t.cancelledFree}</Body>
          </>
        )}
        <Body>{t.reference(booking.reference)}</Body>
      </Banner>
      {status === 'no_match' && <AnotherTime booking={booking} />}
      {status === 'arrived' && <NewPrice booking={booking} />}
      {status === 'finished' && <Finish booking={booking} />}
      {status === 'finished' && (
        <Reviews bookingId={booking.id} ask={t.rateCleaner} theirs={t.cleanerReview} />
      )}
      {status === 'finished' && booking.payment_required && <Tip booking={booking} />}
      {booking.cleaner_id && status !== 'cancelled' && (
        <YourCleaner
          booking={booking}
          onChat={() => navigation.navigate('Chat', { id: booking.id })}
        />
      )}
      <BookingDetails booking={booking} quote={booking.quote} />
      <PaymentState booking={booking} />
      <Repeat booking={booking} />
      {(status === 'requested' || status === 'accepted' || status === 'on_the_way') && (
        <Cancel booking={booking} />
      )}
    </Screen>
  )
}
