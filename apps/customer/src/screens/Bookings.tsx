import { formatDate, formatWindow } from '@marketplace/core'
import {
  Account,
  Body,
  Button,
  ErrorText,
  Heading,
  Loading,
  Screen,
  SignIn,
  errorText,
  useUser,
} from '@marketplace/mobile'
import { Pressable, Text } from 'react-native'
import { useBookingsQuery, useMailingAddress } from '../data'
import type { ScreenProps } from '../navigation'
import { useStrings } from '../store'

export function BookingsScreen({ navigation }: ScreenProps<'Bookings'>) {
  const { lang, t } = useStrings()
  const user = useUser()
  const bookings = useBookingsQuery(user)
  const address = useMailingAddress()

  if (user === undefined || (user && !bookings.data)) {
    return <Loading failed={bookings.isError} onRetry={bookings.refetch} />
  }
  return (
    <Screen title={t.myBookings} onBack={navigation.goBack}>
      {!user ? (
        <>
          <Body>{t.signInForBookings}</Body>
          <SignIn />
        </>
      ) : (
        <>
          {bookings.data?.length === 0 && <Body>{t.noBookings}</Body>}
          {bookings.data?.map((b) => (
            <Pressable
              key={b.id}
              role="button"
              onPress={() => navigation.navigate('Booking', { id: b.id })}
              className="gap-1 rounded-2xl border border-line bg-white p-[18px] active:bg-ground"
            >
              <Text className="font-semibold text-[15px] text-brand">{t.statuses[b.status]}</Text>
              <Heading>{t.summary(b.clean_type, b.bedrooms, b.bathrooms)}</Heading>
              <Body muted>
                {t.arriving(formatDate(b.visit_date, lang), formatWindow(b.window_start, lang))}
              </Body>
            </Pressable>
          ))}
          {address && (
            <Button kind="plain" label={t.offers} onPress={() => navigation.navigate('Offers')} />
          )}
          <Button kind="plain" label={t.help} onPress={() => navigation.navigate('Help')} />
          <Account email={user.email} app="customer" />
        </>
      )}
    </Screen>
  )
}
