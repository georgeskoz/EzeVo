import type { SignInProvider } from '@marketplace/core'
import { useMutation } from '@tanstack/react-query'
import * as Linking from 'expo-linking'
import * as WebBrowser from 'expo-web-browser'
import { View } from 'react-native'
import { api, isDemo } from './connect'
import { errorText } from './data'
import { useSharedStrings } from './language'
import { Body, Button, ErrorText } from './ui'
import { basePath, isWeb } from './website'

/** Shown only once set up, for example EXPO_PUBLIC_SIGN_IN_WITH=apple,google. */
const setting: string = process.env.EXPO_PUBLIC_SIGN_IN_WITH ?? ''
const providers = (isDemo ? [] : setting.split(',')).filter(
  (name): name is SignInProvider => name === 'apple' || name === 'google',
)

// In a browser, this is the small window coming back: hands over the answer and closes it.
if (providers.length > 0) WebBrowser.maybeCompleteAuthSession()

export function ProviderSignIn() {
  const t = useSharedStrings()
  const signIn = useMutation({
    mutationFn: (provider: SignInProvider) => {
      const back = isWeb ? `${window.location.origin}${basePath}/` : Linking.createURL('/')
      return api.signInWith(provider, back, async (address) => {
        const result = await WebBrowser.openAuthSessionAsync(address, back)
        return result.type === 'success' ? result.url : null
      })
    },
  })
  if (providers.length === 0) return null
  return (
    <View className="gap-2.5">
      {providers.map((provider) => (
        <Button
          key={provider}
          kind={provider === 'apple' ? 'dark' : 'plain'}
          label={t.continueWith[provider]}
          busy={signIn.isPending && signIn.variables === provider}
          disabled={signIn.isPending}
          onPress={() => signIn.mutate(provider)}
        />
      ))}
      <ErrorText>{signIn.error && errorText(signIn.error, t)}</ErrorText>
      <Body muted center>
        {t.orWithEmail}
      </Body>
    </View>
  )
}
