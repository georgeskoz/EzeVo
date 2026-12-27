import './global.css'
import { APP_NAME } from '@marketplace/core'
import { AppShell, CLEANER_SITE, SiteHeader, connect, isSite } from '@marketplace/mobile'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import type { Routes } from './navigation'
import { BookingScreen } from './screens/Booking'
import { BookingsScreen } from './screens/Bookings'
import { CancelScreen } from './screens/Cancel'
import { ChatScreen } from './screens/Chat'
import { CityScreen } from './screens/City'
import { CleanScreen } from './screens/Clean'
import { FocusScreen } from './screens/Focus'
import { HelpScreen } from './screens/Help'
import { HomeScreen } from './screens/Home'
import { MeScreen } from './screens/Me'
import { MoveScreen } from './screens/Move'
import { OffersScreen } from './screens/Offers'
import { PhotosScreen } from './screens/Photos'
import { PlaceScreen } from './screens/Place'
import { ReportScreen } from './screens/Report'
import { ReviewScreen } from './screens/Review'
import { TimeScreen } from './screens/Time'
import { useStrings } from './store'

connect('customer')

const Stack = createNativeStackNavigator<Routes>()

const PATHS = {
  Home: '',
  City: 'city',
  Clean: 'book',
  Time: 'book/time',
  Place: 'book/place',
  Photos: 'book/photos',
  Review: 'book/review',
  Bookings: 'bookings',
  Booking: 'bookings/:id',
  Chat: 'bookings/:id/messages',
  Focus: 'bookings/:id/what-matters',
  Move: 'bookings/:id/move',
  Cancel: 'bookings/:id/cancel',
  Report: 'bookings/:id/report/:kind',
  Me: 'me',
  Offers: 'offers/:token?',
  Help: 'help',
}

export function App() {
  const { t } = useStrings()
  return (
    <AppShell name={APP_NAME} paths={PATHS}>
      <Stack.Navigator
        screenOptions={{
          headerShown: isSite,
          header: ({ route }) => (
            <SiteHeader
              current={route.name}
              tone={route.name === 'Home' ? 'brand' : undefined}
              links={[
                { label: t.cleanWithUs, href: CLEANER_SITE, wideOnly: true },
                { label: t.myBookings, screen: 'Bookings', icon: 'calendar' },
                { label: t.me, screen: 'Me', icon: 'user' },
              ]}
            />
          ),
        }}
      >
        <Stack.Screen name="Home" component={HomeScreen} />
        <Stack.Screen name="City" options={{ title: t.whereHome }} component={CityScreen} />
        <Stack.Screen name="Clean" options={{ title: t.yourClean }} component={CleanScreen} />
        <Stack.Screen name="Time" options={{ title: t.dayAndTime }} component={TimeScreen} />
        <Stack.Screen name="Place" options={{ title: t.yourHome }} component={PlaceScreen} />
        <Stack.Screen name="Photos" options={{ title: t.photos }} component={PhotosScreen} />
        <Stack.Screen name="Review" options={{ title: t.review }} component={ReviewScreen} />
        <Stack.Screen name="Bookings" options={{ title: t.myBookings }} component={BookingsScreen} />
        <Stack.Screen name="Booking" options={{ title: t.yourBooking }} component={BookingScreen} />
        <Stack.Screen name="Chat" options={{ title: t.messages }} component={ChatScreen} />
        <Stack.Screen name="Focus" options={{ title: t.mattersMost }} component={FocusScreen} />
        <Stack.Screen name="Move" options={{ title: t.moveVisit }} component={MoveScreen} />
        <Stack.Screen name="Cancel" options={{ title: t.cancel }} component={CancelScreen} />
        <Stack.Screen name="Report" options={{ title: t.tellUs }} component={ReportScreen} />
        <Stack.Screen name="Me" options={{ title: t.me }} component={MeScreen} />
        <Stack.Screen name="Offers" options={{ title: t.offers }} component={OffersScreen} />
        <Stack.Screen name="Help" options={{ title: t.help }} component={HelpScreen} />
      </Stack.Navigator>
    </AppShell>
  )
}
