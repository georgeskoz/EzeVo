import { type Category, serviceStatus } from '@marketplace/core'
import { type IconName, K, Tile, nameOf, useCatalogue } from '@marketplace/mobile'
import { Text, View } from 'react-native'
import { usePreferences, useStrings } from '../store'

const ICONS: Record<string, IconName> = {
  handyman: 'wrench',
  lawn_care: 'leaf',
  moving_help: 'truck',
  junk_removal: 'box',
}

/** The other services this city hears about. */
export function useOtherServices(): Category[] {
  const catalogue = useCatalogue()
  const cityId = usePreferences((s) => s.cityId)
  return catalogue.categories.filter(
    (c) => c.id !== 'home_cleaning' && serviceStatus(catalogue, c.id, cityId) !== 'hidden',
  )
}

export function ServiceTile({ service }: { service: Category }) {
  const { lang, t } = useStrings()
  return (
    <View className="flex-1 gap-2.5 rounded-[22px] bg-white p-4 web:max-[359px]:p-3">
      <Tile name={ICONS[service.id] ?? 'sparkle'} bg={K.sunSoft} color={K.ink} />
      <View>
        <Text className="font-bold text-base leading-5 text-ink web:max-[359px]:text-[15px]">{nameOf(service, lang)}</Text>
        <Text className="font-body text-sm text-muted">{t.soon}</Text>
      </View>
    </View>
  )
}
