import { settingValue } from '@marketplace/core'
import { Button, type IconName, Intro, type IntroSlide, useCatalogue, useIntroSeen } from '@marketplace/mobile'
import type { ScreenProps } from '../navigation'
import { usePreferences, useStrings } from '../store'

/** The big drawing of each screen, in the order of t.introSlides. */
const SCREEN_ICONS: IconName[] = ['home', 'pin', 'tag', 'shield', 'bolt', 'chat', 'sparkle']
/** The small drawings beside each screen's points. */
const POINT_ICONS: IconName[][] = [
  ['sparkle', 'tag', 'shield'],
  ['pin', 'pin', 'pin'],
  ['home', 'plus', 'tag'],
  ['user', 'shield', 'file', 'phone'],
  ['bolt', 'clock', 'check'],
  ['chat', 'repeat', 'help', 'heart'],
  ['user', 'key', 'card'],
]
const WHERE = 1
const PRICE = 2
const EXPRESS = 4
const READY = 6

/** The first screens of the app, shown once on a phone to someone who is not signed in. */
export function CustomerIntro({ navigation }: Pick<ScreenProps<'Home'>, 'navigation'>) {
  const { t } = useStrings()
  const catalogue = useCatalogue()
  const cityId = usePreferences((s) => s.cityId)
  const markSeen = useIntroSeen((s) => s.markSeen)
  // The same number decides free cancelling and when the card is held.
  const hours = settingValue(catalogue.settings, 'free_cancel_hours', cityId)
  const slides: IntroSlide[] = t.introSlides.map((copy, i) => {
    const points = i === READY ? [...copy.points, t.paymentLater(hours)] : copy.points
    return {
      icon: SCREEN_ICONS[i] ?? 'sparkle',
      kicker: copy.kicker,
      title: copy.title,
      text: copy.text,
      hot: i === EXPRESS,
      note: i === WHERE ? t.introCountrySoon : i === PRICE ? t.introCancel(hours) : undefined,
      points: points.map((text, j) => ({ text, icon: POINT_ICONS[i]?.[j], label: copy.labels?.[j] })),
    }
  })
  const leave = (to: 'City' | 'Me') => {
    markSeen()
    navigation.navigate(to)
  }
  return (
    <Intro
      slides={slides}
      onDone={markSeen}
      finish={
        <>
          <Button kind="sun" label={t.introFirst} onPress={() => leave('City')} />
          <Button kind="quiet" label={t.introHaveAccount} onPress={() => leave('Me')} />
        </>
      }
    />
  )
}
