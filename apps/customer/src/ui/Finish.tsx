import type { Booking } from '@marketplace/core'
import {
  Body,
  Button,
  Card,
  ErrorText,
  Heading,
  Note,
  Pair,
  StoredPhoto,
  api,
  errorText,
  queryClient,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { View } from 'react-native'
import { useStrings } from '../store'

const HOUR = 3_600_000

export function Finish(props: { booking: Booking; onReport: (kind: 'missed' | 'damage') => void }) {
  const { t } = useStrings()
  const { booking, onReport } = props
  const confirm = useMutation({
    mutationFn: () => api.confirmJob(booking.id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['bookings'] }),
  })
  // A report about the cleaner is between the customer and our team, not about this visit.
  const reports = booking.problems.filter((p) => p.kind !== 'conduct')
  const age = Date.now() - Date.parse(booking.finished_at ?? '')
  const missed = (
    <Button small kind="plain" label={t.somethingMissed} onPress={() => onReport('missed')} />
  )
  const damaged = (
    <Button small kind="plain" label={t.somethingDamaged} onPress={() => onReport('damage')} />
  )
  return (
    <Card>
      <Heading large>{t.howDidItGo}</Heading>
      {(booking.finish_photos.kitchen || booking.finish_photos.bathroom) && (
        <View className="flex-row gap-2.5">
          {(['kitchen', 'bathroom'] as const).map((room) => {
            const path = booking.finish_photos[room]
            return (
              path && (
                <View key={room} className="flex-1 gap-1.5">
                  <StoredPhoto
                    bucket="job-photos"
                    path={path}
                    label={t.finishPhoto[room]}
                    className="aspect-square rounded-[20px]"
                  />
                  <Body muted small>
                    {t.finishPhoto[room]}
                  </Body>
                </View>
              )
            )
          })}
        </View>
      )}
      {reports.map((p) => (
        <Note key={p.id} icon="chat">
          <Body strong>{p.resolution ? t.reportAnswer(p.resolution) : t.reportSent}</Body>
          <Body>“{p.details}”</Body>
        </Note>
      ))}
      {booking.confirmed_at ? (
        <Note icon="check" tone="mint">
          <Body strong>{t.confirmed}</Body>
        </Note>
      ) : (
        reports.length === 0 && (
          <>
            <ErrorText>{confirm.error && errorText(confirm.error, t)}</ErrorText>
            <Button
              icon="check"
              label={t.allGood}
              busy={confirm.isPending}
              onPress={() => confirm.mutate()}
            />
            {age < 24 * HOUR && (
              <Body muted small>
                {t.reviewWindow}
              </Body>
            )}
          </>
        )
      )}
      {age < 24 * HOUR ? (
        <Pair>
          {missed}
          {damaged}
        </Pair>
      ) : (
        age < 7 * 24 * HOUR && damaged
      )}
    </Card>
  )
}
