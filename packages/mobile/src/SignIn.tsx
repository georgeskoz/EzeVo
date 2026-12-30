import { isReviewer } from '@marketplace/core'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'
import { api, isDemo } from './connect'
import { errorText } from './data'
import { Tile } from './Icon'
import { useLanguage, useSharedStrings } from './language'
import { ProviderSignIn } from './ProviderSignIn'
import { Body, Button, Card, ErrorText, Field, Heading } from './ui'

/** What signing in goes through: an email, then the code that was sent to it. */
export function useSignIn() {
  const t = useSharedStrings()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const address = email.trim().toLowerCase()

  const send = useMutation({ mutationFn: () => api.sendCode(address) })
  const verify = useMutation({
    mutationFn: async () => {
      await api.verifyCode(address, code.trim())
      await api.setLanguage(useLanguage.getState().lang).catch(() => {})
    },
  })

  const withPassword = isReviewer(address)

  return {
    withPassword,
    email,
    setEmail,
    code,
    setCode,
    problem,
    send,
    verify,
    sentText: isDemo ? t.demoCode : withPassword ? t.passwordText : t.codeSent(address),
    submitEmail() {
      const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)
      setProblem(valid ? null : t.emailInvalid)
      if (valid) send.mutate()
    },
    startOver() {
      setCode('')
      verify.reset()
      send.reset()
    },
  }
}

type SigningIn = ReturnType<typeof useSignIn>

export function EmailField({ signIn }: { signIn: SigningIn }) {
  const t = useSharedStrings()
  return (
    <Field
      key="email"
      label={t.email}
      value={signIn.email}
      onChangeText={signIn.setEmail}
      keyboardType="email-address"
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete="email"
      error={signIn.problem}
      onSubmitEditing={signIn.submitEmail}
    />
  )
}

export function CodeField({ signIn }: { signIn: SigningIn }) {
  const t = useSharedStrings()
  if (signIn.withPassword) {
    return (
      <Field
        key="password"
        label={t.password}
        value={signIn.code}
        onChangeText={signIn.setCode}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
        autoFocus
        onSubmitEditing={() => signIn.verify.mutate()}
      />
    )
  }
  return (
    <Field
      key="code"
      label={t.code}
      value={signIn.code}
      onChangeText={signIn.setCode}
      keyboardType="number-pad"
      autoComplete="one-time-code"
      maxLength={6}
      autoFocus
      onSubmitEditing={() => signIn.verify.mutate()}
    />
  )
}

/** Signing in on one card, inside another page. */
export function SignIn() {
  const t = useSharedStrings()
  const signIn = useSignIn()
  const { send, verify } = signIn
  return (
    <Card>
      <View className="flex-row items-center gap-3">
        <Tile name="user" />
        <View className="flex-1">
          <Heading>{t.signIn}</Heading>
        </View>
      </View>
      {send.isSuccess ? (
        <>
          <Body muted>{signIn.sentText}</Body>
          <CodeField signIn={signIn} />
          <ErrorText>{verify.error && errorText(verify.error, t)}</ErrorText>
          <View className="gap-2">
            <Button label={t.confirm} busy={verify.isPending} onPress={() => verify.mutate()} />
            <Button kind="quiet" label={t.otherEmail} onPress={signIn.startOver} />
          </View>
        </>
      ) : (
        <>
          <ProviderSignIn />
          <Body muted>{t.signInText}</Body>
          <EmailField signIn={signIn} />
          <ErrorText>{send.error && errorText(send.error, t)}</ErrorText>
          <Button label={t.sendCode} busy={send.isPending} onPress={signIn.submitEmail} />
        </>
      )}
    </Card>
  )
}
