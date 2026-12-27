import {
  type Cleaner,
  type Job,
  type Offer,
  formatDate,
  formatMoney,
  formatWindow,
} from '@marketplace/core'
import {
  Account,
  Banner,
  Body,
  Button,
  Card,
  ErrorText,
  FOCUS,
  Heading,
  LanguageSwitch,
  Loading,
  Logo,
  Screen,
  ShortList,
  api,
  errorText,
  isWeb,
  usePhoneNotifications,
  useTappedNotification,
  useUser,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { type ComponentProps, useCallback } from 'react'
import { Pressable, Text, View } from 'react-native'
import {
  LIVE_JOB,
  refreshCleaner,
  useAnswer,
  useArea,
  useCleanerQuery,
  useJobsQuery,
  useOffersQuery,
  useStrings,
} from '../data'
import type { ScreenProps } from '../navigation'
import { STEPS, type StepId, isDone, missingSteps } from '../steps'
import { PapersToReplace } from '../ui/Papers'
import { Payouts } from '../ui/Payouts'
import { NextJob } from '../ui/Plan'
import { Rows } from '../ui/Rows'
import { Tabs } from '../ui/Tabs'

type Navigation = ScreenProps<'Home'>['navigation']
type ScreenProperties = ComponentProps<typeof Screen>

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

function Frame({
  children,
  ...screen
}: Pick<ScreenProperties, 'children' | 'wide' | 'footer' | 'tabs'>) {
  return (
    <Screen {...screen}>
      {/* The website has these in its menu. */}
      {!isWeb && (
        <View className="flex-row items-center justify-between">
          <Logo pro />
          <LanguageSwitch />
        </View>
      )}
      {children}
    </Screen>
  )
}

/** The page before signing in: what this is, and what to have ready. */
function Welcome({ navigation }: { navigation: Navigation }) {
  const { t } = useStrings()
  return (
    <Frame
      footer={
        <>
          <Button label={t.start} onPress={() => navigation.navigate('SignIn')} />
          <Button
            kind="plain"
            label={t.haveAccount}
            onPress={() => navigation.navigate('SignIn', { returning: true })}
          />
        </>
      }
    >
      <Banner title={t.title}>
        <Body>{t.intro}</Body>
      </Banner>
      <View className="gap-3">
        <Heading>{t.haveReady}</Heading>
        {t.haveReadyList.map((text) => (
          <View key={text} className="flex-row gap-3">
            <View className="h-6 w-6 items-center justify-center rounded-full bg-brand-soft">
              <View className="-mt-0.5 h-3 w-1.5 rotate-45 border-b-2 border-r-2 border-brand" />
            </View>
            <View className="flex-1">
              <Body>{text}</Body>
            </View>
          </View>
        ))}
        <Body muted>{t.haveReadyHelp}</Body>
      </View>
      {isWeb && <HowItWorks />}
      <Button kind="plain" label={t.help} onPress={() => navigation.navigate('Help')} />
    </Frame>
  )
}

/** The application so far, with one button for whatever comes next. */
function Application(props: { cleaner: Cleaner; email: string; navigation: Navigation }) {
  const { t } = useStrings()
  const { cleaner, email, navigation } = props
  const send = useMutation({ mutationFn: () => api.submitApplication(), onSuccess: refreshCleaner })
  const missing = missingSteps(cleaner)
  const [next] = missing
  const done = STEPS.length - missing.length
  const isRefused = (id: StepId) =>
    cleaner.documents.find((d) => d.kind === id)?.status === 'rejected'
  return (
    <Frame
      footer={
        <>
          <ErrorText>{send.error && errorText(send.error, t)}</ErrorText>
          {next ? (
            <Button
              label={t.goOnWith(t.rows[next])}
              onPress={() => navigation.navigate('Step', { step: next })}
            />
          ) : (
            <Button label={t.send} busy={send.isPending} onPress={() => send.mutate()} />
          )}
        </>
      }
    >
      <Banner title={done === 0 ? t.getReady : next ? t.almost : t.readyToSend}>
        <Body>{t.stepsDone(done, STEPS.length)}</Body>
        <Body>{next ? t.comeBackLater : t.tapToChange}</Body>
      </Banner>
      {cleaner.decision_note && (
        <Card>
          <Body>{t.sentBack}</Body>
          <Body>“{cleaner.decision_note}”</Body>
        </Card>
      )}
      <Rows
        items={[
          ...STEPS.map(({ id }) => ({
            title: t.rows[id],
            note: isDone(cleaner, id) ? t.done : isRefused(id) ? t.toFix : t.toAdd,
            strong: !isDone(cleaner, id) && done > 0,
            onPress: () => navigation.navigate('Step', { step: id, fix: true }),
          })),
          {
            title: t.rows.hst,
            note: isDone(cleaner, 'hst') ? t.done : t.optional,
            onPress: () => navigation.navigate('Step', { step: 'hst', fix: true }),
          },
        ]}
      />
      <Body muted>{t.notYet}</Body>
      <Button kind="plain" label={t.help} onPress={() => navigation.navigate('Help')} />
      <Account email={email} app="cleaner" />
    </Frame>
  )
}

/** After sending: what we do, and how far that is. */
function Waiting(props: { cleaner: Cleaner; email: string; navigation: Navigation }) {
  const { t } = useStrings()
  const { cleaner, email, navigation } = props
  const checked = STEPS.filter((s) => s.part === 2).every(
    ({ id }) => cleaner.documents.find((d) => d.kind === id)?.status === 'approved',
  )
  const line = [
    { label: t.waiting.received, done: true },
    { label: t.waiting.documents, done: checked },
    { label: t.waiting.references, done: cleaner.references_checked },
    { label: t.waiting.call, done: cleaner.call_done },
    { label: t.waiting.offers, done: false },
  ]
  return (
    <Frame>
      <Banner title={t.submitted}>
        <Body>{t.submittedText}</Body>
      </Banner>
      <PapersToReplace cleaner={cleaner} />
      <View>
        {line.map(({ label, done }, i) => (
          <View key={label} className="flex-row gap-3.5">
            <View className="items-center">
              <View
                className={`h-7 w-7 items-center justify-center rounded-full border-2 ${done ? 'border-brand bg-brand' : 'border-field bg-white'}`}
              >
                {done && (
                  <View className="-mt-0.5 h-3 w-1.5 rotate-45 border-b-2 border-r-2 border-white" />
                )}
              </View>
              {i < line.length - 1 && (
                <View className={`h-6 w-0.5 ${done ? 'bg-brand' : 'bg-line'}`} />
              )}
            </View>
            <Text className="flex-1 font-semibold text-base leading-7 text-ink">
              {label}
              {done && <Text className="font-body text-muted">{`  ${t.done}`}</Text>}
            </Text>
          </View>
        ))}
      </View>
      <Rows
        items={[
          { title: t.myDocuments, onPress: () => navigation.navigate('MyDocuments') },
          { title: t.availability, onPress: () => navigation.navigate('Availability') },
          { title: t.help, onPress: () => navigation.navigate('Help') },
        ]}
      />
      <Account email={email} app="cleaner" />
    </Frame>
  )
}

/** The place, the pay, the size and the time of a job or an offer. */
function Summary({ work, light }: { work: Offer | Job; light?: boolean }) {
  const { lang, t } = useStrings()
  const area = useArea(work.area_id, lang)
  const color = light ? 'text-white' : 'text-ink'
  return (
    <>
      <View className="flex-row justify-between gap-3">
        <Text className={`flex-1 font-title text-lg ${color}`}>{area}</Text>
        <Text className={`font-title text-lg ${light ? 'text-sun' : 'text-ink'}`}>
          {formatMoney(work.pay_cents, lang, true)}
        </Text>
      </View>
      <Text className={`font-body text-base ${color}`}>
        {t.summary(work.clean_type, work.bedrooms, work.bathrooms)}
      </Text>
      <Text className={`font-body text-base ${light ? 'text-white' : 'text-muted'}`}>
        {formatDate(work.visit_date, lang)}, {formatWindow(work.window_start, lang)}
      </Text>
    </>
  )
}

function OfferCard({ offer, navigation }: { offer: Offer; navigation: Navigation }) {
  const { t } = useStrings()
  const id = offer.booking_id
  const answer = useAnswer(id, (accepted) => accepted && navigation.navigate('Job', { id }))
  return (
    <View className="gap-3 rounded-[20px] bg-ink p-5">
      <Pressable
        role="button"
        onPress={() => navigation.navigate('Offer', { id })}
        className={`gap-1 rounded-lg ${FOCUS}`}
      >
        <Summary work={offer} light />
        <Text className="pt-1 font-semibold text-[15px] text-sun underline">{t.seeDetails}</Text>
      </Pressable>
      {answer.error && (
        <Text role="alert" className="font-medium text-[15px] text-white">
          {errorText(answer.error, t)}
        </Text>
      )}
      <View className="flex-row gap-3">
        <View className="flex-1">
          <Button
            kind="sun"
            label={t.accept}
            busy={answer.isPending && answer.variables}
            disabled={answer.isPending}
            onPress={() => answer.mutate(true)}
          />
        </View>
        <View className="flex-1">
          <Button
            kind="plain"
            label={t.decline}
            busy={answer.isPending && !answer.variables}
            disabled={answer.isPending}
            onPress={() => answer.mutate(false)}
          />
        </View>
      </View>
    </View>
  )
}

function JobCard({ job, navigation }: { job: Job; navigation: Navigation }) {
  const { t } = useStrings()
  return (
    <Pressable
      role="button"
      onPress={() => navigation.navigate('Job', { id: job.id })}
      className={`gap-1 rounded-2xl border border-line bg-white p-[18px] active:bg-ground ${FOCUS}`}
    >
      {job.status !== 'accepted' && (
        <Text className="font-semibold text-[15px] text-brand">{t.statuses[job.status]}</Text>
      )}
      <Summary work={job} />
    </Pressable>
  )
}

/** The jobs page of an approved cleaner: offers to answer, then what is coming. */
function Work({ cleaner, navigation }: { cleaner: Cleaner; navigation: Navigation }) {
  const { t } = useStrings()
  const offers = useOffersQuery(cleaner.status === 'approved')
  const jobs = useJobsQuery()
  const problem = offers.error ?? jobs.error
  const coming = jobs.data?.filter((j) => LIVE_JOB.includes(j.status)) ?? []
  const earlier = jobs.data?.filter((j) => !LIVE_JOB.includes(j.status)).reverse() ?? []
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
  return (
    <Frame tabs={<Tabs />}>
      <Text role="heading" aria-level={1} className="font-display text-[27px] text-ink">
        {t.hello(cleaner.display_name ?? '')}
      </Text>
      {cleaner.status === 'paused' && (
        <Banner title={t.paused} quiet>
          <Body>{t.pausedText}</Body>
          {cleaner.decision_note && <Body>“{cleaner.decision_note}”</Body>}
        </Banner>
      )}
      <PapersToReplace cleaner={cleaner} />
      {cleaner.status === 'approved' && <Payouts onlyWhenMissing />}
      <ErrorText>{problem && errorText(problem, t)}</ErrorText>
      {cleaner.status === 'approved' && (
        <View className="gap-3">
          <Heading>{t.newOffers}</Heading>
          {offers.data?.length === 0 && <Body muted>{t.noOffers}</Body>}
          {offers.data?.map((o) => (
            <OfferCard key={o.booking_id} offer={o} navigation={navigation} />
          ))}
          {!!offers.data?.length && <Body muted>{t.noHarm}</Body>}
        </View>
      )}
      <NextJob jobs={coming} onOpen={(id) => navigation.navigate('Job', { id })} />
      {jobs.data && coming.length === 0 && (
        <View className="gap-3">
          <Heading>{t.comingUp}</Heading>
          <Body muted>{t.noJobs}</Body>
        </View>
      )}
      {coming.length > 1 && (
        <View className="gap-3">
          <Heading>{t.comingUp}</Heading>
          {coming.slice(1).map((j) => (
            <JobCard key={j.id} job={j} navigation={navigation} />
          ))}
        </View>
      )}
      {earlier.length > 0 && (
        <View className="gap-3">
          <Heading>{t.earlierJobs}</Heading>
          <ShortList items={earlier} first={1}>
            {(j) => <JobCard key={j.id} job={j} navigation={navigation} />}
          </ShortList>
        </View>
      )}
    </Frame>
  )
}

export function HomeScreen({ navigation }: ScreenProps<'Home'>) {
  const { t } = useStrings()
  const user = useUser()
  const cleaner = useCleanerQuery(user)

  if (user === undefined || (user && !cleaner.data)) {
    return <Loading failed={cleaner.isError} onRetry={cleaner.refetch} />
  }
  if (!user || !cleaner.data) return <Welcome navigation={navigation} />

  const props = { cleaner: cleaner.data, email: user.email, navigation }
  switch (cleaner.data.status) {
    case 'draft':
      return <Application {...props} />
    case 'submitted':
      return <Waiting {...props} />
    case 'rejected':
      return (
        <Frame>
          <Banner title={t.rejected} quiet>
            <Body>{cleaner.data.decision_note}</Body>
          </Banner>
          <Button kind="plain" label={t.help} onPress={() => navigation.navigate('Help')} />
          <Account email={user.email} app="cleaner" />
        </Frame>
      )
    default:
      return <Work {...props} />
  }
}
