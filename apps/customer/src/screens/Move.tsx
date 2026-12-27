import { type Booking, formatDate, formatWindow } from '@marketplace/core'
import { Body, Note, Screen, api, capital } from '@marketplace/mobile'
import type { ScreenProps } from '../navigation'
import { useStrings } from '../store'
import { usePickTime } from '../ui/PickTime'
import { WithBooking } from '../ui/WithBooking'

function Move({ booking, onBack }: { booking: Booking; onBack: () => void }) {
  const { lang, t } = useStrings()
  const { fields, button } = usePickTime({
    booking,
    action: t.moveConfirm,
    run: (date, window) => api.moveBooking(booking.id, date, window),
    onDone: onBack,
  })
  return (
    <Screen title={t.moveVisit} onBack={onBack} footerFollows footer={button}>
      <Note icon="calendar">
        <Body strong>
          {capital(
            `${formatDate(booking.visit_date, lang)}, ${formatWindow(booking.window_start, lang)}`,
          )}
        </Body>
        <Body>{t.moveUntil(booking.free_cancel_hours)}</Body>
      </Note>
      {fields}
      {booking.status === 'accepted' && (
        <Body muted>
          {t.moveGivesUp} {t.moveFirst}
        </Body>
      )}
    </Screen>
  )
}

export function MoveScreen({ navigation, route }: ScreenProps<'Move'>) {
  const back = () => navigation.popTo('Booking', route.params)
  return (
    <WithBooking id={route.params.id} onBack={back}>
      {(booking) => <Move booking={booking} onBack={back} />}
    </WithBooking>
  )
}
