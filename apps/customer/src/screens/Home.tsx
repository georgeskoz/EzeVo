import { APP_NAME, isOpen, serviceStatus, settingValue } from '@marketplace/core'
import {
  Button,
  Choices,
  Heading,
  LanguageSwitch,
  Screen,
  nameOf,
  useCatalogue,
  useTappedNotification,
  useUser,
} from '@marketplace/mobile'
import { useCallback } from 'react'
import { Text, View } from 'react-native'
import { nextAndLast, useBookingsQuery } from '../data'
import type { ScreenProps } from '../navigation'
import { usePreferences, useStrings } from '../store'
import { BookAgain, NextVisit } from '../ui/YourVisits'

export function HomeScreen({ navigation }: ScreenProps<'Home'>) {
  const { lang, t } = useStrings()
  const { cityId, setCity } = usePreferences()
  const catalogue = useCatalogue()
  useTappedNotification(
    useCallback((id: string) => navigation.navigate('Booking', { id }), [navigation]),
  )
  const { next, last } = nextAndLast(useBookingsQuery(useUser()).data)
  const city = catalogue.cities.find((c) => c.id === cityId)
  const cityName = city ? nameOf(city, lang) : ''
  const cleaning = serviceStatus(catalogue, 'home_cleaning', cityId)
  const others = catalogue.categories.filter(
    (c) => c.id !== 'home_cleaning' && serviceStatus(catalogue, c.id, cityId) !== 'hidden',
  )

  return (
    <Screen
      footer={
        <View className="flex-row gap-3">
          <View className="flex-[2]">
            <Button
              kind="plain"
              label={t.myBookings}
              onPress={() => navigation.navigate('Bookings')}
            />
          </View>
          <View className="flex-1">
            <Button kind="plain" label={t.help} onPress={() => navigation.navigate('Help')} />
          </View>
        </View>
      }
    >
      <View className="flex-row items-center justify-between">
        <Text className="font-display text-2xl text-brand">{APP_NAME}</Text>
        <LanguageSwitch />
      </View>

      {next && (
        <NextVisit
          booking={next}
          onOpen={() => navigation.navigate('Booking', { id: next.id })}
        />
      )}
      {!next && last && <BookAgain booking={last} onStart={() => navigation.navigate('Time')} />}

      <Choices
        label={t.yourCity}
        columns={2}
        value={cityId}
        onChange={setCity}
        options={catalogue.cities.map((c) => ({
          value: c.id,
          label: nameOf(c, lang),
          detail: isOpen(serviceStatus(catalogue, 'home_cleaning', c.id)) ? undefined : t.comingSoon,
        }))}
      />

      {cleaning !== 'hidden' && (
        <View className="gap-3.5 rounded-[20px] bg-sun p-[22px]">
          {isOpen(cleaning) ? (
            <>
              <Text role="heading" className="font-display text-[32px] leading-[35px] text-ink">
                {t.heroTitle}
              </Text>
              <Text className="font-body text-base leading-[23px] text-ink">
                {t.heroText(settingValue(catalogue.settings, 'free_cancel_hours', cityId))}
              </Text>
              <Button kind="dark" label={t.book} onPress={() => navigation.navigate('Clean')} />
            </>
          ) : (
            <Text role="heading" className="font-display text-[26px] leading-[30px] text-ink">
              {cleaning === 'paused' ? t.cleaningPaused(cityName) : t.cleaningSoon(cityName)}
            </Text>
          )}
        </View>
      )}

      {others.length > 0 && (
        <View className="gap-3">
          <Heading>{t.moreServices}</Heading>
          <View className="-m-1.5 flex-row flex-wrap">
            {others.map((c) => (
              <View key={c.id} className="w-1/2 p-1.5">
                <View className="flex-1 gap-1 rounded-[14px] border border-line bg-white p-3.5">
                  <Text className="font-semibold text-base text-ink">{nameOf(c, lang)}</Text>
                  <Text className="font-body text-[15px] text-muted">{t.comingSoon}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      )}
    </Screen>
  )
}
