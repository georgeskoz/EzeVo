import type { Booking, Photo } from '@marketplace/core'
import {
  Body,
  Button,
  Card,
  ErrorText,
  Field,
  Heading,
  PhotoPicker,
  StoredPhoto,
  api,
  errorText,
  queryClient,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'
import { useStrings } from '../store'

const HOUR = 3_600_000
const refresh = () => queryClient.invalidateQueries({ queryKey: ['bookings'] })

function Report(props: { booking: Booking; kind: 'missed' | 'damage'; onDone: () => void }) {
  const { t } = useStrings()
  const [details, setDetails] = useState('')
  const [photos, setPhotos] = useState<Photo[]>([])
  const [tried, setTried] = useState(false)
  const missing = details.trim().length < 3
  const send = useMutation({
    mutationFn: () => api.reportProblem(props.booking.id, props.kind, details.trim(), photos),
    onSuccess: async () => {
      await refresh()
      props.onDone()
    },
  })
  return (
    <Card>
      <Heading>{props.kind === 'missed' ? t.somethingMissed : t.somethingDamaged}</Heading>
      <Body muted>{props.kind === 'missed' ? t.missedHelp : t.damageHelp}</Body>
      <Field
        label={t.tellUs}
        value={details}
        onChangeText={setDetails}
        multiline
        maxLength={2000}
        error={tried && missing && t.required}
      />
      <PhotoPicker photos={photos} max={6} onChange={setPhotos} />
      <ErrorText>{send.error && errorText(send.error, t)}</ErrorText>
      <Button
        label={t.sendReport}
        busy={send.isPending}
        onPress={() => {
          setTried(true)
          if (!missing) send.mutate()
        }}
      />
      <Button kind="plain" label={t.back} onPress={props.onDone} />
    </Card>
  )
}

export function Finish({ booking }: { booking: Booking }) {
  const { t } = useStrings()
  const [report, setReport] = useState<'missed' | 'damage' | null>(null)
  const confirm = useMutation({
    mutationFn: () => api.confirmJob(booking.id),
    onSettled: refresh,
  })
  const age = Date.now() - Date.parse(booking.finished_at ?? '')
  const { kitchen, bathroom } = booking.finish_photos

  if (report) return <Report booking={booking} kind={report} onDone={() => setReport(null)} />
  return (
    <Card>
      <Heading>{t.howDidItGo}</Heading>
      {(kitchen || bathroom) && (
        <View className="flex-row gap-3">
          {kitchen && (
            <StoredPhoto
              bucket="job-photos"
              path={kitchen}
              label={t.finishPhoto.kitchen}
              className="aspect-square flex-1 rounded-xl"
            />
          )}
          {bathroom && (
            <StoredPhoto
              bucket="job-photos"
              path={bathroom}
              label={t.finishPhoto.bathroom}
              className="aspect-square flex-1 rounded-xl"
            />
          )}
        </View>
      )}
      {booking.problems.map((p) => (
        <View key={p.id} className="gap-1">
          <Body>{p.resolution ? t.reportAnswer(p.resolution) : t.reportSent}</Body>
          <Body muted>“{p.details}”</Body>
        </View>
      ))}
      {booking.confirmed_at ? (
        <Body>{t.confirmed}</Body>
      ) : (
        booking.problems.length === 0 && (
          <>
            {age < 24 * HOUR && <Body muted>{t.reviewWindow}</Body>}
            <ErrorText>{confirm.error && errorText(confirm.error, t)}</ErrorText>
            <Button label={t.allGood} busy={confirm.isPending} onPress={() => confirm.mutate()} />
          </>
        )
      )}
      {age < 24 * HOUR && (
        <Button kind="plain" label={t.somethingMissed} onPress={() => setReport('missed')} />
      )}
      {age < 7 * 24 * HOUR && (
        <Button kind="plain" label={t.somethingDamaged} onPress={() => setReport('damage')} />
      )}
    </Card>
  )
}
