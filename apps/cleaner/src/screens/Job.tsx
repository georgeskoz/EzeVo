import {
  type Job,
  type Photo,
  type Task,
  formatMoney,
  formatWindow,
  today,
  visitTimes,
} from '@marketplace/core'
import {
  AddToCalendar,
  Banner,
  Body,
  Button,
  Card,
  ChatButton,
  Check,
  ErrorText,
  Field,
  Heading,
  Loading,
  PhotoPicker,
  Reviews,
  Screen,
  StoredPhoto,
  api,
  errorText,
  isDemo,
  queryClient,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { type ReactNode, useState } from 'react'
import { Linking, View } from 'react-native'
import { mapOf, refreshWork, useArea, useJobPayments, useJobsQuery, useStrings } from '../data'
import type { ScreenProps } from '../navigation'
import { RunningLate } from '../ui/RunningLate'
import { SharePosition } from '../ui/SharePosition'
import { WorkDetails } from '../ui/WorkDetails'

/** Runs one step of the job at a time, then shows the latest state. */
const useStep = () =>
  useMutation({
    mutationFn: (step: () => Promise<void>) => step(),
    onSettled: refreshWork,
  })
type Step = ReturnType<typeof useStep>

/** A rarely used action that explains itself before it happens. */
function Aside(props: {
  label: string
  text: string
  confirm: string
  onConfirm: () => void
  busy: boolean
  children?: ReactNode
}) {
  const { t } = useStrings()
  const [open, setOpen] = useState(false)
  if (!open) return <Button kind="plain" label={props.label} onPress={() => setOpen(true)} />
  return (
    <Card>
      <Heading>{props.label}</Heading>
      <Body>{props.text}</Body>
      {props.children}
      <Button kind="danger" label={props.confirm} busy={props.busy} onPress={props.onConfirm} />
      <Button kind="plain" label={t.goBack} onPress={() => setOpen(false)} />
    </Card>
  )
}

function Access({ job }: { job: Job }) {
  const { t } = useStrings()
  const address = [job.unit, job.street].filter(Boolean).join(' - ')
  const usesCode = job.access_method === 'lockbox' || job.access_method === 'door_code'
  return (
    <Card>
      <View>
        <Heading>{t.address}</Heading>
        <Body>
          {address}, {job.postal_code}
        </Body>
      </View>
      <Button kind="plain" label={t.openMap} onPress={() => Linking.openURL(mapOf(job))} />
      {job.contact_phone && (
        <Button
          kind="plain"
          label={t.callCustomer(job.contact_name)}
          onPress={() => Linking.openURL(`tel:${job.contact_phone}`)}
        />
      )}
      <View>
        <Heading>{t.gettingIn}</Heading>
        <Body>{t.accessMethods[job.access_method]}</Body>
        {usesCode && <Body>{job.access_code ? t.accessCode(job.access_code) : t.codeLater}</Body>}
      </View>
      {job.notes && (
        <View>
          <Heading>{t.notes}</Heading>
          <Body>{job.notes}</Body>
        </View>
      )}
      {job.photo_paths.length > 0 && (
        <View className="gap-2">
          <Heading>{t.photosOfHome}</Heading>
          <View className="flex-row flex-wrap gap-2.5">
            {job.photo_paths.map((path, i) => (
              <StoredPhoto
                key={path}
                bucket="booking-photos"
                path={path}
                label={t.photo(i + 1)}
                className="h-24 w-24 rounded-xl"
              />
            ))}
          </View>
        </View>
      )}
    </Card>
  )
}

function Calendar({ job }: { job: Job }) {
  const { lang, t } = useStrings()
  const area = useArea(job.area_id, lang)
  return (
    <AddToCalendar
      event={{
        id: job.id,
        title: t.calendarTitle(area),
        ...visitTimes(job.starts_at, job.minutes),
        place: `${[job.unit, job.street].filter(Boolean).join(' - ')}, ${job.postal_code}`,
        details: `${job.reference}\n${formatWindow(job.window_start, lang)}`,
      }}
    />
  )
}

function NewPrice({ job, step }: { job: Job; step: Step }) {
  const { lang, t } = useStrings()
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [tried, setTried] = useState(false)
  if (job.price_request) {
    const extra = formatMoney(job.price_request.extra_cents, lang)
    return (
      <Card>
        <Body>
          {
            {
              pending: t.priceWaiting(extra),
              approved: t.priceApproved(extra),
              declined: t.priceDeclined,
            }[job.price_request.status]
          }
        </Body>
      </Card>
    )
  }
  if (!open) return <Button kind="plain" label={t.homeDifferent} onPress={() => setOpen(true)} />
  const cents = Math.round(Number(amount.replace(',', '.').replace('$', '')) * 100)
  const badAmount = !(cents > 0)
  const badReason = reason.trim().length < 3
  return (
    <Card>
      <Heading>{t.homeDifferent}</Heading>
      <Field
        label={t.extraAmount}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        maxLength={8}
        error={tried && badAmount && t.amountInvalid}
      />
      <Field
        label={t.whatDiffers}
        value={reason}
        onChangeText={setReason}
        multiline
        maxLength={500}
        error={tried && badReason && t.required}
      />
      <Button
        label={t.sendPrice}
        busy={step.isPending}
        onPress={() => {
          setTried(true)
          if (!badAmount && !badReason) {
            step.mutate(() => api.requestPrice(job.id, cents, reason.trim()))
          }
        }}
      />
      <Button kind="plain" label={t.goBack} onPress={() => setOpen(false)} />
    </Card>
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
      {job.tasks.map((task) => (
        <Check
          key={task}
          label={job.focus.includes(task) ? `★ ${t.tasks[task]}` : t.tasks[task]}
          checked={job.tasks_done.includes(task)}
          onChange={(done) => tick.mutate({ task, done })}
        />
      ))}
      <ErrorText>{tick.error && errorText(tick.error, t)}</ErrorText>
    </Card>
  )
}

export function JobScreen({ navigation, route }: ScreenProps<'Job'>) {
  const { lang, t } = useStrings()
  const { id } = route.params
  const jobs = useJobsQuery()
  const payments = useJobPayments()
  const job = jobs.data?.find((j) => j.id === id)
  const step = useStep()
  const giveBack = useMutation({
    mutationFn: () => api.cancelJob(id),
    onSuccess: async () => {
      navigation.goBack()
      await refreshWork()
    },
  })
  const [kitchen, setKitchen] = useState<Photo[]>([])
  const [bathroom, setBathroom] = useState<Photo[]>([])
  const [reason, setReason] = useState('')
  const [leaving, setLeaving] = useState(false)

  if (!job) {
    return <Loading failed={!jobs.isFetching && !giveBack.isSuccess} onRetry={jobs.refetch} />
  }
  const { status } = job
  const live = ['accepted', 'on_the_way', 'arrived', 'in_progress'].includes(status)
  const priceWaits = job.price_request?.status === 'pending'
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

  const next = {
    accepted: { label: t.startWay, note: t.startWayNote, run: () => api.advanceJob(id, 'on_the_way') },
    on_the_way: { label: t.haveArrived, note: null, run: () => api.advanceJob(id, 'arrived') },
    arrived: {
      label: t.startCleaning,
      note: t.checkHome,
      run: () => api.advanceJob(id, 'in_progress'),
    },
    in_progress: { label: t.finish, note: finishNote, run: () => api.finishJob(id, photos) },
  }[status as string]
  const blocked =
    (status === 'arrived' && priceWaits) ||
    (status === 'in_progress' && !(allDone && (photos || !job.photo_consent)))

  const payment = payments?.[id]
  const dueSoon = job.visit_date <= today()
  const canBeLate = status === 'on_the_way' || (status === 'accepted' && (dueSoon || isDemo))
  return (
    <Screen
      title={t.job}
      onBack={navigation.goBack}
      footer={
        next && (
          <>
            <ErrorText>{step.error && errorText(step.error, t)}</ErrorText>
            <Button
              label={next.label}
              busy={step.isPending}
              disabled={blocked}
              onPress={() => step.mutate(next.run)}
            />
            {next.note && <Body muted>{next.note}</Body>}
          </>
        )
      }
    >
      <Banner title={t.statuses[status]} quiet={status === 'cancelled'}>
        {status === 'in_progress' && <Body>{t.progress(job.tasks_done.length, job.tasks.length)}</Body>}
        {status === 'finished' && <Body>{t.finishedText}</Body>}
        {status === 'cancelled' && !!job.cancellation_fee_cents && (
          <Body>{t.cancelledShare(formatMoney(job.late_cancel_cleaner_share_cents, lang))}</Body>
        )}
        <Body>{job.reference}</Body>
      </Banner>
      {payment?.waiting && dueSoon && (
        <Card>
          <Body>{t.cardWaiting}</Body>
        </Card>
      )}
      {!!payment?.tip_cents && (
        <Card>
          <Body>{t.tipReceived(formatMoney(payment.tip_cents, lang))}</Body>
        </Card>
      )}
      {status === 'arrived' && <NewPrice job={job} step={step} />}
      {status === 'in_progress' && (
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
        </>
      )}
      {canBeLate && <RunningLate job={job} />}
      {status === 'on_the_way' && <SharePosition bookingId={id} />}
      {status === 'finished' && (
        <Reviews bookingId={id} ask={t.rateCustomer} theirs={t.customerReview} />
      )}
      <ChatButton bookingId={id} onPress={() => navigation.navigate('Chat', { id })} />
      {live && job.focus.length > 0 && (
        <Card>
          <Heading>{t.mattersMost}</Heading>
          {job.focus.map((task) => (
            <Body key={task}>★ {t.tasks[task]}</Body>
          ))}
        </Card>
      )}
      {live && <Access job={job} />}
      <WorkDetails work={job} />
      {status === 'accepted' && <Calendar job={job} />}
      {!live && !payment && <Body muted>{t.noPayYet}</Body>}
      {(status === 'accepted' || status === 'on_the_way') && (
        <Aside
          label={t.cancelJob}
          text={t.cancelText}
          confirm={t.cancelConfirm}
          busy={giveBack.isPending}
          onConfirm={() => giveBack.mutate()}
        >
          <ErrorText>{giveBack.error && errorText(giveBack.error, t)}</ErrorText>
        </Aside>
      )}
      {status === 'arrived' && (
        <Aside
          label={t.cannotEnter}
          text={t.cannotEnterText}
          confirm={t.cannotEnterConfirm}
          busy={step.isPending}
          onConfirm={() => step.mutate(() => api.reportNoAccess(id))}
        />
      )}
      {(status === 'arrived' || status === 'in_progress') && (
        <Aside
          label={t.leave}
          text={t.leaveText}
          confirm={t.leaveConfirm}
          busy={step.isPending}
          onConfirm={() => {
            setLeaving(true)
            if (reason.trim().length >= 3) step.mutate(() => api.leaveJob(id, reason.trim()))
          }}
        >
          <Button
            kind="plain"
            label={t.emergency}
            onPress={() => Linking.openURL('tel:911')}
          />
          <Field
            label={t.leaveReason}
            value={reason}
            onChangeText={setReason}
            multiline
            maxLength={2000}
            error={leaving && reason.trim().length < 3 && t.required}
          />
        </Aside>
      )}
    </Screen>
  )
}
