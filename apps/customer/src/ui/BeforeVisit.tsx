import type { Booking } from '@marketplace/core'
import { Body, Card, Heading, Icon, type IconName } from '@marketplace/mobile'
import { View } from 'react-native'
import { useStrings } from '../store'

/** A few things to do at home, only those that fit this booking. */
export function BeforeVisit({ booking }: { booking: Booking }) {
  const { t } = useStrings()
  const { access_method: access } = booking
  const { tips } = t
  const list: [IconName, string, boolean][] = [
    ['sparkle', tips.clear, true],
    ['shield', tips.valuables, true],
    ['home', tips.home, access === 'home'],
    ['user', tips.concierge, access === 'concierge'],
    ['key', tips.code, access === 'lockbox' || access === 'door_code'],
    ['paw', tips.pets, booking.has_pets],
    ['spray', tips.supplies, booking.customer_has_supplies],
    ['fridge', tips.fridge, booking.extras.includes('fridge')],
  ]
  return (
    <Card tone="sunSoft">
      <Heading>{t.beforeVisit}</Heading>
      {list.map(
        ([icon, tip, fits]) =>
          fits && (
            <View key={icon} className="flex-row gap-3">
              <Icon name={icon} size={21} />
              <View className="flex-1">
                <Body>{tip}</Body>
              </View>
            </View>
          ),
      )}
    </Card>
  )
}
