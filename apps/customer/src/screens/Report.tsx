import type { Photo } from '@marketplace/core'
import {
  Body,
  Button,
  ErrorText,
  Field,
  Heading,
  Note,
  PhotoPicker,
  Screen,
  api,
  errorText,
  queryClient,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'
import type { ScreenProps } from '../navigation'
import { useStrings } from '../store'
import { WithBooking } from '../ui/WithBooking'

export function ReportScreen({ navigation, route }: ScreenProps<'Report'>) {
  const { t } = useStrings()
  const { id } = route.params
  const missed = route.params.kind !== 'damage'
  const [details, setDetails] = useState('')
  const [photos, setPhotos] = useState<Photo[]>([])
  const [tried, setTried] = useState(false)
  const missing = details.trim().length < 3
  const back = () => navigation.popTo('Booking', { id })
  const send = useMutation({
    mutationFn: () => api.reportProblem(id, missed ? 'missed' : 'damage', details.trim(), photos),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['bookings'] })
      back()
    },
  })
  return (
    <WithBooking id={id} onBack={back}>
      {() => (
        <Screen
          title={missed ? t.somethingMissed : t.somethingDamaged}
          onBack={back}
          footerFollows
          footer={
            <>
              <ErrorText>{send.error && errorText(send.error, t)}</ErrorText>
              <Button
                label={t.sendReport}
                busy={send.isPending}
                onPress={() => {
                  setTried(true)
                  if (!missing) send.mutate()
                }}
              />
            </>
          }
        >
          <Note icon={missed ? 'repeat' : 'shield'}>
            <Body>{missed ? t.missedHelp : t.damageHelp}</Body>
          </Note>
          <Field
            label={t.tellUs}
            value={details}
            onChangeText={setDetails}
            multiline
            maxLength={2000}
            error={tried && missing && t.required}
          />
          <View className="gap-2.5">
            <Heading>{t.addPhotos}</Heading>
            <PhotoPicker photos={photos} max={6} onChange={setPhotos} />
          </View>
        </Screen>
      )}
    </WithBooking>
  )
}
