import { type Job, addDays, formatDate, formatMoney, formatWindow, today } from '@marketplace/core'
import {
  Body,
  Button,
  Calendar,
  ErrorText,
  FOCUS,
  Loading,
  Note,
  Screen,
  api,
  capital,
  errorText,
  queryClient,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { Pressable, Text, View } from 'react-native'
import { LIVE_JOB, refreshWork, useArea, useDaysOffQuery, useJobsQuery, useStrings } from '../data'
import type { ScreenProps } from '../navigation'
import { Tabs } from '../ui/Tabs'

const KEY = ['days-off']

const LOOKS = {
  job: { box: 'bg-sun', tile: 'bg-white', note: 'font-bold text-base text-ink' },
  off: { box: 'bg-quiet', tile: 'bg-ground', note: 'font-semibold text-[15px] text-muted' },
  free: { box: 'bg-white', tile: 'bg-sky', note: 'font-semibold text-[15px] text-muted' },
}

function Day(props: {
  date: string
  detail?: string
  note: string
  look: keyof typeof LOOKS
  onPress: () => void
}) {
  const { lang } = useStrings()
  const look = LOOKS[props.look]
  const name = capital(formatDate(props.date, lang, { weekday: 'long' }))
  const day = Number(props.date.slice(8))
  return (
    <Pressable
      role="button"
      aria-label={[`${name} ${day}`, props.detail, props.note].filter(Boolean).join(', ')}
      onPress={props.onPress}
      className={`min-h-[68px] flex-row items-center gap-3.5 rounded-[22px] py-2 pl-2 pr-4 ${look.box} ${FOCUS}`}
    >
      <View className={`h-[50px] w-[50px] items-center justify-center rounded-2xl ${look.tile}`}>
        <Text className="font-bold text-[21px] text-ink">{day}</Text>
      </View>
      <View className="flex-1">
        <Text className="font-semibold text-base text-ink">{name}</Text>
        {props.detail && <Text className="font-medium text-sm text-ink">{props.detail}</Text>}
      </View>
      <Text className={look.note}>{props.note}</Text>
    </Pressable>
  )
}

function JobDay({ job, onPress }: { job: Job; onPress: () => void }) {
  const { lang } = useStrings()
  const area = useArea(job.area_id, lang)
  return (
    <Day
      look="job"
      date={job.visit_date}
      detail={`${formatWindow(job.window_start, lang)}, ${area}`}
      note={formatMoney(job.pay_cents, lang, true)}
      onPress={onPress}
    />
  )
}

/** Days off, and a tap to add or remove one. */
function useDaysOff() {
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
  const off = days.data ?? []
  const coming = (jobs.data ?? []).filter((j) => LIVE_JOB.includes(j.status))
  const booked = [
    ...new Set(
      coming.filter((j) => off.includes(j.visit_date)).map((j) => formatDate(j.visit_date, lang)),
    ),
  ]
  return {
    off,
    coming,
    flip: (day: string) => change.mutate({ day, off: !off.includes(day) }),
    /** In place of the page until everything has loaded. */
    loading: (!days.data || !jobs.data) && (
      <Loading
        failed={days.isError || jobs.isError}
        onRetry={() => Promise.all([days.refetch(), jobs.refetch()])}
      />
    ),
    notes: (
      <>
        <ErrorText>{change.error && errorText(change.error, t)}</ErrorText>
        {booked.length > 0 && (
          <Note icon="alert" tone="sunSoft">
            <Body>{t.daysOffJob(booked.join('; '))}</Body>
          </Note>
        )}
      </>
    ),
  }
}

/** The next seven days with their jobs. */
export function CalendarScreen({ navigation }: ScreenProps<'Calendar'>) {
  const { t } = useStrings()
  const { off, coming, flip, loading, notes } = useDaysOff()
  if (loading) return loading
  return (
    <Screen title={t.tabs.Calendar} tabs={<Tabs />}>
      <Body muted>{t.calendarText}</Body>
      <View className="gap-2">
        {Array.from({ length: 7 }, (_, i) => addDays(today(), i)).flatMap((day) => {
          const mine = coming.filter((j) => j.visit_date === day)
          if (mine.length > 0) {
            return mine.map((j) => (
              <JobDay key={j.id} job={j} onPress={() => navigation.navigate('Job', { id: j.id })} />
            ))
          }
          const isOff = off.includes(day)
          return (
            <Day
              key={day}
              look={isOff ? 'off' : 'free'}
              date={day}
              note={isOff ? t.dayOff : t.free}
              onPress={() => flip(day)}
            />
          )
        })}
      </View>
      {notes}
      <Button
        small
        kind="plain"
        icon="calendar"
        label={t.planDaysOff}
        onPress={() => navigation.navigate('DaysOff')}
      />
    </Screen>
  )
}

/** Days off further ahead. */
export function DaysOffScreen({ navigation }: ScreenProps<'DaysOff'>) {
  const { t } = useStrings()
  const { off, flip, loading, notes } = useDaysOff()
  if (loading) return loading
  return (
    <Screen title={t.daysOff} onBack={navigation.goBack}>
      <Body muted>{t.daysOffText}</Body>
      <Calendar label={t.daysOff} value={null} many={off} first={today()} onChange={flip} />
      {notes}
    </Screen>
  )
}
