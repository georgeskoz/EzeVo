import {
  type Job,
  type Offer,
  daysUntil,
  formatDate,
  formatHours,
  formatMoney,
  formatArrival,
  isVisitDay,
} from '@marketplace/core'
import {
  Badge,
  Body,
  Button,
  Card,
  ErrorText,
  FOCUS,
  Figure,
  Heading,
  Icon,
  type IconName,
  K,
  Pair,
  Surface,
  type Tone,
  capital,
  errorText,
  useOnDark,
} from '@marketplace/mobile'
import type { ReactNode } from 'react'
import { Linking, Pressable, Text, View } from 'react-native'
import { addressOf, mapOf, perHour, useAnswer, useArea, useClock, useStrings } from '../data'

function Line({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <View className="flex-row gap-3">
      <Icon name={icon} size={21} color={useOnDark() ? K.sun : K.ink} />
      <View className="flex-1">
        <Body>{children}</Body>
      </View>
    </View>
  )
}

/** An offer to answer on the spot. */
export function OfferCard(props: { offer: Offer; onOpen: () => void; onAccepted: () => void; onGone: () => void }) {
  const { lang, t } = useStrings()
  const { offer } = props
  const area = useArea(offer.area_id, lang)
  const clock = useClock()
  const answer = useAnswer(offer.booking_id, (accepted) => accepted && props.onAccepted(), props.onGone)
  const { express } = offer
  return (
    <Surface tone={express ? 'express' : 'ink'} className="gap-3.5 rounded-[30px] p-5">
      <View className="flex-row flex-wrap items-center justify-between gap-2.5">
        <Badge tone={express ? 'ink' : 'sun'} icon={express ? 'bolt' : 'sparkle'}>
          {express ? 'Express' : t.newOne}
        </Badge>
        <Body small strong>
          {express ? t.firstGetsIt : t.answerBy(clock(offer.offers_until))}
        </Body>
      </View>
      <View>
        <Text className={`font-title text-[42px] leading-[47px] tracking-[-0.7px] ${express ? 'text-ink' : 'text-sun'}`}>
          {formatMoney(offer.pay_cents, lang, true)}
        </Text>
        <Body small>{t.perHour(perHour(offer, lang))}</Body>
      </View>
      <View className="gap-2">
        <Line icon="pin">{area}</Line>
        <Line icon="calendar">
          {capital(formatDate(offer.visit_date, lang))}, {formatArrival(offer, lang)}
        </Line>
        <Line icon="home">{t.summary(offer.clean_type, offer.bedrooms, offer.bathrooms)}</Line>
      </View>
      <ErrorText>{answer.error && errorText(answer.error, t)}</ErrorText>
      <Pair>
        <Button
          kind={express ? 'dark' : 'sun'}
          label={t.accept}
          busy={answer.isPending && answer.variables}
          disabled={answer.isPending}
          onPress={() => answer.mutate(true)}
        />
        <Button
          kind={express ? 'white' : 'clear'}
          label={t.decline}
          busy={answer.isPending && !answer.variables}
          disabled={answer.isPending}
          onPress={() => answer.mutate(false)}
        />
      </Pair>
      <Pressable
        role="button"
        onPress={props.onOpen}
        className={`min-h-[44px] items-center justify-center rounded-xl ${FOCUS}`}
      >
        <Text className={`font-bold text-[15px] underline ${express ? 'text-ink' : 'text-white'}`}>{t.seeDetails}</Text>
      </Pressable>
    </Surface>
  )
}

/** The job to think about now. `jobs` are those still to do, the soonest first. */
export function NextJob(props: { jobs: Job[]; onOpen: (id: string) => void; tone: Tone }) {
  const { lang, t } = useStrings()
  const [job] = props.jobs
  const area = useArea(job?.area_id ?? '', lang)
  if (!job) return null
  const now = props.jobs.filter((j) => isVisitDay(j))
  const pay = now.reduce((sum, j) => sum + j.pay_cents, 0)
  return (
    <Card tone={props.tone}>
      <View className="flex-row flex-wrap items-center justify-between gap-2.5">
        <View className="shrink">
          <Heading large>
            {now.length ? t.todayPlan(now.length, formatMoney(pay, lang, true)) : t.nextJob}
          </Heading>
        </View>
        {now.length === 0 && (
          <Badge tone={props.tone === 'sun' ? 'white' : 'sunSoft'}>
            {t.inDays(Math.max(0, daysUntil(job.visit_date)))}
          </Badge>
        )}
      </View>
      <Line icon="calendar">
        {capital(formatDate(job.visit_date, lang))}, {formatArrival(job, lang)}
      </Line>
      <Line icon="pin">
        {addressOf(job)}, {area}
      </Line>
      <Pair>
        <Button small kind="dark" label={t.seeJob} onPress={() => props.onOpen(job.id)} />
        <Button
          small
          kind={props.tone === 'sun' ? 'white' : 'plain'}
          icon="directions"
          label={t.directions}
          onPress={() => Linking.openURL(mapOf(job))}
        />
      </Pair>
    </Card>
  )
}

/** A job on one line, with its day as on a tear-off calendar. */
export function JobCard({ job, onOpen }: { job: Job; onOpen?: () => void }) {
  const { lang, t } = useStrings()
  const area = useArea(job.area_id, lang)
  return (
    <Pressable
      role={onOpen ? 'button' : undefined}
      disabled={!onOpen}
      onPress={onOpen}
      className={`flex-row items-center gap-3.5 rounded-3xl bg-white p-3.5 active:bg-ground ${FOCUS}`}
    >
      <View className="min-h-[64px] w-[58px] items-center justify-center rounded-[18px] bg-sky">
        <Text className="font-bold text-[13px] leading-4 text-ink">
          {capital(formatDate(job.visit_date, lang, { weekday: 'short' })).replace('.', '')}
        </Text>
        <Text className="font-bold text-[23px] leading-7 text-ink">{Number(job.visit_date.slice(8))}</Text>
      </View>
      <View className="flex-1">
        {job.status !== 'accepted' && (
          <Text className="font-bold text-sm text-muted">{t.statuses[job.status]}</Text>
        )}
        <Text className="font-bold text-base leading-5 text-ink">{area}</Text>
        <Text className="font-body text-sm text-muted">{capital(formatArrival(job, lang))}</Text>
        <Text className="font-body text-sm text-muted">
          {t.summary(job.clean_type, job.bedrooms, job.bathrooms)}
        </Text>
      </View>
      <Text className="font-bold text-base text-ink">{formatMoney(job.pay_cents, lang, true)}</Text>
    </Pressable>
  )
}

/** What an offer looks like, for someone who has not joined yet. */
export function ExampleOffer(props: { pay: number; minutes: number; area: string }) {
  const { lang, t } = useStrings()
  return (
    <Surface tone="sun" className="gap-3.5 rounded-[34px] p-6">
      <View className="flex-row items-center justify-between gap-2.5">
        <Heading>{t.newOffer}</Heading>
        <Badge tone="white">{t.example}</Badge>
      </View>
      <View>
        <Figure size={56}>{formatMoney(props.pay, lang, true)}</Figure>
        <Body strong>{t.perHour(perHour({ pay_cents: props.pay, minutes: props.minutes }, lang))}</Body>
      </View>
      <Line icon="pin">{props.area}</Line>
      <Line icon="clock">{t.about(formatHours(props.minutes, lang))}</Line>
      <Line icon="home">{t.summary('standard', 2, 1)}</Line>
      <Body small>{t.noHarm}</Body>
    </Surface>
  )
}
