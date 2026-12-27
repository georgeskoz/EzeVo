import { Account, LanguageSwitch, Loading, Screen, isWeb, useUser } from '@marketplace/mobile'
import { View } from 'react-native'
import { refreshCleaner, useCleaner, useStrings } from '../data'
import type { ScreenProps } from '../navigation'
import { toReplace } from '../ui/Papers'
import { Rows } from '../ui/Rows'
import { Tabs } from '../ui/Tabs'

export function MeScreen({ navigation }: ScreenProps<'Me'>) {
  const { t } = useStrings()
  const user = useUser()
  const cleaner = useCleaner()
  if (!user || !cleaner) return <Loading failed={false} onRetry={refreshCleaner} />
  const replace = toReplace(cleaner).length > 0
  return (
    <Screen title={cleaner.display_name || t.tabs.Me} tabs={<Tabs />}>
      <Rows
        items={[
          { title: t.availability, onPress: () => navigation.navigate('Availability') },
          {
            title: t.myDocuments,
            note: replace ? t.toFix : undefined,
            strong: replace,
            onPress: () => navigation.navigate('MyDocuments'),
          },
          { title: t.myReviews, onPress: () => navigation.navigate('Reviews') },
          { title: t.help, onPress: () => navigation.navigate('Help') },
        ]}
      />
      {/* The website has it in its menu. */}
      {!isWeb && (
        <View className="items-start">
          <LanguageSwitch />
        </View>
      )}
      <Account email={user.email} app="cleaner" />
    </Screen>
  )
}
