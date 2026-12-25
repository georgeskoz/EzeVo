import { type Booking, formatDate, formatWindow } from '@marketplace/core'
import {
  Account,
  Body,
  Button,
  ErrorText,
  Heading,
  Loading,
  Screen,
  ShortList,
  SignIn,
  errorText,
  useUser,
} from '@marketplace/mobile'
import { Pressable, Text, View } from 'react-native'
import { isOver, useBookingsQuery, useMailingAddress } from '../data'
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
  const byDate = [...(bookings.data ?? [])].sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  const coming = byDate.filter((b) => !isOver(b))
  const earlier = byDate.filter(isOver).reverse()
  const card = (b: Booking) => (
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
  )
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
          {coming.length > 0 && (
            <View className="gap-3">
              <Heading>{t.comingBookings}</Heading>
              {coming.map(card)}
            </View>
          )}
          {earlier.length > 0 && (
            <View className="gap-3">
              <Heading>{t.earlierBookings}</Heading>
              <ShortList items={earlier} first={5}>
                {card}
              </ShortList>
            </View>
          )}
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
