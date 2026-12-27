import type { Booking } from '@marketplace/core'
import { Body, Button, Heading, api } from '@marketplace/mobile'
import { View } from 'react-native'
import { useStrings } from '../store'
import { usePickTime } from './PickTime'

export function AnotherTime({ booking, onExpress }: { booking: Booking; onExpress: () => void }) {
  const { t } = useStrings()
  const { fields, button } = usePickTime({
    booking,
    action: t.askAgain,
    run: (...time) => api.chooseAnotherTime(booking.id, ...time),
  })
  return (
    <>
      {booking.express && (
        <Button kind="express" icon="bolt" label={t.expressAgain} onPress={onExpress} />
      )}
      <View className="gap-1">
        <Heading large>{t.tryAnotherTime}</Heading>
        {booking.express && <Body muted>{t.withoutFee}</Body>}
      </View>
      {fields}
      {button}
    </>
  )
}
