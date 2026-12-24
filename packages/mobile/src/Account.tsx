import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'
import { api } from './connect'
import { errorText, queryClient } from './data'
import { useSharedStrings } from './language'
import { signOut } from './notifications'
import { Body, Button, Card, ErrorText, Heading } from './ui'

// The next person to use this phone must not see what was loaded for this one.
const forget = () => queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'catalogue' })

/** Who is signed in, signing out, and deleting the account, which both app stores ask for. */
export function Account({ email, app }: { email: string; app: 'customer' | 'cleaner' }) {
  const t = useSharedStrings()
  const [asking, setAsking] = useState(false)
  const leave = useMutation({ mutationFn: signOut, onSuccess: forget })
  const remove = useMutation({ mutationFn: () => api.deleteAccount(), onSuccess: forget })
  return (
    <View className="gap-3">
      <Body muted>{t.signedInAs(email)}</Body>
      <ErrorText>{leave.error && errorText(leave.error, t)}</ErrorText>
      <Button kind="plain" label={t.signOut} busy={leave.isPending} onPress={() => leave.mutate()} />
      {asking ? (
        <Card>
          <Heading>{t.deleteAccountTitle}</Heading>
          <Body>{t.deleteAccountText}</Body>
          <Body muted>{app === 'customer' ? t.keptForCustomers : t.keptForCleaners}</Body>
          <ErrorText>{remove.error && errorText(remove.error, t)}</ErrorText>
          <Button
            label={t.deleteAccountConfirm}
            busy={remove.isPending}
            onPress={() => remove.mutate()}
          />
          <Button
            kind="plain"
            label={t.keepAccount}
            disabled={remove.isPending}
            onPress={() => {
              remove.reset()
              setAsking(false)
            }}
          />
        </Card>
      ) : (
        <Button kind="plain" label={t.deleteAccount} onPress={() => setAsking(true)} />
      )}
    </View>
  )
}
