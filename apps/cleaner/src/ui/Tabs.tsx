import { type IconName, TabBar } from '@marketplace/mobile'
import { useStrings } from '../data'

export const TABS = ['Home', 'Calendar', 'Earnings', 'Me'] as const

const ICONS: Record<(typeof TABS)[number], IconName> = {
  Home: 'work',
  Calendar: 'calendar',
  Earnings: 'chart',
  Me: 'user',
}

export function Tabs() {
  const { t } = useStrings()
  return (
    <TabBar
      label={t.mainPages}
      tabs={TABS.map((screen) => ({ screen, label: t.tabs[screen], icon: ICONS[screen] }))}
    />
  )
}
