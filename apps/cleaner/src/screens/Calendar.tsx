import {
  type Job,
  type Offer,
  addDays,
  formatArrival,
  formatDate,
  formatHours,
  formatMoney,
  today,
  visitTimes,
} from '@marketplace/core'
import {
  Body,
  Button,
  Calendar,
  Card,
  Columns,
  type DayMark,
  ErrorText,
  Heading,
  List,
  Loading,
  Note,
  Pair,
  Screen,
  Toggle,
  api,
  capital,
  errorText,
  queryClient,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { Linking, View } from 'react-native'
import {
  LIVE_JOB,
  addressOf,
  mapOf,
  refreshWork,
  useArea,
  useCleaner,
  useClock,
  useDaysOffQuery,
  useJobsQuery,
  useOffersQuery,
  useStrings,
} from '../data'
import type { ScreenProps } from '../navigation'
import { Tabs } from '../ui/Tabs'

const KEY = ['days-off']

const monthOf = (date: string) => date.slice(0, 7)

/** One job of the chosen day: when, where, how long, and the way there. */
function DayJob({ job, onOpen }: { job: Job; onOpen: () => void }) {
  const { lang, t } = useStrings()
  const area = useArea(job.area_id, lang)
  const clock = useClock()
  const live = LIVE_JOB.includes(job.status)
  return (
    <Card tone={live ? 'sun' : 'white'}>
      <View className="gap-1">
        {job.status !== 'accepted' && (
          <Body small strong>
            {t.statuses[job.status]}
          </Body>
        )}
        <View className="flex-row items-baseline justify-between gap-3">
          <View className="shrink">
            <Heading>{capital(formatArrival(job, lang))}</Heading>
          </View>
          <Body strong>{formatMoney(job.pay_cents, lang, true)}</Body>
        </View>
        <Body>
          {addressOf(job)}, {area}
        </Body>
        <Body small>
          {t.summary(job.clean_type, job.bedrooms, job.bathrooms)}, {formatHours(job.minutes, lang)}
        </Body>
        {live && !job.asap && (
          <Body small>{t.doneBy(clock(visitTimes(job.starts_at, job.minutes).end))}</Body>
        )}
      </View>
      {live ? (
        <Pair>
          <Button small kind="dark" label={t.seeJob} onPress={onOpen} />
          <Button
            small
            kind="white"
            icon="directions"
            label={t.directions}
            onPress={() => Linking.openURL(mapOf(job))}
          />
        </Pair>
      ) : (
        <Button small kind="plain" label={t.seeJob} onPress={onOpen} />
      )}
    </Card>
  )
}

function DayOffer({ offer, onOpen }: { offer: Offer; onOpen: () => void }) {
  const { lang, t } = useStrings()
  const area = useArea(offer.area_id, lang)
  return (
    <List
      items={[
        {
          icon: 'sparkle',
          title: t.newOffer,
          detail: `${capital(formatArrival(offer, lang))}, ${area}`,
          note: formatMoney(offer.pay_cents, lang, true),
          onPress: onOpen,
        },
      ]}
    />
  )
}

/** What the colours of the calendar mean. */
function Legend() {
  const { t } = useStrings()
  const lines = [
    [t.tabs.Home, 'bg-sun'],
    [t.newOffers, 'bg-express'],
    [t.dayOff, 'bg-quiet border border-field'],
  ] as const
  return (
    <View className="flex-row flex-wrap gap-x-4 gap-y-1.5 px-1" aria-hidden>
      {lines.map(([name, color]) => (
        <View key={name} className="flex-row items-center gap-1.5">
          <View className={`h-3.5 w-3.5 rounded-full ${color}`} />
          <Body small muted>
            {name}
          </Body>
        </View>
      ))}
    </View>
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
    jobs: jobs.data ?? [],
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

/** A month of jobs, offers and days off, and the plan of the chosen day. */
export function CalendarScreen({ navigation }: ScreenProps<'Calendar'>) {
  const { lang, t } = useStrings()
  const { off, jobs, coming, flip, loading, notes } = useDaysOff()
  const offers = useOffersQuery(useCleaner()?.status === 'approved').data ?? []
  const now = today()
  const [day, setDay] = useState(now)
  if (loading) return loading

  const work = jobs.filter((j) => j.status !== 'cancelled')
  // Earlier jobs stay in view, as far back as we have them.
  const first = work.reduce((min, j) => (j.visit_date < min ? j.visit_date : min), now)
  const month = monthOf(day)
  const marks: Record<string, DayMark> = {}
  for (let d = `${month}-01`; monthOf(d) === month; d = addDays(d, 1)) {
    const count = work.filter((j) => j.visit_date === d).length
    const offer = offers.some((o) => o.visit_date === d)
    const isOff = off.includes(d)
    marks[d] = {
      look: count ? 'job' : isOff ? 'off' : 'free',
      dots: count,
      offer,
      label: [
        count > 0 && t.jobCount(count),
        offer && t.newOffer,
        isOff && t.dayOff,
        !count && !offer && !isOff && d >= now && t.free,
      ]
        .filter(Boolean)
        .join(', '),
    }
  }
  const openMonth = (next: string) => {
    if (next === monthOf(now)) return setDay(now)
    const start = `${next}-01`
    setDay(work.find((j) => monthOf(j.visit_date) === next)?.visit_date ?? (start < first ? first : start))
  }
  const pay = (list: Job[]) => formatMoney(list.reduce((sum, j) => sum + j.pay_cents, 0), lang)
  const inMonth = work.filter((j) => monthOf(j.visit_date) === month)
  const mine = work.filter((j) => j.visit_date === day)
  const asked = offers.filter((o) => o.visit_date === day)
  const next = coming.find((j) => j.visit_date > day)

  return (
    <Screen wide title={t.tabs.Calendar} tabs={<Tabs />}>
      <Columns
        main={
          <>
            <Body muted>
              {inMonth.length > 0
                ? t.monthPlan(inMonth.length, formatDate(day, lang, { month: 'long' }), pay(inMonth))
                : t.calendarText}
            </Body>
            <Calendar
              label={t.tabs.Calendar}
              value={day}
              first={first}
              marks={marks}
              onMonth={openMonth}
              onChange={setDay}
            />
            <Legend />
          </>
        }
        side={
          <View className="gap-3">
            <View>
              <Heading large>{capital(formatDate(day, lang))}</Heading>
              <Body muted>
                {mine.length > 0
                  ? t.dayPlan(
                      mine.length,
                      formatHours(mine.reduce((sum, j) => sum + j.minutes, 0), lang),
                      pay(mine),
                    )
                  : off.includes(day)
                    ? t.dayOff
                    : t.noJobThatDay}
              </Body>
            </View>
            {/* Up here, where the new day shows after a tap. */}
            {mine.length === 0 && next && (
              <Button
                small
                kind="plain"
                icon="right"
                label={t.nextJobOn(formatDate(next.visit_date, lang))}
                onPress={() => setDay(next.visit_date)}
              />
            )}
            {mine.map((j) => (
              <DayJob key={j.id} job={j} onOpen={() => navigation.navigate('Job', { id: j.id })} />
            ))}
            {asked.map((o) => (
              <DayOffer
                key={o.booking_id}
                offer={o}
                onOpen={() => navigation.navigate('Offer', { id: o.booking_id })}
              />
            ))}
            {day >= now && (
              <Card>
                <Toggle
                  label={t.takeDayOff}
                  help={t.takeDayOffHelp}
                  checked={off.includes(day)}
                  onChange={() => flip(day)}
                />
              </Card>
            )}
            {notes}
            <Button
              small
              kind="quiet"
              icon="calendar"
              label={t.planDaysOff}
              onPress={() => navigation.navigate('DaysOff')}
            />
          </View>
        }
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
