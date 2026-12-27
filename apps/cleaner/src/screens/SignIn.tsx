import {
  Button,
  CodeField,
  EmailField,
  ErrorText,
  Loading,
  ProviderSignIn,
  errorText,
  useSignIn,
  useUser,
} from '@marketplace/mobile'
import { useEffect } from 'react'
import { useCleanerQuery, useStrings } from '../data'
import type { ScreenProps } from '../navigation'
import { STEPS, missingSteps } from '../steps'
import { StepFrame } from '../ui/StepFrame'

export function SignInScreen({ navigation, route }: ScreenProps<'SignIn'>) {
  const { t } = useStrings()
  const signIn = useSignIn()
  const { send, verify } = signIn
  const user = useUser()
  const cleaner = useCleanerQuery(user)
  const returning = route.params?.returning

  useEffect(() => {
    if (!user || !cleaner.data) return
    // Someone new goes straight on to the first question.
    const isNew =
      cleaner.data.status === 'draft' && missingSteps(cleaner.data).length === STEPS.length
    if (isNew) {
      navigation.reset({
        index: 1,
        routes: [{ name: 'Home' }, { name: 'Step', params: { step: 'name' } }],
      })
    } else navigation.popTo('Home')
  }, [user, cleaner.data, navigation])

  if (user !== null) return <Loading failed={cleaner.isError} onRetry={cleaner.refetch} />
  if (send.isSuccess) {
    return (
      <StepFrame
        step={returning ? undefined : 'code'}
        title={t.ask.code}
        help={signIn.sentText}
        onBack={signIn.startOver}
        footer={
          <>
            <ErrorText>{verify.error && errorText(verify.error, t)}</ErrorText>
            <Button label={t.confirm} busy={verify.isPending} onPress={() => verify.mutate()} />
            <Button kind="quiet" label={t.otherEmail} onPress={signIn.startOver} />
          </>
        }
      >
        <CodeField signIn={signIn} />
      </StepFrame>
    )
  }
  return (
    <StepFrame
      step={returning ? undefined : 'email'}
      title={t.ask.email}
      help={t.signInText}
      onBack={() => navigation.popTo('Home')}
      footer={
        <>
          <ErrorText>{send.error && errorText(send.error, t)}</ErrorText>
          <Button label={t.sendCode} busy={send.isPending} onPress={signIn.submitEmail} />
        </>
      }
    >
      <ProviderSignIn />
      <EmailField signIn={signIn} />
    </StepFrame>
  )
}
