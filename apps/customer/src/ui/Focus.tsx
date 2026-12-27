import type { Booking } from '@marketplace/core'
import { Body, Button, Card, Heading, Star } from '@marketplace/mobile'
import { View } from 'react-native'
import { useStrings } from '../store'

/** Up to three tasks that matter most, until the clean starts. */
export function Focus({ booking, onChange }: { booking: Booking; onChange: () => void }) {
  const { t } = useStrings()
  const { focus } = booking
  const canChange = ['requested', 'accepted', 'on_the_way', 'arrived'].includes(booking.status)
  if (!canChange && !focus.length) return null
  return (
    <Card>
      <Heading>{t.mattersMost}</Heading>
      {focus.length === 0 && <Body muted>{t.focusNone}</Body>}
      {focus.map((task) => (
        <View key={task} className="flex-row items-center gap-2.5">
          <Star size={20} />
          <View className="flex-1">
            <Body>{t.tasks[task]}</Body>
          </View>
        </View>
      ))}
      {canChange && (
        <Button
          small
          kind="plain"
          label={focus.length ? t.focusChange : t.focusChoose}
          onPress={onChange}
        />
      )}
    </Card>
  )
}
