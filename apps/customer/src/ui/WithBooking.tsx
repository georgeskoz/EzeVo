import type { Booking } from '@marketplace/core'
import { Body, Loading, Screen, SignIn } from '@marketplace/mobile'
import type { ReactNode } from 'react'
import { useBooking } from '../data'
import { useStrings } from '../store'

/** Shows a page about one booking once that booking is there, or asks to sign in first. */
export function WithBooking(props: {
  id: string
  onBack: () => void
  children: (booking: Booking) => ReactNode
}) {
  const { t } = useStrings()
  const { user, bookings, booking } = useBooking(props.id)
  if (user === null) {
    return (
      <Screen title={t.yourBooking} onBack={props.onBack}>
        <Body>{t.signInForBookings}</Body>
        <SignIn />
      </Screen>
    )
  }
  if (!booking) {
    return <Loading failed={!bookings.isFetching && !!user} onRetry={bookings.refetch} />
  }
  return props.children(booking)
}
