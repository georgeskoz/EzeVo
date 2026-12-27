import { type BookingStatus, type Job, LATE_MINUTES } from '@marketplace/core'
import {
  Body,
  Button,
  Card,
  ChatButton,
  ErrorText,
  FOCUS,
  Field,
  Figure,
  K,
  Screen,
  Tile,
  api,
  errorText,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Linking, Pressable, Text, View } from 'react-native'
import { refreshWork, useStrings } from '../data'
import type { ProblemKind, ScreenProps } from '../navigation'
import { WithJob } from '../ui/WithJob'
import { JobCard } from '../ui/WorkCards'

/** While the job is at one of these steps, the page makes sense. */
const WHEN: Record<ProblemKind, BookingStatus[]> = {
  late: ['accepted', 'on_the_way'],
  price: ['arrived'],
  'no-entry': ['arrived'],
  leave: ['arrived', 'in_progress'],
  'give-back': ['accepted', 'on_the_way'],
}
export const PROBLEMS = Object.keys(WHEN) as ProblemKind[]

interface Props {
  job: Job
  /** Back to the job. */
  onBack: () => void
}

const useSend = <T,>(send: (value: T) => Promise<void>, onSuccess?: () => void) =>
  useMutation({ mutationFn: send, onSuccess, onSettled: refreshWork })

/** One tap tells the customer, in their language. */
function Late({ job, onBack }: Props) {
  const { t } = useStrings()
  const tell = useSend((minutes: number) => api.reportLate(job.id, minutes), onBack)
  return (
    <Screen
      title={t.late}
      onBack={onBack}
      footerFollows
      footer={<Button kind="plain" label={t.goBack} onPress={onBack} />}
    >
      <Body>{t.lateText}</Body>
      <View className="-m-[5px] flex-row flex-wrap">
        {LATE_MINUTES.map((minutes) => (
          <View key={minutes} className="w-1/2 p-[5px]">
            <Pressable
              role="button"
              aria-label={t.lateBy(minutes)}
              disabled={tell.isPending}
              onPress={() => tell.mutate(minutes)}
              className={`min-h-[118px] items-center justify-center rounded-[26px] active:bg-sun ${
                minutes === job.late_minutes ? 'bg-sun' : 'bg-white'
              } ${tell.isPending ? 'opacity-45' : ''} ${FOCUS}`}
            >
              <Figure size={42}>{minutes}</Figure>
              <Text className="font-semibold text-base text-ink">minutes</Text>
            </Pressable>
          </View>
        ))}
      </View>
      <ErrorText>{tell.error && errorText(tell.error, t)}</ErrorText>
    </Screen>
  )
}

/** The home is not what was booked. */
function Price({ job, onBack }: Props) {
  const { t } = useStrings()
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [tried, setTried] = useState(false)
  const cents = Math.round(Number(amount.replace(',', '.').replace('$', '')) * 100)
  const badAmount = !(cents > 0)
  const badReason = reason.trim().length < 3
  const ask = useSend(() => api.requestPrice(job.id, cents, reason.trim()), onBack)
  return (
    <Screen
      title={t.sendNewPrice}
      onBack={onBack}
      footerFollows
      footer={
        <>
          <ErrorText>{ask.error && errorText(ask.error, t)}</ErrorText>
          <Button
            label={t.sendPrice}
            busy={ask.isPending}
            onPress={() => {
              setTried(true)
              if (!badAmount && !badReason) ask.mutate(undefined)
            }}
          />
          <Button kind="quiet" label={t.goBack} onPress={onBack} />
        </>
      }
    >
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
    </Screen>
  )
}

function NoEntry({ job, onBack, onChat }: Props & { onChat: () => void }) {
  const { t } = useStrings()
  const report = useSend(() => api.reportNoAccess(job.id), onBack)
  const { contact_phone } = job
  return (
    <Screen
      title={t.cannotEnter}
      onBack={onBack}
      footerFollows
      footer={
        <>
          <ErrorText>{report.error && errorText(report.error, t)}</ErrorText>
          <Button kind="plain" label={t.goBack} onPress={onBack} />
          <Button
            kind="danger"
            label={t.cannotEnterConfirm}
            busy={report.isPending}
            onPress={() => report.mutate(undefined)}
          />
        </>
      }
    >
      <Card tone="sunSoft">
        <View className="flex-row items-center gap-3.5">
          <Tile name="clock" size={56} bg={K.sun} color={K.ink} />
          <Figure size={38}>20 min</Figure>
        </View>
        <Body>{t.cannotEnterText}</Body>
      </Card>
      {contact_phone && (
        <Button
          small
          kind="plain"
          icon="phone"
          label={t.callCustomer(job.contact_name)}
          onPress={() => Linking.openURL(`tel:${contact_phone}`)}
        />
      )}
      <ChatButton bookingId={job.id} onPress={onChat} />
    </Screen>
  )
}

function Leave({ job, onBack }: Props) {
  const { t } = useStrings()
  const [reason, setReason] = useState('')
  const [tried, setTried] = useState(false)
  const missing = reason.trim().length < 3
  const leave = useSend(() => api.leaveJob(job.id, reason.trim()), onBack)
  return (
    <Screen
      title={t.leave}
      onBack={onBack}
      footerFollows
      footer={
        <>
          <ErrorText>{leave.error && errorText(leave.error, t)}</ErrorText>
          <Button kind="plain" label={t.goBack} onPress={onBack} />
          <Button
            kind="dark"
            label={t.leaveConfirm}
            busy={leave.isPending}
            onPress={() => {
              setTried(true)
              if (!missing) leave.mutate(undefined)
            }}
          />
        </>
      }
    >
      <Body strong>{t.leaveText}</Body>
      <Button
        kind="danger"
        icon="phone"
        label={t.emergency}
        onPress={() => Linking.openURL('tel:911')}
      />
      <Field
        label={t.leaveReason}
        value={reason}
        onChangeText={setReason}
        multiline
        maxLength={2000}
        error={tried && missing && t.required}
      />
    </Screen>
  )
}

function GiveBack({ job, onBack, onGone }: Props & { onGone: () => void }) {
  const { t } = useStrings()
  const give = useSend(() => api.cancelJob(job.id), onGone)
  return (
    <Screen
      title={t.cancelJob}
      onBack={onBack}
      footerFollows
      footer={
        <>
          <ErrorText>{give.error && errorText(give.error, t)}</ErrorText>
          <Button kind="plain" label={t.goBack} onPress={onBack} />
          <Button
            kind="danger"
            label={t.cancelConfirm}
            busy={give.isPending}
            onPress={() => give.mutate(undefined)}
          />
        </>
      }
    >
      <JobCard job={job} />
      <Body>{t.cancelText}</Body>
    </Screen>
  )
}

function Page({ job, kind, navigation }: { job: Job; kind: ProblemKind } & Pick<ScreenProps<'Problem'>, 'navigation'>) {
  const { id } = job
  const fits = WHEN[kind].includes(job.status) && !(kind === 'price' && job.price_request)
  const onBack = () => navigation.popTo('Job', { id })
  useEffect(() => {
    if (!fits) navigation.popTo('Job', { id })
  }, [fits, id, navigation])
  if (!fits) return null
  const props = { job, onBack }
  switch (kind) {
    case 'late':
      return <Late {...props} />
    case 'price':
      return <Price {...props} />
    case 'no-entry':
      return <NoEntry {...props} onChat={() => navigation.navigate('Chat', { id })} />
    case 'leave':
      return <Leave {...props} />
    case 'give-back':
      return <GiveBack {...props} onGone={() => navigation.popTo('Home')} />
  }
}

/** What to do when a job does not go as planned. Each is a page that explains itself first. */
export function ProblemScreen({ navigation, route }: ScreenProps<'Problem'>) {
  const { id, kind } = route.params
  return (
    <WithJob id={id}>{(job) => <Page job={job} kind={kind} navigation={navigation} />}</WithJob>
  )
}
