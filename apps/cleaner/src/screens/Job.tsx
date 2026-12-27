import {
  type BookingStatus,
  type Job,
  type Photo,
  type Task,
  formatDate,
  formatMoney,
  formatWindow,
  today,
  visitTimes,
} from '@marketplace/core'
import {
  Badge,
  Body,
  Button,
  Card,
  ChatButton,
  Check,
  ErrorText,
  Fact,
  Figure,
  Heading,
  type IconName,
  K,
  List,
  type ListItem,
  Note,
  PhotoPicker,
  Progress,
  Reviews,
  Rule,
  Screen,
  Star,
  StoredPhoto,
  Tile,
  type Tone,
  addToCalendar,
  api,
  capital,
  errorText,
  isDemo,
  queryClient,
  visitHero,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { Linking, View } from 'react-native'
import { LIVE_JOB, addressOf, mapOf, refreshWork, useArea, useJobPayments, useStrings } from '../data'
import type { ProblemKind, ScreenProps } from '../navigation'
import { SharePosition } from '../ui/SharePosition'
import { WithJob } from '../ui/WithJob'
import { PayDetails, WorkDetails } from '../ui/WorkDetails'

/** Where to go, whom to call, and how to get in. */
function Access({ job }: { job: Job }) {
  const { t } = useStrings()
  const usesCode = job.access_method === 'lockbox' || job.access_method === 'door_code'
  return (
    <Card>
      <View className="flex-row items-center gap-3">
        <Tile name="pin" bg={K.sun} color={K.ink} />
        <View className="flex-1">
          <Heading>{addressOf(job)}</Heading>
          <Body muted>{job.postal_code}</Body>
        </View>
      </View>
      <Button
        small
        kind="dark"
        icon="directions"
        label={t.directions}
        onPress={() => Linking.openURL(mapOf(job))}
      />
      {job.contact_phone && (
        <Button
          small
          kind="plain"
          icon="phone"
          label={t.callCustomer(job.contact_name)}
          onPress={() => Linking.openURL(`tel:${job.contact_phone}`)}
        />
      )}
      <Rule />
      {usesCode ? (
        <Fact icon="key" label={`${t.gettingIn}: ${t.accessMethods[job.access_method]}`}>
          {job.access_code ? t.accessCode(job.access_code) : t.codeLater}
        </Fact>
      ) : (
        <Fact icon="key" label={t.gettingIn}>
          {t.accessMethods[job.access_method]}
        </Fact>
      )}
      {job.notes && (
        <Fact icon="file" label={t.notes}>
          {job.notes}
        </Fact>
      )}
      {job.photo_paths.length > 0 && (
        <View className="gap-2.5">
          <Heading>{t.photosOfHome}</Heading>
          <View className="flex-row flex-wrap gap-2.5">
            {job.photo_paths.map((path, i) => (
              <StoredPhoto
                key={path}
                bucket="booking-photos"
                path={path}
                label={t.photo(i + 1)}
                className="h-24 w-24 rounded-[22px]"
              />
            ))}
          </View>
        </View>
      )}
    </Card>
  )
}

/** Where a new price stands, once the cleaner has sent one. */
function NewPrice({ job }: { job: Job }) {
  const { lang, t } = useStrings()
  if (!job.price_request) return null
  const extra = formatMoney(job.price_request.extra_cents, lang)
  const text = {
    pending: t.priceWaiting(extra),
    approved: t.priceApproved(extra),
    declined: t.priceDeclined,
  }[job.price_request.status]
  return (
    <Note icon="tag" tone="sunSoft">
      <Body strong>{text}</Body>
    </Note>
  )
}

function Tasks({ job }: { job: Job }) {
  const { t } = useStrings()
  const tick = useMutation({
    mutationFn: ({ task, done }: { task: Task; done: boolean }) => api.setTask(job.id, task, done),
    // Ticks show at once, and go back if the server says no.
    onMutate: ({ task, done }) =>
      queryClient.setQueryData<Job[]>(['jobs'], (jobs) =>
        jobs?.map((j) =>
          j.id === job.id
            ? { ...j, tasks_done: j.tasks_done.filter((x) => x !== task).concat(done ? task : []) }
            : j,
        ),
      ),
    onError: refreshWork,
  })
  return (
    <Card>
      <Heading>{t.whatToDo}</Heading>
      <Progress
        label={t.progress(job.tasks_done.length, job.tasks.length)}
        value={job.tasks_done.length}
        max={job.tasks.length}
      />
      <View>
      {job.tasks.map((task) => (
        <Check
          key={task}
          label={t.tasks[task]}
          star={job.focus.includes(task) && <Star size={20} color={K.ink} />}
          checked={job.tasks_done.includes(task)}
          onChange={(done) => tick.mutate({ task, done })}
        />
      ))}
      </View>
      <ErrorText>{tick.error && errorText(tick.error, t)}</ErrorText>
    </Card>
  )
}

const TONES: Partial<Record<BookingStatus, Tone>> = {
  on_the_way: 'sun',
  arrived: 'sun',
  finished: 'sun',
  cancelled: 'quiet',
}

/** What the coloured top says, under the name of the step. */
function State({ job }: { job: Job }) {
  const { lang, t } = useStrings()
  switch (job.status) {
    case 'accepted':
      return (
        <Body strong>
          {capital(formatDate(job.visit_date, lang))}, {formatWindow(job.window_start, lang)}
        </Body>
      )
    case 'arrived':
      return <Body>{t.checkHome}</Body>
    case 'in_progress':
      return <Body>{t.progress(job.tasks_done.length, job.tasks.length)}</Body>
    case 'finished':
      return <Body>{t.finishedText}</Body>
    case 'cancelled':
      return job.cancellation_fee_cents ? (
        <Body>{t.cancelledShare(formatMoney(job.late_cancel_cleaner_share_cents, lang))}</Body>
      ) : null
    default:
      return null
  }
}

function Page({ job, navigation }: { job: Job } & Pick<ScreenProps<'Job'>, 'navigation'>) {
  const { lang, t } = useStrings()
  const { id, status } = job
  const payment = useJobPayments()?.[id]
  const area = useArea(job.area_id, lang)
  const step = useMutation({
    mutationFn: (run: () => Promise<void>) => run(),
    onSettled: refreshWork,
  })
  const [kitchen, setKitchen] = useState<Photo[]>([])
  const [bathroom, setBathroom] = useState<Photo[]>([])

  const live = LIVE_JOB.includes(status)
  const allDone = job.tasks.every((task) => job.tasks_done.includes(task))
  const [kitchenPhoto] = kitchen
  const [bathroomPhoto] = bathroom
  const photos = kitchenPhoto && bathroomPhoto ? { kitchen: kitchenPhoto, bathroom: bathroomPhoto } : null
  const finishNote =
    allDone && (photos || !job.photo_consent)
      ? t.finishNote
      : job.photo_consent
        ? t.finishFirstPhotos
        : t.finishFirst

  const next: { label: string; icon: IconName; note?: string; run: () => Promise<void> } | undefined = {
    accepted: {
      label: t.startWay,
      icon: 'directions' as const,
      note: t.startWayNote,
      run: () => api.advanceJob(id, 'on_the_way'),
    },
    on_the_way: {
      label: t.haveArrived,
      icon: 'pin' as const,
      run: () => api.advanceJob(id, 'arrived'),
    },
    arrived: {
      label: t.startCleaning,
      icon: 'sparkle' as const,
      run: () => api.advanceJob(id, 'in_progress'),
    },
    in_progress: {
      label: t.finish,
      icon: 'check' as const,
      note: finishNote,
      run: () => api.finishJob(id, photos),
    },
  }[status as string]
  const blocked =
    (status === 'arrived' && job.price_request?.status === 'pending') ||
    (status === 'in_progress' && !(allDone && (photos || !job.photo_consent)))

  const dueSoon = job.visit_date <= today()
  const canBeLate = status === 'on_the_way' || (status === 'accepted' && (dueSoon || isDemo))
  const open = (kind: ProblemKind) => () => navigation.navigate('Problem', { id, kind })
  const actions: (ListItem | false)[] = [
    status === 'accepted' &&
      addToCalendar(
        {
          id,
          title: t.calendarTitle(area),
          ...visitTimes(job.starts_at, job.minutes),
          place: `${addressOf(job)}, ${job.postal_code}`,
          details: `${job.reference}\n${formatWindow(job.window_start, lang)}`,
        },
        t,
      ),
    canBeLate && {
      icon: 'clock',
      title: t.late,
      detail: job.late_minutes ? t.lateTold(job.late_minutes) : undefined,
      onPress: open('late'),
    },
    status === 'arrived' &&
      !job.price_request && { icon: 'tag', title: t.homeDifferent, onPress: open('price') },
    status === 'arrived' && { icon: 'key', title: t.cannotEnter, onPress: open('no-entry') },
    (status === 'arrived' || status === 'in_progress') && {
      icon: 'alert',
      title: t.leave,
      look: 'danger',
      onPress: open('leave'),
    },
    (status === 'accepted' || status === 'on_the_way') && {
      icon: 'x',
      title: t.cancelJob,
      look: 'danger',
      onPress: open('give-back'),
    },
  ]
  const chat = <ChatButton bookingId={id} onPress={() => navigation.navigate('Chat', { id })} />
  const cleaning = status === 'in_progress'

  return (
    <Screen
      onBack={navigation.goBack}
      hero={visitHero({
        tone: TONES[status] ?? 'ink',
        status,
        title: t.statuses[status],
        reference: job.reference,
        children: <State job={job} />,
      })}
      footer={
        next && (
          <>
            <ErrorText>{step.error && errorText(step.error, t)}</ErrorText>
            <Button
              icon={next.icon}
              label={next.label}
              busy={step.isPending}
              disabled={blocked}
              onPress={() => step.mutate(next.run)}
            />
            {next.note && (
              <Body muted small center>
                {next.note}
              </Body>
            )}
          </>
        )
      }
    >
      {payment?.waiting && dueSoon && (
        <Note icon="alert" tone="sunSoft">
          <Body strong>{t.cardWaiting}</Body>
        </Note>
      )}
      <NewPrice job={job} />
      {cleaning && (
        <>
          <Tasks job={job} />
          {job.photo_consent && (
            <Card>
              <Heading>{t.finishPhotos}</Heading>
              <Body muted>{t.finishPhotosHelp}</Body>
              <PhotoPicker label={t.kitchenPhoto} photos={kitchen} max={1} onChange={setKitchen} />
              <PhotoPicker label={t.bathroomPhoto} photos={bathroom} max={1} onChange={setBathroom} />
            </Card>
          )}
          {chat}
        </>
      )}
      {status === 'on_the_way' && <SharePosition bookingId={id} />}
      {status === 'finished' && (
        <>
          <Card>
            <View className="flex-row items-center gap-3">
              <Tile name="bank" bg={K.sun} color={K.ink} />
              <View className="flex-1">
                <Body muted small>
                  {t.jobSummary.receive}
                </Body>
                <Figure size={38}>{formatMoney(job.pay_cents, lang, true)}</Figure>
              </View>
            </View>
            {!!payment?.tip_cents && (
              <Badge tone="mint" icon="heart">
                {t.tipReceived(formatMoney(payment.tip_cents, lang))}
              </Badge>
            )}
            <Body muted small>
              {payment ? t.getPaidReady : t.noPayYet}
            </Body>
          </Card>
          <Reviews bookingId={id} ask={t.rateCustomer} theirs={t.customerReview} />
        </>
      )}
      {live && <Access job={job} />}
      {!cleaning && chat}
      {live && !cleaning && job.focus.length > 0 && (
        <Card tone="sunSoft">
          <Heading>{t.mattersMost}</Heading>
          {job.focus.map((task) => (
            <View key={task} className="flex-row items-center gap-2.5">
              <Star size={20} color={K.ink} />
              <Body>{t.tasks[task]}</Body>
            </View>
          ))}
        </Card>
      )}
      <WorkDetails work={job} />
      <PayDetails work={job} />
      {live && <List items={actions} />}
    </Screen>
  )
}

export function JobScreen({ navigation, route }: ScreenProps<'Job'>) {
  return (
    <WithJob id={route.params.id}>
      {(job) => <Page job={job} navigation={navigation} />}
    </WithJob>
  )
}
