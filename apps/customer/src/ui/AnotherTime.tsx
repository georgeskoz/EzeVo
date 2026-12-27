import type { Booking } from '@marketplace/core'
import { Body, Heading, api } from '@marketplace/mobile'
import { View } from 'react-native'
import { useStrings } from '../store'
import { usePickTime } from './PickTime'

export function AnotherTime({ booking }: { booking: Booking }) {
  const { t } = useStrings()
  const { fields, button } = usePickTime({
    booking,
    action: t.askAgain,
    run: (date, window) => api.chooseAnotherTime(booking.id, date, window),
  })
  return (
    <>
      <View className="gap-1">
        <Heading large>{t.tryAnotherTime}</Heading>
        <Body muted>{t.samePrice}</Body>
      </View>
      {fields}
      {button}
    </>
  )
}
