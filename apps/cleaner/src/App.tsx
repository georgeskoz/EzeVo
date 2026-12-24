import './global.css'
import { AppShell, connect } from '@marketplace/mobile'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import type { Routes } from './navigation'
import { AvailabilityScreen } from './screens/Availability'
import { ChatScreen } from './screens/Chat'
import { DetailsScreen } from './screens/Details'
import { DocumentsScreen } from './screens/Documents'
import { EarningsScreen } from './screens/Earnings'
import { HomeScreen } from './screens/Home'
import { JobScreen } from './screens/Job'
import { OfferScreen } from './screens/Offer'

connect('cleaner')

const Stack = createNativeStackNavigator<Routes>()

export function App() {
  return (
    <AppShell>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Home" component={HomeScreen} />
        <Stack.Screen name="Details" component={DetailsScreen} />
        <Stack.Screen name="Documents" component={DocumentsScreen} />
        <Stack.Screen name="Availability" component={AvailabilityScreen} />
        <Stack.Screen name="Offer" component={OfferScreen} />
        <Stack.Screen name="Job" component={JobScreen} />
        <Stack.Screen name="Chat" component={ChatScreen} />
        <Stack.Screen name="Earnings" component={EarningsScreen} />
      </Stack.Navigator>
    </AppShell>
  )
}
