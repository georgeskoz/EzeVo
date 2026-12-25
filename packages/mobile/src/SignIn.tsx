import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'
import { api, isDemo } from './connect'
import { errorText } from './data'
import { useLanguage, useSharedStrings } from './language'
import { ProviderSignIn } from './ProviderSignIn'
import { Body, Button, Card, ErrorText, Field, Heading } from './ui'

/** Email, then the code that was sent to it. */
export function SignIn() {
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

  function submitEmail() {
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)
    setProblem(valid ? null : t.emailInvalid)
    if (valid) send.mutate()
  }

  return (
    <Card>
      <Heading>{t.signIn}</Heading>
      {send.isSuccess ? (
        <>
          <Body muted>{isDemo ? t.demoCode : t.codeSent(address)}</Body>
          <Field
            key="code"
            label={t.code}
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            maxLength={6}
            autoFocus
            onSubmitEditing={() => verify.mutate()}
          />
          <ErrorText>{verify.error && errorText(verify.error, t)}</ErrorText>
          <View className="gap-2">
            <Button label={t.confirm} busy={verify.isPending} onPress={() => verify.mutate()} />
            <Button
              kind="plain"
              label={t.otherEmail}
              onPress={() => {
                setCode('')
                verify.reset()
                send.reset()
              }}
            />
          </View>
        </>
      ) : (
        <>
          <ProviderSignIn />
          <Body muted>{t.signInText}</Body>
          <Field
            key="email"
            label={t.email}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            error={problem}
            onSubmitEditing={submitEmail}
          />
          <ErrorText>{send.error && errorText(send.error, t)}</ErrorText>
          <Button label={t.sendCode} busy={send.isPending} onPress={submitEmail} />
        </>
      )}
    </Card>
  )
}
