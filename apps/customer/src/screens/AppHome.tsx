import { isOpen, serviceStatus, settingValue } from '@marketplace/core'
import {
  Body,
  Button,
  FOCUS,
  Heading,
  HomeBar,
  Icon,
  K,
  Logo,
  Screen,
  Street,
  Tile,
  Title,
  nameOf,
  useCatalogue,
  usePlaceName,
  useTappedNotification,
  useUser,
} from '@marketplace/mobile'
import { useCallback } from 'react'
import { Pressable, Text, View } from 'react-native'
import { nextAndLast, useBookingsQuery, useRepeats } from '../data'
import type { ScreenProps } from '../navigation'
import { useDraft, usePreferences, useStrings } from '../store'
import { BookAgain } from '../ui/BookAgain'
import { NextRepeat } from '../ui/NextRepeat'
import { NextVisit } from '../ui/NextVisit'
import { ServiceTile, useOtherServices } from '../ui/Services'
import { Tabs } from '../ui/Tabs'

/** The home page of the app. The website has its own, in Home.web.tsx. */
export function AppHome({ navigation }: ScreenProps<'Home'>) {
  const { lang, t } = useStrings()
  const cityId = usePreferences((s) => s.cityId)
  const catalogue = useCatalogue()
  const placeName = usePlaceName()
  useTappedNotification(
    useCallback((id: string) => navigation.navigate('Booking', { id }), [navigation]),
  )
  const { next, last } = nextAndLast(useBookingsQuery(useUser()).data)
  const asks = useRepeats()?.next
  const city = catalogue.cities.find((c) => c.id === cityId)
  const cityName = city ? nameOf(city, lang) : ''
  const cleaning = serviceStatus(catalogue, 'home_cleaning', cityId)
  const others = useOtherServices()
  const begin = useDraft((s) => s.begin)
  const book = (express: boolean) => {
    begin(express)
    navigation.navigate('Clean')
  }

  return (
    <Screen
      hero={{
        tone: 'brand',
        top: <HomeBar logo={<Logo />} />,
        under: <Street />,
        children: next ? (
          <NextVisit
            booking={next}
            onOpen={() => navigation.navigate('Booking', { id: next.id })}
          />
        ) : (
          <>
            <Pressable
              role="button"
              onPress={() => navigation.navigate('City')}
              className={`min-h-[44px] flex-row items-center gap-2 self-start rounded-full bg-white px-4 ${FOCUS}`}
            >
              <Icon name="pin" size={19} color={K.brand} />
              <Text className="font-bold text-base text-ink">{placeName(cityId)}</Text>
              <Icon name="down" size={16} weight={2.6} />
            </Pressable>
            {isOpen(cleaning) ? (
              <>
                <Title size="huge">{t.heroTitle}</Title>
                <Body>{t.heroText(settingValue(catalogue.settings, 'free_cancel_hours', cityId))}</Body>
                <Button kind="sun" label={t.book} onPress={() => book(false)} />
                <Button
                  kind="express"
                  icon="bolt"
                  label={t.expressHome}
                  onPress={() => book(true)}
                />
              </>
            ) : (
              <Title>{cleaning === 'paused' ? t.cleaningPaused(cityName) : t.cleaningSoon(cityName)}</Title>
            )}
          </>
        ),
      }}
      tabs={<Tabs />}
    >
      {next && isOpen(cleaning) && (
        <View className="gap-2.5">
          {[false, true].map((express) => (
            <Pressable
              key={String(express)}
              role="button"
              onPress={() => book(express)}
              className={`flex-row items-center gap-3.5 rounded-[26px] p-[18px] ${express ? 'bg-express' : 'bg-sun'} ${FOCUS}`}
            >
              <Tile name={express ? 'bolt' : 'plus'} size={48} bg={K.white} color={K.ink} />
              <Text className="flex-1 font-bold text-lg text-ink">
                {express ? t.expressHome : t.book}
              </Text>
              <Icon name="right" size={20} weight={2.6} />
            </Pressable>
          ))}
        </View>
      )}
      {asks?.map((ask) => (
        <NextRepeat
          key={ask.plan_id}
          next={ask}
          onBooked={(id) => navigation.navigate('Booking', { id })}
        />
      ))}
      {!next && last && !asks?.length && (
        <BookAgain booking={last} onStart={() => navigation.navigate('Time')} />
      )}
      {others.length > 0 && (
        <View className="gap-3">
          <Heading>{t.moreServices}</Heading>
          <View className="-m-[5px] flex-row flex-wrap">
            {others.map((service) => (
              <View key={service.id} className="w-1/2 p-[5px]">
                <ServiceTile service={service} />
              </View>
            ))}
          </View>
        </View>
      )}
    </Screen>
  )
}
