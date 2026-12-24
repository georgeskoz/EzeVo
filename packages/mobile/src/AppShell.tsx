import { APP_NAME } from '@marketplace/core'
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular'
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium'
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold'
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold'
import { SpaceGrotesk_600SemiBold } from '@expo-google-fonts/space-grotesk/600SemiBold'
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk/700Bold'
import { NavigationContainer } from '@react-navigation/native'
import { QueryClientProvider } from '@tanstack/react-query'
import { useFonts } from 'expo-font'
import { StatusBar } from 'expo-status-bar'
import { type ReactNode, useEffect } from 'react'
import { Platform } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { queryClient, useCatalogueQuery } from './data'
import { useLanguage } from './language'
import { Loading } from './ui'

function Ready({ children }: { children: ReactNode }) {
  const lang = useLanguage((s) => s.lang)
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
      {children}
    </NavigationContainer>
  )
}

/** Everything an app needs around its screens: fonts, prices and places, and navigation. */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        <Ready>{children}</Ready>
      </QueryClientProvider>
    </SafeAreaProvider>
  )
}
