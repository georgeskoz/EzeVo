import { BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque/700Bold'
import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular'
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium'
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold'
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold'
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk/700Bold'
import { type LinkingOptions, NavigationContainer, type PathConfigMap } from '@react-navigation/native'
import { QueryClientProvider } from '@tanstack/react-query'
import { useFonts } from 'expo-font'
import { StatusBar } from 'expo-status-bar'
import { type ReactNode, useEffect } from 'react'
import { View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { queryClient, useCatalogueQuery } from './data'
import { isDemo } from './connect'
import { useLanguage, useSharedStrings } from './language'
import { Body, Loading } from './ui'
import { basePath, isReturnTab, isWeb } from './website'

/** The address of each page, on the website. */
export type Paths = PathConfigMap<Record<string, object | undefined>>

/** A tab that was only open for a page at Stripe. Some browsers do not let it close itself. */
function Returned() {
  const t = useSharedStrings()
  useEffect(() => window.close(), [])
  return (
    <View className="flex-1 items-center justify-center bg-ground p-8">
      <Body>{t.closeTab}</Body>
    </View>
  )
}

function Ready({ children, name, paths }: ShellProps) {
  const lang = useLanguage((s) => s.lang)
  const catalogue = useCatalogueQuery()
  const [fontsLoaded, fontError] = useFonts({
    BricolageGrotesque_700Bold,
    Figtree_400Regular,
    Figtree_500Medium,
    Figtree_600SemiBold,
    Figtree_700Bold,
    SpaceGrotesk_700Bold,
  })
  useEffect(() => {
    if (isWeb) document.documentElement.lang = `${lang}-CA`
  }, [lang])

  if (!catalogue.data || !(fontsLoaded || fontError)) {
    return <Loading failed={catalogue.isError} onRetry={catalogue.refetch} />
  }
  if (isReturnTab()) return <Returned />
  // Phones do not open links in the app, and the preview has no addresses of its own.
  const linking: LinkingOptions<Record<string, object | undefined>> = {
    enabled: isWeb && !isDemo,
    prefixes: [],
    config: { path: basePath, initialRouteName: 'Home', screens: paths },
  }
  return (
    <NavigationContainer
      linking={linking}
      documentTitle={{
        formatter: (options) => (options?.title ? `${options.title} | ${name}` : name),
      }}
    >
      {children}
    </NavigationContainer>
  )
}

interface ShellProps {
  name: string
  paths: Paths
  children: ReactNode
}

/** Everything an app needs around its screens: fonts, prices and places, and navigation. */
export function AppShell(props: ShellProps) {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        <Ready {...props} />
      </QueryClientProvider>
    </SafeAreaProvider>
  )
}
