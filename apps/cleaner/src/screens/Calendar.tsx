import { addDays, formatDate, formatWindow, today } from '@marketplace/core'
import {
  Body,
  Button,
  Calendar,
  Card,
  ErrorText,
  FOCUS,
  Loading,
  Screen,
  api,
  errorText,
  queryClient,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { LIVE_JOB, refreshWork, useDaysOffQuery, useJobsQuery, useStrings } from '../data'
import type { ScreenProps } from '../navigation'
import { Tabs } from '../ui/Tabs'

const KEY = ['days-off']

function Day(props: {
  label: string
  note: string
  look: 'job' | 'off' | 'free'
  onPress: () => void
}) {
  const box = {
    job: 'border-brand bg-brand-soft',
    off: 'border-line bg-line',
    free: 'border-line bg-white',
  }[props.look]
  return (
    <Pressable
      role="button"
      onPress={props.onPress}
      className={`min-h-[52px] flex-row items-center justify-between gap-3 rounded-2xl border px-4 py-2 ${box} ${FOCUS}`}
    >
      <Text className="font-semibold text-base text-ink">{props.label}</Text>
      <Text
        className={`flex-1 text-right font-medium text-[15px] ${props.look === 'job' ? 'text-brand' : 'text-muted'}`}
      >
        {props.note}
      </Text>
    </Pressable>
  )
}

/** The next seven days with their jobs, and days off, which can be planned further ahead. */
export function CalendarScreen({ navigation }: ScreenProps<'Calendar'>) {
  const { lang, t } = useStrings()
  const [ahead, setAhead] = useState(false)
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
  if (!days.data || !jobs.data) {
    return (
      <Loading
        failed={days.isError || jobs.isError}
        onRetry={() => Promise.all([days.refetch(), jobs.refetch()])}
      />
    )
  }
  const off = days.data
  const flip = (day: string) => change.mutate({ day, off: !off.includes(day) })
  const coming = jobs.data.filter((j) => LIVE_JOB.includes(j.status))
  const booked = [
    ...new Set(
      coming.filter((j) => off.includes(j.visit_date)).map((j) => formatDate(j.visit_date, lang)),
    ),
  ]
  const nameOfDay = (day: string) => {
    const name = formatDate(day, lang, { weekday: 'long', day: 'numeric' })
    return name.charAt(0).toUpperCase() + name.slice(1)
  }
  return (
    <Screen title={t.tabs.Calendar} tabs={<Tabs />}>
      <Body muted>{t.calendarText}</Body>
      <View className="gap-2">
        {Array.from({ length: 7 }, (_, i) => addDays(today(), i)).flatMap((day) => {
          const label = nameOfDay(day)
          const mine = coming.filter((j) => j.visit_date === day)
          if (mine.length > 0) {
            return mine.map((j) => (
              <Day
                key={j.id}
                look="job"
                label={label}
                note={formatWindow(j.window_start, lang)}
                onPress={() => navigation.navigate('Job', { id: j.id })}
              />
            ))
          }
          const isOff = off.includes(day)
          return (
            <Day
              key={day}
              look={isOff ? 'off' : 'free'}
              label={label}
              note={isOff ? t.dayOff : t.free}
              onPress={() => flip(day)}
            />
          )
        })}
      </View>
      <ErrorText>{change.error && errorText(change.error, t)}</ErrorText>
      {booked.length > 0 && (
        <Card>
          <Body>{t.daysOffJob(booked.join('; '))}</Body>
        </Card>
      )}
      {ahead ? (
        <>
          <Body>{t.daysOffText}</Body>
          <Calendar label={t.daysOff} value={null} many={off} first={today()} onChange={flip} />
        </>
      ) : (
        <Button kind="plain" label={t.planDaysOff} onPress={() => setAhead(true)} />
      )}
    </Screen>
  )
}
