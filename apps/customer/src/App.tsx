import './global.css'
import { APP_NAME } from '@marketplace/core'
import { AppShell, CLEANER_SITE, SiteHeader, connect, isWeb } from '@marketplace/mobile'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import type { Routes } from './navigation'
import { BookingScreen } from './screens/Booking'
import { BookingsScreen } from './screens/Bookings'
import { ChatScreen } from './screens/Chat'
import { CleanScreen } from './screens/Clean'
import { HelpScreen } from './screens/Help'
import { HomeScreen } from './screens/Home'
import { OffersScreen } from './screens/Offers'
import { ReviewScreen } from './screens/Review'
import { TimeScreen } from './screens/Time'
import { useStrings } from './store'

connect('customer')

const Stack = createNativeStackNavigator<Routes>()

const PATHS = {
  Home: '',
  Clean: 'book',
  Time: 'book/time',
  Review: 'book/review',
  Bookings: 'bookings',
  Booking: 'bookings/:id',
  Chat: 'bookings/:id/messages',
  Offers: 'offers/:token?',
  Help: 'help',
}

export function App() {
  const { t } = useStrings()
  return (
    <AppShell name={APP_NAME} paths={PATHS}>
      <Stack.Navigator
        screenOptions={{
          headerShown: isWeb,
          header: ({ route }) => (
            <SiteHeader
              name={APP_NAME}
              current={route.name}
              links={[
                { label: t.cleanWithUs, href: CLEANER_SITE, wideOnly: true },
                { label: t.myBookings, screen: 'Bookings' },
              ]}
            />
          ),
        }}
      >
        <Stack.Screen name="Home" component={HomeScreen} />
        <Stack.Screen name="Clean" options={{ title: t.yourClean }} component={CleanScreen} />
        <Stack.Screen name="Time" options={{ title: t.timeAndAccess }} component={TimeScreen} />
        <Stack.Screen name="Review" options={{ title: t.review }} component={ReviewScreen} />
        <Stack.Screen name="Bookings" options={{ title: t.myBookings }} component={BookingsScreen} />
        <Stack.Screen name="Booking" options={{ title: t.yourBooking }} component={BookingScreen} />
        <Stack.Screen name="Chat" options={{ title: t.messages }} component={ChatScreen} />
        <Stack.Screen name="Offers" options={{ title: t.offers }} component={OffersScreen} />
        <Stack.Screen name="Help" options={{ title: t.help }} component={HelpScreen} />
      </Stack.Navigator>
    </AppShell>
  )
}
