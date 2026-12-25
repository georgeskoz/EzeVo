import { formatDate, today } from '@marketplace/core'
import {
  Body,
  Calendar,
  Card,
  ErrorText,
  Loading,
  Screen,
  api,
  errorText,
  queryClient,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { LIVE_JOB, refreshWork, useDaysOffQuery, useJobsQuery, useStrings } from '../data'
import type { ScreenProps } from '../navigation'

const KEY = ['days-off']

export function DaysOffScreen({ navigation }: ScreenProps<'DaysOff'>) {
  const { lang, t } = useStrings()
  const days = useDaysOffQuery()
  const jobs = useJobsQuery()
  const change = useMutation({
    mutationFn: ({ day, off }: { day: string; off: boolean }) => api.setDayOff(day, off),
    // One after the other, so that quick taps end up as they were made.
    scope: { id: 'days-off' },
    onMutate: ({ day, off }) =>
      queryClient.setQueryData<string[]>(KEY, (old = []) =>
        off ? [...old, day] : old.filter((d) => d !== day),
      ),
    onSettled: () => {
      if (queryClient.isMutating() > 1) return
      queryClient.invalidateQueries({ queryKey: KEY })
      refreshWork()
    },
  })
  if (!days.data) return <Loading failed={days.isError} onRetry={days.refetch} />
  const off = days.data
  const booked = [
    ...new Set(
      jobs.data
        ?.filter((j) => LIVE_JOB.includes(j.status) && off.includes(j.visit_date))
        .map((j) => formatDate(j.visit_date, lang)),
    ),
  ]
  return (
    <Screen title={t.daysOff} onBack={navigation.goBack}>
      <Body>{t.daysOffText}</Body>
      <Calendar
        label={t.daysOff}
        value={null}
        many={off}
        first={today()}
        onChange={(day) => change.mutate({ day, off: !off.includes(day) })}
      />
      <ErrorText>{change.error && errorText(change.error, t)}</ErrorText>
      {booked.length > 0 && (
        <Card>
          <Body>{t.daysOffJob(booked.join('; '))}</Body>
        </Card>
      )}
    </Screen>
  )
}
