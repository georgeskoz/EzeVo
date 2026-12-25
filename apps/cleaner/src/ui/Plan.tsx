import {
  type Job,
  addDays,
  daysUntil,
  formatDate,
  formatMoney,
  formatWindow,
  today,
} from '@marketplace/core'
import { Banner, Body, Button, Card, Heading } from '@marketplace/mobile'
import { Linking, Text, View } from 'react-native'
import { mapOf, useArea, useStrings } from '../data'

/** The job to think about now. `jobs` are those still to do, the soonest first. */
export function NextJob(props: { jobs: Job[]; onOpen: (id: string) => void }) {
  const { lang, t } = useStrings()
  const [job] = props.jobs
  const area = useArea(job?.area_id ?? '', lang)
  if (!job) return null
  const now = props.jobs.filter((j) => j.visit_date === today())
  const pay = now.reduce((sum, j) => sum + j.pay_cents, 0)
  const days = Math.max(0, daysUntil(job.visit_date))
  return (
    <Banner title={now.length ? t.todayPlan(now.length, formatMoney(pay, lang, true)) : t.nextJob}>
      <Body>
        {days > 0 && `${t.inDays(days)}, `}
        {formatWindow(job.window_start, lang)}, {area}
      </Body>
      <Body>{[job.unit, job.street].filter(Boolean).join(' - ')}</Body>
      <View className="flex-row gap-3 pt-2">
        <View className="flex-1">
          <Button kind="dark" label={t.seeJob} onPress={() => props.onOpen(job.id)} />
        </View>
        <View className="flex-1">
          <Button kind="plain" label={t.directions} onPress={() => Linking.openURL(mapOf(job))} />
        </View>
      </View>
    </Banner>
  )
}

/** Seven days at a glance: how many jobs, and which days are off. */
export function WeekAhead({ jobs, daysOff }: { jobs: Job[]; daysOff: string[] }) {
  const { lang, t } = useStrings()
  return (
    <Card>
      <Heading>{t.yourWeek}</Heading>
      <View className="flex-row">
        {Array.from({ length: 7 }, (_, i) => addDays(today(), i)).map((day) => {
          const count = jobs.filter((j) => j.visit_date === day).length
          const off = daysOff.includes(day)
          return (
            <View
              key={day}
              role="img"
              aria-label={`${t.jobsOn(formatDate(day, lang), count)}${off ? `, ${t.dayOff}` : ''}`}
              className="flex-1 items-center gap-1"
            >
              <Text className="font-body text-[13px] text-muted">
                {formatDate(day, lang, { weekday: 'short' }).replace('.', '')}
              </Text>
              <View
                className={`h-10 w-10 items-center justify-center rounded-full ${
                  count ? 'bg-brand' : off ? 'bg-line' : ''
                }`}
              >
                <Text
                  className={`text-base ${count ? 'font-bold text-white' : off ? 'font-medium text-muted line-through' : 'font-medium text-ink'}`}
                >
                  {Number(day.slice(8))}
                </Text>
              </View>
              <Text className="font-body text-[13px] text-muted">
                {count > 1 ? `×${count}` : off && !count ? t.dayOff.split(' ').at(-1) : ' '}
              </Text>
            </View>
          )
        })}
      </View>
    </Card>
  )
}
