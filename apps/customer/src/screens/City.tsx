import { isOpen, serviceStatus } from '@marketplace/core'
import {
  Body,
  Button,
  Note,
  PlacePicker,
  Screen,
  nameOf,
  provinceName,
  taxText,
  useCatalogue,
} from '@marketplace/mobile'
import type { ScreenProps } from '../navigation'
import { usePreferences, useStrings } from '../store'

export function CityScreen({ navigation }: ScreenProps<'City'>) {
  const { lang, t } = useStrings()
  const { cityId, setCity } = usePreferences()
  const catalogue = useCatalogue()
  const city = catalogue.cities.find((c) => c.id === cityId)
  const status = serviceStatus(catalogue, 'home_cleaning', cityId)
  const taxes = city && taxText(catalogue, city.province, lang)
  return (
    <Screen
      title={t.whereHome}
      onBack={navigation.goBack}
      footerFollows
      footer={<Button label={t.next} onPress={navigation.goBack} />}
    >
      <PlacePicker taxes cityId={cityId} onChange={setCity} />
      {city && (
        <Note icon={isOpen(status) ? 'tag' : 'clock'}>
          <Body>
            {isOpen(status)
              ? taxes
                ? t.taxNote(provinceName(city.province, t), taxes)
                : t.noTaxNote
              : status === 'paused'
                ? t.cleaningPaused(nameOf(city, lang))
                : t.cleaningSoon(nameOf(city, lang))}
          </Body>
        </Note>
      )}
    </Screen>
  )
}
