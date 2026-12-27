import { List, usePlaceName } from '@marketplace/mobile'
import { usePreferences, useStrings } from '../store'

/** Where the home is, and the way to change it. */
export function PlaceLine({ onChange }: { onChange: () => void }) {
  const { t } = useStrings()
  const cityId = usePreferences((s) => s.cityId)
  const placeName = usePlaceName()
  return (
    <List
      items={[
        {
          icon: 'pin',
          title: placeName(cityId),
          detail: t.canada,
          note: t.change,
          onPress: onChange,
        },
      ]}
    />
  )
}
