import './global.css'
import { AppShell, connect } from '@marketplace/mobile'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import type { Routes } from './navigation'
import { BookingScreen } from './screens/Booking'
import { BookingsScreen } from './screens/Bookings'
import { ChatScreen } from './screens/Chat'
import { CleanScreen } from './screens/Clean'
import { HomeScreen } from './screens/Home'
import { ReviewScreen } from './screens/Review'
import { TimeScreen } from './screens/Time'

connect('customer')

const Stack = createNativeStackNavigator<Routes>()

export function App() {
  return (
    <AppShell>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Home" component={HomeScreen} />
        <Stack.Screen name="Clean" component={CleanScreen} />
        <Stack.Screen name="Time" component={TimeScreen} />
        <Stack.Screen name="Review" component={ReviewScreen} />
        <Stack.Screen name="Bookings" component={BookingsScreen} />
        <Stack.Screen name="Booking" component={BookingScreen} />
        <Stack.Screen name="Chat" component={ChatScreen} />
      </Stack.Navigator>
    </AppShell>
  )
}
