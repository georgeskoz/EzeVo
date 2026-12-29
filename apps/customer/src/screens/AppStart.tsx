import { useIntroReady, useIntroSeen, useUser } from '@marketplace/mobile'
import type { ScreenProps } from '../navigation'
import { AppHome } from './AppHome'
import { CustomerIntro } from './Intro'

/** The home page of the app, after the first screens, which are shown once to someone not signed in. */
export function AppStart(props: ScreenProps<'Home'>) {
  const ready = useIntroReady()
  const seen = useIntroSeen((s) => s.seen)
  const user = useUser()
  if (ready && seen) return <AppHome {...props} />
  if (!ready || user === undefined) return null
  return user ? <AppHome {...props} /> : <CustomerIntro navigation={props.navigation} />
}
