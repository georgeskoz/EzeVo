import {
  Body,
  Button,
  Heading,
  HomeBar,
  type IconName,
  K,
  Logo,
  Screen,
  Street,
  Tile,
  Title,
} from '@marketplace/mobile'
import { View } from 'react-native'
import { useStrings } from '../data'
import type { ScreenProps } from '../navigation'

/** The drawings beside "Have these ready", in the order of the words. */
export const READY_ICONS: IconName[] = ['user', 'shield', 'file', 'phone']

/** Before signing in: what this is, and what to have ready. The website has its own page. */
export function AppWelcome({ navigation }: Pick<ScreenProps<'Home'>, 'navigation'>) {
  const { t } = useStrings()
  return (
    <Screen
      hero={{
        tone: 'ink',
        top: <HomeBar logo={<Logo />} />,
        under: <Street />,
        children: (
          <>
            <Title size="huge">{t.title}</Title>
            <Body>{t.intro}</Body>
          </>
        ),
      }}
      footer={
        <>
          <Button label={t.start} onPress={() => navigation.navigate('SignIn')} />
          <Button
            kind="quiet"
            label={t.haveAccount}
            onPress={() => navigation.navigate('SignIn', { returning: true })}
          />
        </>
      }
    >
      <Heading>{t.haveReady}</Heading>
      <View className="rounded-[26px] bg-white px-[18px] py-1.5">
        {t.haveReadyList.map((text, i) => (
          <View
            key={text}
            className={`min-h-[62px] flex-row items-center gap-3 py-2.5 ${i ? 'border-t border-line' : ''}`}
          >
            <Tile name={READY_ICONS[i] ?? 'check'} bg={K.sunSoft} />
            <View className="flex-1">
              <Body>{text}</Body>
            </View>
          </View>
        ))}
      </View>
      <Body muted>{t.haveReadyHelp}</Body>
      <Button small kind="quiet" icon="help" label={t.help} onPress={() => navigation.navigate('Help')} />
    </Screen>
  )
}
