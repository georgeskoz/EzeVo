import './global.css'
import { APP_NAME, DOCUMENT_KINDS, type DocumentKind } from '@marketplace/core'
import { AppShell, CUSTOMER_SITE, type Paths, SiteHeader, connect, isSite } from '@marketplace/mobile'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { useCleaner, useStrings } from './data'
import type { ProblemKind, Routes } from './navigation'
import { AvailabilityScreen } from './screens/Availability'
import { CalendarScreen, DaysOffScreen } from './screens/Calendar'
import { ChatScreen } from './screens/Chat'
import { DocumentsScreen } from './screens/Documents'
import { EarningsScreen } from './screens/Earnings'
import { StatementScreen } from './screens/Statement'
import { HelpScreen } from './screens/Help'
import { HomeScreen, homeTone } from './screens/Home'
import { JobScreen } from './screens/Job'
import { MeScreen } from './screens/Me'
import { MyDocumentsScreen } from './screens/MyDocuments'
import { OfferScreen } from './screens/Offer'
import { PROBLEMS, ProblemScreen } from './screens/Problem'
import { ReviewsScreen } from './screens/Reviews'
import { SignInScreen } from './screens/SignIn'
import { StepScreen } from './screens/Step'
import { isStep } from './steps'
import { SignedInOnly } from './ui/SignedInOnly'
import { TABS } from './ui/Tabs'

connect('cleaner')

const Stack = createNativeStackNavigator<Routes>()

const PATHS: Paths = {
  Home: '',
  SignIn: { path: 'sign-in', parse: { returning: (text: string) => text === 'true' } },
  Step: {
    path: 'sign-up/:step',
    parse: {
      step: (text: string) => (isStep(text) ? text : 'name'),
      fix: (text: string) => text === 'true',
    },
  },
  MyDocuments: 'documents',
  Documents: {
    path: 'documents/:kinds',
    parse: {
      kinds: (text: string) => {
        const kinds = text.split(',').filter((k) => DOCUMENT_KINDS.includes(k as DocumentKind))
        return kinds.length > 0 ? kinds : ['id', 'selfie']
      },
    },
    stringify: { kinds: (kinds: DocumentKind[]) => kinds.join(',') },
  },
  Availability: 'hours',
  Offer: 'offers/:id',
  Job: 'jobs/:id',
  Chat: 'jobs/:id/messages',
  Problem: {
    path: 'jobs/:id/problem/:kind',
    parse: {
      kind: (text: string) => (PROBLEMS.includes(text as ProblemKind) ? text : 'late'),
    },
  },
  Calendar: 'calendar',
  DaysOff: 'calendar/days-off',
  Earnings: 'earnings',
  Statement: 'statement/:month',
  Reviews: 'reviews',
  Me: 'me',
  Help: 'help',
}
const OPEN_TO_ALL: (keyof Routes)[] = ['Home', 'SignIn', 'Help']
const NAME = `${APP_NAME} Pro`

function Header({ current }: { current: string }) {
  const { t } = useStrings()
  const status = useCleaner()?.status
  // On a phone, these are along the bottom of the page.
  const pages = status === 'approved' || status === 'paused' ? TABS : []
  const links = [
    ...pages.map((screen) => ({ label: t.tabs[screen], screen, wideOnly: true })),
    { label: t.bookAClean, href: CUSTOMER_SITE, wideOnly: true },
  ]
  // These two have a coloured top.
  const tone = current === 'Home' || (current === 'Me' && status) ? homeTone(status) : undefined
  return <SiteHeader current={current} links={links} tone={tone} />
}

export function App() {
  const { t } = useStrings()
  return (
    <AppShell name={NAME} paths={PATHS}>
      <Stack.Navigator
        screenLayout={({ children, route, navigation }) =>
          OPEN_TO_ALL.includes(route.name) ? (
            children
          ) : (
            <SignedInOnly
              onBack={navigation.goBack}
              onSignedOut={() => navigation.popTo('Home')}
            >
              {children}
            </SignedInOnly>
          )
        }
        screenOptions={{
          headerShown: isSite,
          header: ({ route }) => <Header current={route.name} />,
        }}
      >
        <Stack.Screen name="Home" component={HomeScreen} />
        <Stack.Screen name="SignIn" options={{ title: t.signIn }} component={SignInScreen} />
        <Stack.Screen
          name="Step"
          options={({ route }) => ({ title: t.ask[route.params.step] })}
          component={StepScreen}
        />
        <Stack.Screen name="MyDocuments" options={{ title: t.myDocuments }} component={MyDocumentsScreen} />
        <Stack.Screen name="Documents" options={{ title: t.myDocuments }} component={DocumentsScreen} />
        <Stack.Screen name="Availability" options={{ title: t.availability }} component={AvailabilityScreen} />
        <Stack.Screen name="Offer" options={{ title: t.newOffer }} component={OfferScreen} />
        <Stack.Screen name="Job" options={{ title: t.job }} component={JobScreen} />
        <Stack.Screen name="Chat" options={{ title: t.messages }} component={ChatScreen} />
        <Stack.Screen
          name="Problem"
          options={{ title: t.job }}
          component={ProblemScreen}
        />
        <Stack.Screen name="DaysOff" options={{ title: t.daysOff }} component={DaysOffScreen} />
        <Stack.Screen name="Reviews" options={{ title: t.myReviews }} component={ReviewsScreen} />
        <Stack.Group screenOptions={{ animation: 'none' }}>
          <Stack.Screen name="Calendar" options={{ title: t.tabs.Calendar }} component={CalendarScreen} />
          <Stack.Screen name="Earnings" options={{ title: t.tabs.Earnings }} component={EarningsScreen} />
          <Stack.Screen name="Me" options={{ title: t.tabs.Me }} component={MeScreen} />
        </Stack.Group>
        <Stack.Screen name="Statement" options={{ title: t.statement }} component={StatementScreen} />
        <Stack.Screen name="Help" options={{ title: t.help }} component={HelpScreen} />
      </Stack.Navigator>
    </AppShell>
  )
}
