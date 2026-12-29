import {
  Body,
  Button,
  Heading,
  HomeBar,
  type IconName,
  Intro,
  type IntroSlide,
  K,
  Logo,
  Screen,
  Street,
  Tile,
  Title,
  useIntroReady,
  useIntroSeen,
} from '@marketplace/mobile'
import { View } from 'react-native'
import { useStrings } from '../data'
import type { ScreenProps } from '../navigation'

/** The drawings beside "Have these ready", in the order of the words. */
export const READY_ICONS: IconName[] = ['user', 'shield', 'file', 'phone']

/** The big drawing of each first screen, in the order of t.introSlides. */
const SCREEN_ICONS: IconName[] = ['sparkle', 'pin', 'tag', 'bolt', 'calendar', 'user']
/** The small drawings beside each first screen's points. The last screen's points are numbered. */
const POINT_ICONS: IconName[][] = [
  ['pin', 'tag', 'calendar'],
  ['pin', 'clock', 'calendar'],
  ['tag', 'key', 'check'],
  ['bolt', 'user'],
  ['calendar', 'target', 'bank'],
]
const EXPRESS = 3

/** Before signing in: what this is, and what to have ready. The website has its own page. */
export function AppWelcome({ navigation }: Pick<ScreenProps<'Home'>, 'navigation'>) {
  const { t } = useStrings()
  const ready = useIntroReady()
  const { seen, markSeen } = useIntroSeen()
  if (!ready) return null
  if (!seen) {
    // Shown once on a phone. "Have these ready", below, is the last of these screens.
    const slides: IntroSlide[] = t.introSlides.map((copy, i) => ({
      icon: SCREEN_ICONS[i] ?? 'sparkle',
      kicker: copy.kicker,
      title: copy.title,
      text: copy.text,
      hot: i === EXPRESS,
      points: copy.points.map((text, j) =>
        POINT_ICONS[i] ? { text, icon: POINT_ICONS[i][j] } : { text, number: j + 1 },
      ),
    }))
    return <Intro slides={slides} onDone={markSeen} />
  }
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
