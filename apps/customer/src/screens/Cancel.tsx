import { type Booking, formatArrival, formatDate, formatMoney } from '@marketplace/core'
import {
  Body,
  Button,
  Card,
  ErrorText,
  House,
  K,
  Loading,
  Screen,
  api,
  capital,
  errorText,
  queryClient,
} from '@marketplace/mobile'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Text, View } from 'react-native'
import { useRepeats } from '../data'
import type { ScreenProps } from '../navigation'
import { useStrings } from '../store'
import { WithBooking } from '../ui/WithBooking'
import { canMove } from './Booking'

/** Shows what cancelling costs right now, before anything is cancelled. */
function Cancel(props: { booking: Booking; onBack: () => void; onMove: () => void }) {
  const { lang, t } = useStrings()
  const { booking, onBack } = props
  const repeats = useRepeats()
  const preview = useQuery({
    queryKey: ['cancellation', booking.id],
    queryFn: () => api.previewCancellation(booking.id),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
  const cancel = useMutation({
    mutationFn: (fee: number) => api.cancelBooking(booking.id, fee),
    async onSuccess() {
      await queryClient.invalidateQueries({ queryKey: ['bookings'] })
      onBack()
    },
    onError: () => preview.refetch(),
  })
  const error = cancel.error ?? preview.error
  const fee = preview.data
  if (preview.isPending) return <Loading failed={false} onRetry={preview.refetch} />
  return (
    <Screen
      title={t.cancel}
      onBack={onBack}
      footerFollows
      footer={
        <>
          <ErrorText>{error && errorText(error, t)}</ErrorText>
          <Button label={t.keep} onPress={onBack} />
          {fee !== undefined && (
            <Button
              kind="danger"
              label={t.cancelConfirm}
              busy={cancel.isPending}
              onPress={() => cancel.mutate(fee)}
            />
          )}
        </>
      }
    >
      <View className="items-center gap-3 pt-4">
        <House lit={1} width={150} roof={K.brand} off="#C6D0E2" />
        {fee !== undefined && (
          <Text role="heading" aria-level={2} className="text-center font-title text-[28px] leading-8 text-ink">
            {fee === 0 ? t.cancelFree : t.cancelFee(formatMoney(fee, lang))}
          </Text>
        )}
        <Body muted center>
          {capital(
            `${formatDate(booking.visit_date, lang)}, ${formatArrival(booking, lang)}`,
          )}
        </Body>
      </View>
      {booking.plan && !booking.plan.stopped_at && (
        <Card>
          <Body>{repeats?.automatic ? t.cancelOneVisitAuto : t.cancelOneVisit}</Body>
        </Card>
      )}
      {canMove(booking) && (
        <Button kind="plain" icon="calendar" label={t.moveVisit} onPress={props.onMove} />
      )}
    </Screen>
  )
}

export function CancelScreen({ navigation, route }: ScreenProps<'Cancel'>) {
  const back = () => navigation.popTo('Booking', route.params)
  return (
    <WithBooking id={route.params.id} onBack={back}>
      {(booking) => (
        <Cancel
          booking={booking}
          onBack={back}
          onMove={() => navigation.replace('Move', route.params)}
        />
      )}
    </WithBooking>
  )
}
