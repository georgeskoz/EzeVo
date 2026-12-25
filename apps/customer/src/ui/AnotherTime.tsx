import type { Booking } from '@marketplace/core'
import { Body, Card, Heading, api } from '@marketplace/mobile'
import { useStrings } from '../store'
import { PickTime } from './PickTime'

export function AnotherTime({ booking }: { booking: Booking }) {
  const { t } = useStrings()
  return (
    <Card>
      <Heading>{t.tryAnotherTime}</Heading>
      <Body muted>{t.samePrice}</Body>
      <PickTime
        booking={booking}
        action={t.askAgain}
        run={(date, window) => api.chooseAnotherTime(booking.id, date, window)}
      />
    </Card>
  )
}
