import {
  APP_NAME,
  type Booking,
  type BookingStatus,
  type CancelReason,
  TIME_ZONE,
  formatDate,
  formatMoney,
  formatArrival,
  visitTimes,
} from '@marketplace/core'
import {
  Badge,
  Body,
  Columns,
  List,
  Reviews,
  Screen,
  type Tone,
  VISIT_STEP,
  addToCalendar,
  capital,
  useCatalogue,
  nameOf,
  usePhoneNotifications,
  visitHero,
} from '@marketplace/mobile'
import { View } from 'react-native'
import { startAgain, useBooking, useRepeats } from '../data'
import type { ScreenProps } from '../navigation'
import { useStrings } from '../store'
import { AnotherTime } from '../ui/AnotherTime'
import { BeforeVisit } from '../ui/BeforeVisit'
import { BookAgain } from '../ui/BookAgain'
import { BookingDetails, PriceCard } from '../ui/BookingDetails'
import { ExpressInfo } from '../ui/Express'
import { Finish } from '../ui/Finish'
import { Focus } from '../ui/Focus'
import { LiveTasks } from '../ui/LiveTasks'
import { NewPrice } from '../ui/NewPrice'
import { NextRepeat } from '../ui/NextRepeat'
import { PaymentState } from '../ui/PaymentState'
import { Repeat } from '../ui/Repeat'
import { Tip } from '../ui/Tip'
import { WithBooking } from '../ui/WithBooking'
import { YourCleaner } from '../ui/YourCleaner'

const HOUR = 3_600_000

/** While nobody has accepted, or as long as cancelling is free. The server decides the same way. */
export const canMove = (b: Booking) =>
  b.status === 'requested' ||
  (b.status === 'accepted' && !b.express && Date.now() <= Date.parse(b.starts_at) - b.free_cancel_hours * HOUR)

const TONES: Record<BookingStatus, Tone> = {
  requested: 'ink',
  accepted: 'brand',
  on_the_way: 'sun',
  arrived: 'sun',
  in_progress: 'skyDeep',
  finished: 'brand',
  cancelled: 'quiet',
  no_match: 'quiet',
}

export const toneOf = (b: Booking) =>
  b.status === 'requested' && b.express ? 'express' : TONES[b.status]

/** What the coloured top says, under the name of the step. */
function State({ booking }: { booking: Booking }) {
  const { lang, t } = useStrings()
  const { status } = booking
  const step = VISIT_STEP[status]
  const fee = booking.cancellation_fee_cents
  const askingSame =
    booking.preferred_until && Date.parse(booking.preferred_until) > Date.now()
      ? new Intl.DateTimeFormat(`${lang}-CA`, {
          weekday: 'long',
          hour: 'numeric',
          minute: '2-digit',
          timeZone: TIME_ZONE,
        }).format(new Date(booking.preferred_until))
      : null
  const ended: Record<CancelReason, string | null> = {
    customer: null,
    no_access: t.noAccessText,
    cleaner_left: t.cleanerLeftText,
    payment_failed: t.paymentFailedText,
  }
  return (
    <View className="gap-3">
      {step > 0 && (
        <Body small strong>
          {t.stepOf(step, 5)}, {status === 'arrived' ? t.atYourHome : t.steps[step - 1]?.toLowerCase()}
        </Body>
      )}
      {status === 'requested' && (
        <Body>
          {booking.express
            ? t.expressRequested
            : askingSame
              ? t.askingSame(askingSame)
              : t.requestedText}
        </Body>
      )}
      {(status === 'accepted' || status === 'on_the_way') && !!booking.late_minutes && (
        <Badge tone="white" icon="clock">
          {t.runningLate(booking.late_minutes)}
        </Badge>
      )}
      {status === 'accepted' && (
        <View className="rounded-[22px] bg-ink/30 px-4 py-3.5">
          <Body strong>{capital(formatDate(booking.visit_date, lang))}</Body>
          <Body>{capital(formatArrival(booking, lang))}</Body>
        </View>
      )}
      {status === 'no_match' && <Body>{t.noMatchText}</Body>}
      {status === 'in_progress' && (
        <Body>{t.progress(booking.tasks_done.length, booking.tasks.length)}</Body>
      )}
      {status === 'cancelled' && (
        <>
          {booking.cancel_reason && ended[booking.cancel_reason] && (
            <Body>{ended[booking.cancel_reason]}</Body>
          )}
          <Body>{fee ? t.cancelledFee(formatMoney(fee, lang)) : t.cancelledFree}</Body>
        </>
      )}
    </View>
  )
}

function Page({ booking, navigation }: { booking: Booking } & Pick<ScreenProps<'Booking'>, 'navigation'>) {
  const { lang, t } = useStrings()
  const city = useCatalogue().cities.find((c) => c.id === booking.city_id)
  const { id, status } = booking
  const next = useRepeats()?.next.find((n) => n.booking_id === id)
  const again = next ? (
    <NextRepeat next={next} onBooked={(made) => navigation.push('Booking', { id: made })} />
  ) : (
    <BookAgain booking={booking} onStart={() => navigation.navigate('Time')} />
  )
  const details = <BookingDetails booking={booking} minutes={booking.quote.minutes} />
  const canCancel = status === 'requested' || status === 'accepted' || status === 'on_the_way'
  const actions = [
    status === 'accepted' &&
      addToCalendar(
        {
          id,
          title: t.calendarTitle(APP_NAME),
          ...visitTimes(booking.starts_at, booking.quote.minutes),
          place: `${[booking.unit, booking.street].filter(Boolean).join(' - ')}, ${city ? nameOf(city, lang) : ''}`,
          details: `${t.reference(booking.reference)}\n${t.arrivalWindow}: ${formatArrival(booking, lang)}`,
        },
        t,
      ),
    canMove(booking) && {
      icon: 'calendar' as const,
      title: booking.express ? t.planInstead : t.moveVisit,
      onPress: () => navigation.navigate('Move', { id }),
    },
    canCancel && {
      icon: 'x' as const,
      title: t.cancel,
      look: 'danger' as const,
      onPress: () => navigation.navigate('Cancel', { id }),
    },
  ].filter((item) => item !== false)

  return (
    <Screen
      wide
      onBack={navigation.goBack}
      hero={visitHero({
        tone: toneOf(booking),
        status,
        title: status === 'requested' && booking.express ? t.findingNow : t.statuses[status],
        reference: t.reference(booking.reference),
        children: <State booking={booking} />,
      })}
    >
      <Columns
        main={
          <>
            {status === 'requested' && booking.express && <ExpressInfo />}
            {status === 'requested' && details}
            {status === 'in_progress' && <LiveTasks booking={booking} />}
            {status === 'no_match' && (
              <AnotherTime
                booking={booking}
                onExpress={() => {
                  startAgain(booking, true)
                  navigation.navigate('Time')
                }}
              />
            )}
            {status === 'arrived' && <NewPrice booking={booking} />}
            {status === 'finished' && (
              <>
                <Finish
                  booking={booking}
                  onReport={(kind) => navigation.navigate('Report', { id, kind })}
                />
                <Reviews praise bookingId={id} ask={t.rateCleaner} theirs={t.cleanerReview} />
                {booking.payment_required && <Tip booking={booking} />}
              </>
            )}
            {booking.cleaner_id && status !== 'cancelled' && (
              <YourCleaner booking={booking} onChat={() => navigation.navigate('Chat', { id })} />
            )}
            {(status === 'finished' || status === 'cancelled' || (status === 'no_match' && next)) && again}
            {status === 'accepted' && <BeforeVisit booking={booking} />}
            <Focus booking={booking} onChange={() => navigation.navigate('Focus', { id })} />
          </>
        }
        side={
          <>
            {status !== 'requested' && details}
            <PriceCard booking={booking} quote={booking.quote} />
            <PaymentState booking={booking} />
            <Repeat booking={booking} />
            {actions.length > 0 && <List items={actions} />}
          </>
        }
      />
    </Screen>
  )
}

export function BookingScreen({ navigation, route }: ScreenProps<'Booking'>) {
  const { booking } = useBooking(route.params.id)
  usePhoneNotifications('customer', !!booking)
  return (
    <WithBooking id={route.params.id} onBack={navigation.goBack}>
      {(loaded) => <Page booking={loaded} navigation={navigation} />}
    </WithBooking>
  )
}
