import {
  type Job,
  daysUntil,
  formatMoney,
  formatWindow,
  today,
} from '@marketplace/core'
import { Banner, Body, Button } from '@marketplace/mobile'
import { Linking, View } from 'react-native'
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
