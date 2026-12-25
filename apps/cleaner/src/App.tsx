import './global.css'
import { APP_NAME, DOCUMENT_KINDS, type DocumentKind } from '@marketplace/core'
import { AppShell, CUSTOMER_SITE, type Paths, SiteHeader, type SiteLink, connect, isWeb, useUser } from '@marketplace/mobile'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { useStrings } from './data'
import type { Routes } from './navigation'
import { AvailabilityScreen } from './screens/Availability'
import { ChatScreen } from './screens/Chat'
import { DaysOffScreen } from './screens/DaysOff'
import { DetailsScreen } from './screens/Details'
import { DocumentsScreen } from './screens/Documents'
import { EarningsScreen } from './screens/Earnings'
import { HelpScreen } from './screens/Help'
import { HomeScreen } from './screens/Home'
import { JobScreen } from './screens/Job'
import { OfferScreen } from './screens/Offer'
import { SignedInOnly } from './ui/SignedInOnly'

connect('cleaner')

const Stack = createNativeStackNavigator<Routes>()

const PATHS: Paths = {
  Home: '',
  Details: 'about-you',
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
  Earnings: 'earnings',
  DaysOff: 'days-off',
  Help: 'help',
}
const NAME = `${APP_NAME} Pro`

function Header({ current }: { current: string }) {
  const { t } = useStrings()
  const links: SiteLink[] = [{ label: t.bookAClean, href: CUSTOMER_SITE, wideOnly: true }]
  if (useUser()) links.push({ label: t.earningsShort, screen: 'Earnings' })
  return <SiteHeader name={NAME} current={current} links={links} />
}

export function App() {
  const { t } = useStrings()
  return (
    <AppShell name={NAME} paths={PATHS}>
      <Stack.Navigator
        screenLayout={({ children, route, navigation }) =>
          route.name === 'Home' || route.name === 'Help' ? (
            children
          ) : (
            <SignedInOnly onBack={navigation.goBack}>{children}</SignedInOnly>
          )
        }
        screenOptions={{
          headerShown: isWeb,
          header: ({ route }) => <Header current={route.name} />,
        }}
      >
        <Stack.Screen name="Home" component={HomeScreen} />
        <Stack.Screen name="Details" options={{ title: t.details }} component={DetailsScreen} />
        <Stack.Screen name="Documents" options={{ title: t.myDocuments }} component={DocumentsScreen} />
        <Stack.Screen name="Availability" options={{ title: t.availability }} component={AvailabilityScreen} />
        <Stack.Screen name="Offer" options={{ title: t.newOffer }} component={OfferScreen} />
        <Stack.Screen name="Job" options={{ title: t.job }} component={JobScreen} />
        <Stack.Screen name="Chat" options={{ title: t.messages }} component={ChatScreen} />
        <Stack.Screen name="Earnings" options={{ title: t.earnings }} component={EarningsScreen} />
        <Stack.Screen name="DaysOff" options={{ title: t.daysOff }} component={DaysOffScreen} />
        <Stack.Screen name="Help" options={{ title: t.help }} component={HelpScreen} />
      </Stack.Navigator>
    </AppShell>
  )
}
