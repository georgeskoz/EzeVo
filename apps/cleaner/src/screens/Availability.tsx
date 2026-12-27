import type { CleanerAvailability } from '@marketplace/core'
import { Button, ErrorText, Loading, Screen, api, errorText } from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { refreshCleaner, useCleaner, useStrings } from '../data'
import type { ScreenProps } from '../navigation'
import { AreaChoice, HoursChoice, KitChoice } from '../ui/WorkChoices'

function AvailabilityForm(props: { start: CleanerAvailability; onDone: () => void }) {
  const { t } = useStrings()
  const [form, setForm] = useState(props.start)
  const [tried, setTried] = useState(false)
  const set = (values: Partial<CleanerAvailability>) => setForm({ ...form, ...values })
  const save = useMutation({
    mutationFn: () => api.saveCleanerAvailability(form),
    onSuccess: async () => {
      await refreshCleaner()
      props.onDone()
    },
  })
  const problem =
    (!form.areas.length && t.chooseArea) ||
    (!form.slots.length && t.chooseTime) ||
    (!form.languages.length && t.chooseLanguage)

  return (
    <Screen
      title={t.availability}
      onBack={props.onDone}
      footer={
        <>
          <ErrorText>{(tried && problem) || (save.error && errorText(save.error, t))}</ErrorText>
          <Button
            label={t.save}
            busy={save.isPending}
            onPress={() => {
              setTried(true)
              if (!problem) save.mutate()
            }}
          />
        </>
      }
    >
      <AreaChoice areas={form.areas} onChange={(areas) => set({ areas })} />
      <HoursChoice slots={form.slots} onChange={(slots) => set({ slots })} />
      <KitChoice kit={form} onChange={set} />
    </Screen>
  )
}

export function AvailabilityScreen({ navigation }: ScreenProps<'Availability'>) {
  const cleaner = useCleaner()
  if (!cleaner) return <Loading failed={false} onRetry={refreshCleaner} />
  const { areas, slots, languages, has_supplies } = cleaner
  return (
    <AvailabilityForm
      start={{ areas, slots, languages, has_supplies }}
      onDone={navigation.goBack}
    />
  )
}
