import type { Booking } from '@marketplace/core'
import { Body, Button, Card, Heading, api } from '@marketplace/mobile'
import { useState } from 'react'
import { useStrings } from '../store'
import { PickTime } from './PickTime'

const HOUR = 3_600_000

/** While nobody has accepted, or as long as cancelling is free. The server decides the same way. */
const canMove = (b: Booking) =>
  b.status === 'requested' ||
  (b.status === 'accepted' && Date.now() <= Date.parse(b.starts_at) - b.free_cancel_hours * HOUR)

export function MoveVisit({ booking }: { booking: Booking }) {
  const { t } = useStrings()
  const [open, setOpen] = useState(false)
  if (!canMove(booking)) return null
  if (!open) return <Button kind="plain" label={t.moveVisit} onPress={() => setOpen(true)} />
  return (
    <Card>
      <Heading>{t.moveVisit}</Heading>
      <Body muted>{t.moveUntil(booking.free_cancel_hours)}</Body>
      {booking.status === 'accepted' && (
        <Body>
          {t.moveGivesUp} {t.moveFirst}
        </Body>
      )}
      <PickTime
        booking={booking}
        action={t.moveConfirm}
        run={(date, window) => api.moveBooking(booking.id, date, window)}
        onDone={() => setOpen(false)}
      />
      <Button kind="plain" label={t.back} onPress={() => setOpen(false)} />
    </Card>
  )
}
