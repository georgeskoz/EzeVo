import type { Booking } from '@marketplace/core'
import { Body, Card, Heading } from '@marketplace/mobile'
import { useStrings } from '../store'

/** A few things to do at home, only those that fit this booking. */
export function BeforeVisit({ booking }: { booking: Booking }) {
  const { t } = useStrings()
  const { access_method: access } = booking
  const { tips } = t
  const list = [
    tips.clear,
    tips.valuables,
    access === 'home' && tips.home,
    access === 'concierge' && tips.concierge,
    (access === 'lockbox' || access === 'door_code') && tips.code,
    booking.has_pets && tips.pets,
    booking.customer_has_supplies && tips.supplies,
    booking.extras.includes('fridge') && tips.fridge,
  ].filter((tip) => tip !== false)
  return (
    <Card>
      <Heading>{t.beforeVisit}</Heading>
      {list.map((tip) => (
        <Body key={tip}>• {tip}</Body>
      ))}
    </Card>
  )
}
