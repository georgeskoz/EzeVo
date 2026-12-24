import './global.css'
import { APP_NAME } from '@marketplace/core'
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular'
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium'
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold'
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold'
import { SpaceGrotesk_600SemiBold } from '@expo-google-fonts/space-grotesk/600SemiBold'
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk/700Bold'
import { NavigationContainer } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { QueryClientProvider } from '@tanstack/react-query'
import { useFonts } from 'expo-font'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { Platform } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { queryClient, useCatalogueQuery } from './data'
import type { Routes } from './navigation'
import { BookingScreen } from './screens/Booking'
import { BookingsScreen } from './screens/Bookings'
import { CleanScreen } from './screens/Clean'
import { HomeScreen } from './screens/Home'
import { ReviewScreen } from './screens/Review'
import { TimeScreen } from './screens/Time'
import { usePreferences } from './store'
import { Loading } from './ui'

const Stack = createNativeStackNavigator<Routes>()

function Main() {
  const lang = usePreferences((s) => s.lang)
  const catalogue = useCatalogueQuery()
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
  })
  useEffect(() => {
    if (Platform.OS === 'web') document.documentElement.lang = `${lang}-CA`
  }, [lang])

  if (!catalogue.data || !(fontsLoaded || fontError)) {
    return <Loading failed={catalogue.isError} onRetry={catalogue.refetch} />
  }
  return (
    <NavigationContainer documentTitle={{ formatter: () => APP_NAME }}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Home" component={HomeScreen} />
        <Stack.Screen name="Clean" component={CleanScreen} />
        <Stack.Screen name="Time" component={TimeScreen} />
        <Stack.Screen name="Review" component={ReviewScreen} />
        <Stack.Screen name="Bookings" component={BookingsScreen} />
        <Stack.Screen name="Booking" component={BookingScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  )
}

export function App() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        <Main />
      </QueryClientProvider>
    </SafeAreaProvider>
  )
}
