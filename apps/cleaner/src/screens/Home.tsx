import { type Cleaner, type CleanerStatus, daysUntil } from '@marketplace/core'
import {
  Account,
  Avatar,
  Badge,
  Body,
  Button,
  Card,
  Columns,
  ErrorText,
  Heading,
  HomeBar,
  House,
  type IconName,
  List,
  type ListItem,
  Loading,
  Logo,
  Progress,
  Screen,
  ShortList,
  TaskMark,
  Title,
  api,
  errorText,
  useCatalogue,
  usePhoneNotifications,
  useRoomy,
  useTappedNotification,
  useTerms,
  useUser,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useCallback } from 'react'
import { View } from 'react-native'
import {
  LIVE_JOB,
  refreshCleaner,
  useCleanerQuery,
  useIncome,
  useOffersQuery,
  useStrings,
} from '../data'
import type { ScreenProps } from '../navigation'
import { STEPS, type StepId, isDone, missingSteps } from '../steps'
import { PAPER_ICONS, PapersToReplace } from '../ui/Papers'
import { Payouts } from '../ui/Payouts'
import { Tabs } from '../ui/Tabs'
import { WeekGoal } from '../ui/Weeks'
import { JobCard, NextJob, OfferCard } from '../ui/WorkCards'
import { Welcome } from './Welcome'

type Navigation = ScreenProps<'Home'>['navigation']
interface Props {
  cleaner: Cleaner
  email: string
  navigation: Navigation
}

/** The colour of the top of this page, which the website's menu shares. */
export const homeTone = (status?: CleanerStatus) =>
  status === 'rejected' || status === 'paused' ? 'quiet' : 'ink'

const TOP = <HomeBar logo={<Logo />} />

const ICONS: Record<StepId, IconName> = {
  ...PAPER_ICONS,
  name: 'user',
  contact: 'phone',
  references: 'chat',
  areas: 'pin',
  hours: 'clock',
  kit: 'spray',
  hst: 'tag',
}

/** The application so far, with one button for whatever comes next. */
function Application({ cleaner, email, navigation }: Props) {
  const { t } = useStrings()
  const catalogue = useCatalogue()
  const inQuebec = catalogue.areas.some(
    (a) =>
      cleaner.areas.includes(a.id) &&
      catalogue.cities.find((c) => c.id === a.city_id)?.province === 'QC',
  )
  const terms = useTerms(useUser(), inQuebec)
  const send = useMutation({
    mutationFn: async () => {
      await terms.accept()
      await api.submitApplication()
    },
    onSuccess: refreshCleaner,
  })
  const missing = missingSteps(cleaner)
  const [next] = missing
  const done = STEPS.length - missing.length
  const isRefused = (id: StepId) =>
    cleaner.documents.find((d) => d.kind === id)?.status === 'rejected'
  return (
    <Screen
      hero={{
        tone: 'ink',
        top: TOP,
        children: (
          <>
            <View className="flex-row items-end gap-3">
              <View className="flex-1 gap-1.5 pb-1">
                <Title>{done === 0 ? t.getReady : next ? t.almost : t.readyToSend}</Title>
                <Body strong>{t.stepsDone(done, STEPS.length)}</Body>
              </View>
              <House
                lit={next ? Math.floor((done / STEPS.length) * 5) : 5}
                width={110}
                off="#7486A5"
                sparks="#FFD24A"
              />
            </View>
            <Progress label={t.stepsDone(done, STEPS.length)} value={done} max={STEPS.length} />
            <Body muted>{next ? t.comeBackLater : t.tapToChange}</Body>
          </>
        ),
      }}
      footer={
        <>
          <ErrorText>{send.error && errorText(send.error, t)}</ErrorText>
          {next ? (
            <Button
              label={t.goOnWith(t.rows[next])}
              onPress={() => navigation.navigate('Step', { step: next })}
            />
          ) : (
            <Button label={t.send} busy={send.isPending} disabled={terms.waiting} onPress={() => send.mutate()} />
          )}
        </>
      }
    >
      {cleaner.decision_note && (
        <Card tone="sunSoft">
          <Body>{t.sentBack}</Body>
          <Body strong>“{cleaner.decision_note}”</Body>
        </Card>
      )}
      <List
        items={[
          ...STEPS.map(
            ({ id }): ListItem => ({
              icon: ICONS[id],
              title: t.rows[id],
              note: isDone(cleaner, id) ? t.done : isRefused(id) ? t.toFix : t.toAdd,
              look: isDone(cleaner, id) ? 'done' : done > 0 ? 'todo' : undefined,
              onPress: () => navigation.navigate('Step', { step: id, fix: true }),
            }),
          ),
          {
            icon: ICONS.hst,
            title: t.rows.hst,
            note: isDone(cleaner, 'hst') ? t.done : t.optional,
            look: isDone(cleaner, 'hst') ? 'done' : undefined,
            onPress: () => navigation.navigate('Step', { step: 'hst', fix: true }),
          },
        ]}
      />
      {!next && terms.card}
      <Body muted small>
        {t.notYet}
      </Body>
      <Button small kind="quiet" icon="help" label={t.help} onPress={() => navigation.navigate('Help')} />
      <Account email={email} app="cleaner" />
    </Screen>
  )
}

/** After sending: what we do, and how far that is. */
function Waiting({ cleaner, email, navigation }: Props) {
  const { t } = useStrings()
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
    <Screen
      hero={{
        tone: 'ink',
        top: TOP,
        children: (
          <>
            <Title>{t.submitted}</Title>
            <Body muted>{t.submittedText}</Body>
          </>
        ),
      }}
    >
      <PapersToReplace cleaner={cleaner} />
      <Card>
        {line.map(({ label, done }) => (
          <View key={label} className="min-h-[34px] flex-row items-center gap-3.5">
            <TaskMark round on={done} />
            <View className="flex-1">
              <Body strong={done}>{label}</Body>
            </View>
            {done && <Badge tone="mint">{t.done}</Badge>}
          </View>
        ))}
      </Card>
      <List
        items={[
          {
            icon: 'file',
            title: t.myDocuments,
            onPress: () => navigation.navigate('MyDocuments'),
          },
          {
            icon: 'pin',
            title: t.availability,
            onPress: () => navigation.navigate('Availability'),
          },
          { icon: 'help', title: t.help, onPress: () => navigation.navigate('Help') },
        ]}
      />
      <Account email={email} app="cleaner" />
    </Screen>
  )
}

function Rejected({ cleaner, email, navigation }: Props) {
  const { t } = useStrings()
  return (
    <Screen hero={{ tone: 'quiet', top: TOP, children: <Title>{t.rejected}</Title> }}>
      {cleaner.decision_note && (
        <Card>
          <Body muted small>
            {t.noteToYou}
          </Body>
          <Body strong>{cleaner.decision_note}</Body>
        </Card>
      )}
      <List
        items={[{ icon: 'help', title: t.help, onPress: () => navigation.navigate('Help') }]}
      />
      <Account email={email} app="cleaner" />
    </Screen>
  )
}

/** The jobs page of an approved cleaner: offers to answer, then what is coming. */
function Work({ cleaner, navigation }: Props) {
  const { t } = useStrings()
  const roomy = useRoomy()
  const approved = cleaner.status === 'approved'
  const offers = useOffersQuery(approved)
  const { jobs, list } = useIncome()
  const problem = offers.error ?? jobs.error
  const coming = jobs.data?.filter((j) => LIVE_JOB.includes(j.status)) ?? []
  const earlier = jobs.data?.filter((j) => !LIVE_JOB.includes(j.status)).reverse() ?? []
  const [first] = coming
  const name = cleaner.display_name ?? ''
  const openJob = (id: string) => navigation.navigate('Job', { id })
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
  const next = <NextJob tone={roomy ? 'white' : 'sun'} jobs={coming} onOpen={openJob} />

  return (
    <Screen
      wide
      tabs={<Tabs />}
      hero={{
        tone: homeTone(cleaner.status),
        top: TOP,
        children: (
          <>
            <View className="flex-row items-center gap-3.5">
              <Avatar name={name} size={roomy ? 88 : 58} />
              <View className="flex-1">
                <Title>{t.hello(name)}</Title>
                {offers.data?.some((o) => o.express) ? (
                  <Body>{t.expressWaiting}</Body>
                ) : (
                  approved &&
                  first && (
                    <Body>{t.nextIs(t.inDays(Math.max(0, daysUntil(first.visit_date))))}</Body>
                  )
                )}
              </View>
            </View>
            {!approved && (
              <View className="gap-1">
                <Heading>{t.paused}</Heading>
                <Body>{t.pausedText}</Body>
              </View>
            )}
          </>
        ),
      }}
    >
      {!approved && cleaner.decision_note && (
        <Card>
          <Body muted small>
            {t.noteToYou}
          </Body>
          <Body strong>“{cleaner.decision_note}”</Body>
        </Card>
      )}
      <PapersToReplace cleaner={cleaner} />
      <Columns
        main={
          <>
            {approved && <Payouts onlyWhenMissing />}
            <ErrorText>{problem && errorText(problem, t)}</ErrorText>
            {approved && (
              <View className="gap-3">
                <Heading large>{t.newOffers}</Heading>
                {offers.data?.length === 0 && <Body muted>{t.noOffers}</Body>}
                {!cleaner.takes_express && (
                  <Button
                    small
                    kind="express"
                    icon="bolt"
                    label={t.wantExpress}
                    onPress={() => navigation.navigate('Me')}
                  />
                )}
                {offers.data?.map((o) => (
                  <OfferCard
                    key={o.booking_id}
                    offer={o}
                    onOpen={() => navigation.navigate('Offer', { id: o.booking_id })}
                    onAccepted={() => openJob(o.booking_id)}
                    onGone={() => navigation.navigate('Offer', { id: o.booking_id, taken: true })}
                  />
                ))}
                {!!offers.data?.length && (
                  <Body muted small center>
                    {t.noHarm}
                  </Body>
                )}
              </View>
            )}
            {!roomy && next}
            {jobs.data && coming.length === 0 && (
              <View className="gap-2.5">
                <Heading>{t.comingUp}</Heading>
                <Body muted>{t.noJobs}</Body>
              </View>
            )}
            {coming.length > 1 && (
              <View className="gap-2.5">
                <Heading>{t.comingUp}</Heading>
                {coming.slice(1).map((j) => (
                  <JobCard key={j.id} job={j} onOpen={() => openJob(j.id)} />
                ))}
              </View>
            )}
            {earlier.length > 0 && (
              <View className="gap-2.5">
                <Heading>{t.earlierJobs}</Heading>
                <ShortList items={earlier} first={1}>
                  {(j) => <JobCard key={j.id} job={j} onOpen={() => openJob(j.id)} />}
                </ShortList>
              </View>
            )}
          </>
        }
        side={
          roomy && (
            <>
              {next}
              <WeekGoal income={list} />
            </>
          )
        }
      />
    </Screen>
  )
}

export function HomeScreen({ navigation }: ScreenProps<'Home'>) {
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
      return <Rejected {...props} />
    default:
      return <Work {...props} />
  }
}
