import {
  Account,
  Avatar,
  HomeBar,
  Links,
  List,
  Loading,
  Logo,
  RatingLine,
  Screen,
  Title,
  api,
  useUser,
} from '@marketplace/mobile'
import { useQuery } from '@tanstack/react-query'
import { View } from 'react-native'
import { refreshCleaner, useCleaner, useStrings } from '../data'
import type { ScreenProps } from '../navigation'
import { ExtraWork } from '../ui/ExtraWork'
import { toReplace } from '../ui/Papers'
import { Tabs } from '../ui/Tabs'

export function MeScreen({ navigation }: ScreenProps<'Me'>) {
  const { t } = useStrings()
  const user = useUser()
  const cleaner = useCleaner()
  const rating = useQuery({
    queryKey: ['my-rating'],
    queryFn: () => api.getMyRating(),
    refetchOnMount: 'always',
  }).data
  if (!user || !cleaner) return <Loading failed={false} onRetry={refreshCleaner} />
  const replace = toReplace(cleaner).length > 0
  const name = cleaner.display_name || t.tabs.Me
  return (
    <Screen
      hero={{
        tone: 'ink',
        top: <HomeBar logo={<Logo />} />,
        children: (
          <View className="flex-row items-center gap-4">
            <Avatar name={name} size={76} />
            <View className="flex-1 gap-1">
              <Title>{name}</Title>
              {rating && <RatingLine rating={rating} />}
            </View>
          </View>
        ),
      }}
      tabs={<Tabs />}
    >
      <List
        items={[
          {
            icon: 'pin',
            title: t.availability,
            onPress: () => navigation.navigate('Availability'),
          },
          {
            icon: 'file',
            title: t.myDocuments,
            note: replace ? t.toFix : undefined,
            look: replace ? 'todo' : undefined,
            onPress: () => navigation.navigate('MyDocuments'),
          },
          { icon: 'heart', title: t.myReviews, onPress: () => navigation.navigate('Reviews') },
          { icon: 'help', title: t.help, onPress: () => navigation.navigate('Help') },
        ]}
      />
      {(cleaner.status === 'approved' || cleaner.status === 'paused') && (
        <ExtraWork cleaner={cleaner} />
      )}
      <Links />
      <Account email={user.email} app="cleaner" />
    </Screen>
  )
}
