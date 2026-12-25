import { type Job, LATE_MINUTES } from '@marketplace/core'
import { Body, Button, Card, ErrorText, Heading, api, errorText } from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'
import { refreshWork, useStrings } from '../data'

/** One tap tells the customer, in their language. */
export function RunningLate({ job }: { job: Job }) {
  const { t } = useStrings()
  const [open, setOpen] = useState(false)
  const tell = useMutation({
    mutationFn: (minutes: number) => api.reportLate(job.id, minutes),
    onSuccess: () => setOpen(false),
    onSettled: refreshWork,
  })
  if (!open) {
    return (
      <>
        {!!job.late_minutes && <Body muted>{t.lateTold(job.late_minutes)}</Body>}
        <Button kind="plain" label={t.late} onPress={() => setOpen(true)} />
      </>
    )
  }
  return (
    <Card>
      <Heading>{t.late}</Heading>
      <Body>{t.lateText}</Body>
      <View className="-m-1 flex-row flex-wrap">
        {LATE_MINUTES.map((minutes) => (
          <View key={minutes} className="w-1/2 p-1">
            <Button
              kind="plain"
              label={t.lateBy(minutes)}
              disabled={tell.isPending}
              onPress={() => tell.mutate(minutes)}
            />
          </View>
        ))}
      </View>
      <ErrorText>{tell.error && errorText(tell.error, t)}</ErrorText>
      <Button kind="plain" label={t.goBack} onPress={() => setOpen(false)} />
    </Card>
  )
}
