import { TabBar } from '@marketplace/mobile'
import { useStrings } from '../store'

export function Tabs() {
  const { t } = useStrings()
  return (
    <TabBar
      label={t.mainPages}
      tabs={[
        { screen: 'Home', label: t.homeTab, icon: 'home' },
        { screen: 'Bookings', label: t.bookings, icon: 'calendar' },
        { screen: 'Me', label: t.me, icon: 'user' },
      ]}
    />
  )
}
