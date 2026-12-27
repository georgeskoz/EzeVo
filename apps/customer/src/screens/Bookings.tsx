import { type Booking, type BookingStatus, formatArrival, formatDate } from '@marketplace/core'
import {
  Body,
  Button,
  Card,
  FOCUS,
  Heading,
  House,
  Icon,
  K,
  Loading,
  Screen,
  ShortList,
  SignIn,
  Surface,
  VISIT_STEP,
  capital,
  isSite,
  useUser,
} from '@marketplace/mobile'
import { Pressable, Text, View } from 'react-native'
import { isOver, useBookingsQuery } from '../data'
import type { ScreenProps } from '../navigation'
import { useDraft, useStrings } from '../store'
import { Tabs } from '../ui/Tabs'
import { toneOf } from './Booking'

const COLORS: Partial<Record<BookingStatus, string>> = {
  finished: 'text-leaf',
  cancelled: 'text-muted',
  no_match: 'text-muted',
}

function Row({ booking: b, onPress }: { booking: Booking; onPress: () => void }) {
  const { lang, t } = useStrings()
  const tone = b.status === 'finished' ? 'skyDeep' : toneOf(b)
  const dark = tone === 'ink' || tone === 'brand'
  return (
    <Pressable
      role="button"
      onPress={onPress}
      className={`flex-row items-center gap-3.5 rounded-[26px] bg-white p-3.5 active:bg-sky ${FOCUS}`}
    >
      <Surface tone={tone} className="h-[84px] w-[74px] items-center justify-center rounded-[20px]">
        <House lit={VISIT_STEP[b.status]} width={58} roof={dark ? K.sun : K.brand} />
      </Surface>
      <View className="flex-1 gap-0.5">
        <Text className={`font-bold text-sm ${COLORS[b.status] ?? 'text-brand'}`}>
          {t.statuses[b.status]}
        </Text>
        <Text className="font-bold text-[17px] leading-[21px] text-ink">
          {capital(formatDate(b.visit_date, lang))}
        </Text>
        <Text className="font-body text-sm leading-[19px] text-muted">
          {capital(formatArrival(b, lang))}
          {'\n'}
          {t.summary(b.clean_type, b.bedrooms, b.bathrooms)}
        </Text>
      </View>
      <Icon name="right" size={18} color={K.field} weight={2.4} />
    </Pressable>
  )
}

export function BookingsScreen({ navigation }: ScreenProps<'Bookings'>) {
  const { t } = useStrings()
  const user = useUser()
  const bookings = useBookingsQuery(user)
  const begin = useDraft((s) => s.begin)

  if (user === undefined || (user && !bookings.data)) {
    return <Loading failed={bookings.isError} onRetry={bookings.refetch} />
  }
  const byDate = [...(bookings.data ?? [])].sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  const coming = byDate.filter((b) => !isOver(b))
  const earlier = byDate.filter(isOver).reverse()
  const row = (b: Booking) => (
    <Row key={b.id} booking={b} onPress={() => navigation.navigate('Booking', { id: b.id })} />
  )
  const book = (
    <Button icon="plus" label={t.book} onPress={() => {
        begin(false)
        navigation.navigate('Clean')
      }} />
  )
  return (
    <Screen
      title={t.myBookings}
      onBack={isSite ? navigation.goBack : undefined}
      tabs={!isSite && <Tabs />}
    >
      {!user ? (
        <>
          <Body>{t.signInForBookings}</Body>
          <SignIn />
        </>
      ) : bookings.data?.length === 0 ? (
        <Card>
          <View className="items-center">
            <House lit={0} width={150} roof={K.brand} off="#C6D0E2" />
          </View>
          <Body center>{t.noBookings}</Body>
          {book}
        </Card>
      ) : (
        <>
          {coming.length > 0 && (
            <View className="gap-3">
              <Heading>{t.comingBookings}</Heading>
              {coming.map(row)}
            </View>
          )}
          {earlier.length > 0 && (
            <View className="gap-3">
              <Heading>{t.earlierBookings}</Heading>
              <ShortList items={earlier} first={5}>
                {row}
              </ShortList>
            </View>
          )}
          {book}
        </>
      )}
    </Screen>
  )
}
