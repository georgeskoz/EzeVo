import {
  APP_NAME,
  type Cleaner,
  type Job,
  type Offer,
  addDays,
  formatDate,
  formatMoney,
  formatWindow,
  today,
} from '@marketplace/core'
import {
  Account,
  Banner,
  Body,
  Button,
  Card,
  ErrorText,
  Heading,
  LanguageSwitch,
  Loading,
  Screen,
  ShortList,
  SignIn,
  api,
  errorText,
  isWeb,
  usePhoneNotifications,
  useTappedNotification,
  useUser,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { type ReactNode, useCallback } from 'react'
import { Pressable, Text, View } from 'react-native'
import {
  LIVE_JOB,
  isInPlace,
  latest,
  refreshCleaner,
  useArea,
  useCleanerQuery,
  useDaysOffQuery,
  useJobsQuery,
  useOffersQuery,
  useStrings,
} from '../data'
import type { ScreenProps } from '../navigation'
import { Payouts } from '../ui/Payouts'
import { NextJob, WeekAhead } from '../ui/Plan'

type Navigation = ScreenProps<'Home'>['navigation']

function Row(props: { title: string; note: string; strong?: boolean; onPress: () => void }) {
  return (
    <Pressable
      role="button"
      onPress={props.onPress}
      className="min-h-[56px] flex-row items-center gap-3 rounded-2xl border border-line bg-white px-[18px] py-3 active:bg-ground"
    >
      <Text className="flex-1 font-semibold text-base text-ink">{props.title}</Text>
      <Text className={`font-medium text-[15px] ${props.strong ? 'text-danger' : 'text-muted'}`}>
        {props.note}
      </Text>
    </Pressable>
  )
}

const STEPS = [
  { id: 'details', route: 'Details' },
  { id: 'identity', kinds: ['id', 'selfie'] },
  { id: 'record_check', kinds: ['record_check'] },
  { id: 'insurance', kinds: ['insurance'] },
  { id: 'profile_photo', kinds: ['profile_photo'] },
  { id: 'availability', route: 'Availability' },
] as const

const isDone = (cleaner: Cleaner, step: (typeof STEPS)[number]) => {
  if ('kinds' in step) return step.kinds.every((kind) => isInPlace(cleaner, kind))
  return step.id === 'details' ? !!cleaner.legal_name : cleaner.slots.length > 0
}

function Steps({ cleaner, navigation }: { cleaner: Cleaner; navigation: Navigation }) {
  const { t } = useStrings()
  const locked = cleaner.status !== 'draft'
  const note = (step: (typeof STEPS)[number]) => {
    if (!('kinds' in step)) return isDone(cleaner, step) ? t.done : t.toDo
    const documents = step.kinds.map((kind) => latest(cleaner, kind))
    if (documents.some((d) => d?.status === 'rejected')) return t.toFix
    if (documents.some((d) => !d)) return t.toDo
    if (!isDone(cleaner, step)) return t.expired
    if (documents.every((d) => d?.status === 'approved')) return t.approved
    return locked ? t.inReview : t.done
  }
  return (
    <View className="gap-2.5">
      {STEPS.filter((step) => !(locked && step.id === 'details')).map((step) => (
        <Row
          key={step.id}
          title={t.steps[step.id]}
          note={note(step)}
          strong={note(step) === t.toFix || note(step) === t.expired}
          onPress={() =>
            'kinds' in step
              ? navigation.navigate('Documents', { kinds: [...step.kinds] })
              : navigation.navigate(step.route)
          }
        />
      ))}
    </View>
  )
}

function Application({ cleaner, navigation }: { cleaner: Cleaner; navigation: Navigation }) {
  const { t } = useStrings()
  const send = useMutation({ mutationFn: () => api.submitApplication(), onSuccess: refreshCleaner })
  const done = STEPS.filter((step) => isDone(cleaner, step)).length
  return (
    <>
      <Banner title={t.getReady}>
        <Body>{t.stepsDone(done, STEPS.length)}</Body>
      </Banner>
      {cleaner.decision_note && (
        <Card>
          <Body>{t.sentBack}</Body>
          <Body>“{cleaner.decision_note}”</Body>
        </Card>
      )}
      <Steps cleaner={cleaner} navigation={navigation} />
      <Body muted>{t.recordNote}</Body>
      <Body muted>{t.notYet}</Body>
      <ErrorText>{send.error && errorText(send.error, t)}</ErrorText>
      <Button
        label={t.send}
        busy={send.isPending}
        disabled={done < STEPS.length}
        onPress={() => send.mutate()}
      />
      {done < STEPS.length && <Body muted>{t.sendAfter}</Body>}
    </>
  )
}

function WorkCard(props: { work: Offer | Job; label?: string; onPress: () => void }) {
  const { lang, t } = useStrings()
  const { work } = props
  const area = useArea(work.area_id, lang)
  return (
    <Pressable
      role="button"
      onPress={props.onPress}
      className="gap-1 rounded-2xl border border-line bg-white p-[18px] active:bg-ground"
    >
      {props.label && <Text className="font-semibold text-[15px] text-brand">{props.label}</Text>}
      <View className="flex-row justify-between gap-3">
        <View className="flex-1">
          <Heading>{area}</Heading>
        </View>
        <Heading>{formatMoney(work.pay_cents, lang, true)}</Heading>
      </View>
      <Body>{t.summary(work.clean_type, work.bedrooms, work.bathrooms)}</Body>
      <Body muted>
        {formatDate(work.visit_date, lang)}, {formatWindow(work.window_start, lang)}
      </Body>
    </Pressable>
  )
}

function Work({ cleaner, navigation }: { cleaner: Cleaner; navigation: Navigation }) {
  const { lang, t } = useStrings()
  const offers = useOffersQuery(cleaner.status === 'approved')
  const jobs = useJobsQuery()
  const daysOff = useDaysOffQuery().data ?? []
  const problem = offers.error ?? jobs.error
  const open = (screen: 'Offer' | 'Job', id: string) => navigation.navigate(screen, { id })
  const coming = jobs.data?.filter((j) => LIVE_JOB.includes(j.status)) ?? []
  const earlier = jobs.data?.filter((j) => !LIVE_JOB.includes(j.status)).reverse() ?? []
  const insuranceEnd = cleaner.documents.find(
    (d) => d.kind === 'insurance' && d.status === 'approved',
  )?.expires_on
  usePhoneNotifications('cleaner', true)
  useTappedNotification(
    useCallback(
      async (id: string) => {
        const mine = (await api.getJobs()).some((j) => j.id === id)
        navigation.navigate(mine ? 'Job' : 'Offer', { id })
      },
      [navigation],
    ),
  )
  const replaced = latest(cleaner, 'insurance')?.status === 'pending'

  return (
    <>
      <Text role="heading" aria-level={1} className="font-display text-[26px] text-ink">
        {t.hello(cleaner.display_name ?? '')}
      </Text>
      {cleaner.status === 'paused' && (
        <Banner title={t.paused} quiet>
          <Body>{t.pausedText}</Body>
          {cleaner.decision_note && <Body>“{cleaner.decision_note}”</Body>}
        </Banner>
      )}
      {cleaner.status === 'approved' && <Payouts onlyWhenMissing />}
      {insuranceEnd && insuranceEnd <= addDays(today(), 30) && !replaced && (
        <Banner title={t.steps.insurance}>
          <Body>{t.insuranceEnds(formatDate(insuranceEnd, lang))}</Body>
        </Banner>
      )}
      <ErrorText>{problem && errorText(problem, t)}</ErrorText>
      <NextJob jobs={coming} onOpen={(id) => open('Job', id)} />
      <WeekAhead jobs={coming} daysOff={daysOff} />
      <Columns
        main={
          <>
            {cleaner.status === 'approved' && (
              <View className="gap-3">
                <Heading>{t.newOffers}</Heading>
                {offers.data?.length === 0 && <Body muted>{t.noOffers}</Body>}
                {offers.data?.map((o) => (
                  <WorkCard key={o.booking_id} work={o} onPress={() => open('Offer', o.booking_id)} />
                ))}
              </View>
            )}
            <View className="gap-3">
              <Heading>{t.yourJobs}</Heading>
              {jobs.data && coming.length === 0 && <Body muted>{t.noJobs}</Body>}
              {coming.map((j) => (
                <WorkCard
                  key={j.id}
                  work={j}
                  label={t.statuses[j.status]}
                  onPress={() => open('Job', j.id)}
                />
              ))}
            </View>
            {earlier.length > 0 && (
              <View className="gap-3">
                <Heading>{t.earlierJobs}</Heading>
                <ShortList items={earlier} first={3}>
                  {(j) => (
                    <WorkCard
                      key={j.id}
                      work={j}
                      label={t.statuses[j.status]}
                      onPress={() => open('Job', j.id)}
                    />
                  )}
                </ShortList>
              </View>
            )}
          </>
        }
        side={
          <>
            <View className="gap-3">
              <Heading>{t.account}</Heading>
              <Row
                title={t.daysOff}
                note={t.daysOffNote(daysOff.length)}
                onPress={() => navigation.navigate('DaysOff')}
              />
              <Row title={t.earnings} note="" onPress={() => navigation.navigate('Earnings')} />
              <Steps cleaner={cleaner} navigation={navigation} />
            </View>
          </>
        }
      />
    </>
  )
}

/** Side by side on a computer. On a phone, the side comes last. */
function Columns(props: { main: ReactNode; side: ReactNode }) {
  return (
    <View className="gap-6 web:lg:flex-row web:lg:gap-10">
      <View className="gap-6 web:lg:min-w-0 web:lg:flex-1">{props.main}</View>
      <View className="gap-6 web:lg:w-[380px]">{props.side}</View>
    </View>
  )
}

function HowItWorks() {
  const { t } = useStrings()
  return (
    <View className="gap-2.5">
      <Heading>{t.howItWorks}</Heading>
      {t.howSteps.map((text, i) => (
        <View key={text} className="flex-row gap-3">
          <View className="h-7 w-7 items-center justify-center rounded-full bg-brand-soft">
            <Text className="font-bold text-[15px] text-brand">{i + 1}</Text>
          </View>
          <View className="flex-1">
            <Body>{text}</Body>
          </View>
        </View>
      ))}
    </View>
  )
}

function WhatYouNeed() {
  const { t } = useStrings()
  return (
    <View className="gap-2.5">
      <Heading>{t.whatYouNeed}</Heading>
      {STEPS.map((step) => (
        <Body key={step.id}>• {t.steps[step.id]}</Body>
      ))}
      <Body muted>{t.whatYouNeedText}</Body>
      <Body muted>{t.recordNote}</Body>
    </View>
  )
}

function Frame({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <Screen wide={wide}>
      {/* The website has these in its menu. */}
      {!isWeb && (
        <View className="flex-row items-center justify-between">
          <Text className="font-display text-2xl text-brand">{APP_NAME} Pro</Text>
          <LanguageSwitch />
        </View>
      )}
      {children}
    </Screen>
  )
}

export function HomeScreen({ navigation }: ScreenProps<'Home'>) {
  const { t } = useStrings()
  const user = useUser()
  const cleaner = useCleanerQuery(user)

  if (user === undefined || (user && !cleaner.data)) {
    return <Loading failed={cleaner.isError} onRetry={cleaner.refetch} />
  }
  if (!user || !cleaner.data) {
    return (
      <Frame wide>
        <Columns
          main={
            <>
              <Banner title={t.title}>
                <Body>{t.intro}</Body>
              </Banner>
              <SignIn />
              <Button kind="plain" label={t.help} onPress={() => navigation.navigate('Help')} />
            </>
          }
          side={
            <>
              <HowItWorks />
              {isWeb && <WhatYouNeed />}
            </>
          }
        />
      </Frame>
    )
  }
  const { status, decision_note } = cleaner.data
  return (
    <Frame wide={status === 'approved' || status === 'paused'}>
      {status === 'draft' && <Application cleaner={cleaner.data} navigation={navigation} />}
      {status === 'submitted' && (
        <>
          <Banner title={t.submitted}>
            <Body>{t.submittedText}</Body>
          </Banner>
          <Steps cleaner={cleaner.data} navigation={navigation} />
        </>
      )}
      {status === 'rejected' && (
        <Banner title={t.rejected} quiet>
          <Body>{decision_note}</Body>
        </Banner>
      )}
      {(status === 'approved' || status === 'paused') && (
        <Work cleaner={cleaner.data} navigation={navigation} />
      )}
      <Button kind="plain" label={t.help} onPress={() => navigation.navigate('Help')} />
      <Account email={user.email} app="cleaner" />
    </Frame>
  )
}
