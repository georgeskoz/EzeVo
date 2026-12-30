import { settingValue } from '@marketplace/core'
import {
  Account,
  Avatar,
  Body,
  Heading,
  Links,
  List,
  Loading,
  Screen,
  SignIn,
  api,
  isSite,
  useCatalogue,
  useLanguage,
  useUser,
} from '@marketplace/mobile'
import { View } from 'react-native'
import { useBookingsQuery, useMailingAddress } from '../data'
import type { ScreenProps } from '../navigation'
import { usePreferences, useStrings } from '../store'
import { AutoRepeat } from '../ui/AutoRepeat'
import { PaymentCard } from '../ui/PaymentCard'
import { Tabs } from '../ui/Tabs'

export function MeScreen({ navigation }: ScreenProps<'Me'>) {
  const { lang, t } = useStrings()
  const setLang = useLanguage((s) => s.setLang)
  const user = useUser()
  const name = useBookingsQuery(user).data?.[0]?.contact_name
  const cityId = usePreferences((s) => s.cityId)
  const { settings, paymentMode } = useCatalogue()
  const address = useMailingAddress()
  if (user === undefined) return <Loading failed={false} onRetry={() => {}} />
  const other = lang === 'fr' ? 'en' : 'fr'
  return (
    <Screen
      title={t.me}
      onBack={isSite ? navigation.goBack : undefined}
      tabs={!isSite && <Tabs />}
    >
      {user ? (
        <View className="flex-row items-center gap-3.5">
          <Avatar name={name ?? user.email} size={64} />
          <View className="flex-1">
            {name && <Heading large>{name}</Heading>}
            <Body muted>{user.email}</Body>
          </View>
        </View>
      ) : (
        <>
          <Body>{t.signInForMe}</Body>
          <SignIn />
        </>
      )}
      {user && paymentMode !== 'off' && (
        <PaymentCard
          user={user}
          help={t.cardHelp(settingValue(settings, 'free_cancel_hours', cityId))}
        />
      )}
      {user && <AutoRepeat />}
      <List
        items={[
          !!address && {
            icon: 'tag',
            title: t.offers,
            onPress: () => navigation.navigate('Offers'),
          },
          { icon: 'help', title: t.help, onPress: () => navigation.navigate('Help') },
          {
            icon: 'globe',
            title: t.language,
            note: other === 'fr' ? 'Français' : 'English',
            action: true,
            onPress: () => {
              setLang(other)
              api.setLanguage(other).catch(() => {})
            },
          },
        ]}
      />
      <Links />
      {user && <Account email={user.email} app="customer" />}
    </Screen>
  )
}
