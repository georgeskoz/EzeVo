import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from './connect'
import { errorText, queryClient } from './data'
import { Tile } from './Icon'
import { useSharedStrings } from './language'
import { List } from './List'
import { K } from './look'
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
  if (asking) {
    return (
      <Card>
        <Tile name="trash" size={56} bg={K.coral} color={K.danger} />
        <Heading large>{t.deleteAccountTitle}</Heading>
        <Body>{t.deleteAccountText}</Body>
        <Body muted>{app === 'customer' ? t.keptForCustomers : t.keptForCleaners}</Body>
        <ErrorText>{remove.error && errorText(remove.error, t)}</ErrorText>
        <Button
          label={t.keepAccount}
          disabled={remove.isPending}
          onPress={() => {
            remove.reset()
            setAsking(false)
          }}
        />
        <Button
          kind="danger"
          label={t.deleteAccountConfirm}
          busy={remove.isPending}
          onPress={() => remove.mutate()}
        />
      </Card>
    )
  }
  return (
    <>
      <ErrorText>{leave.error && errorText(leave.error, t)}</ErrorText>
      <List
        items={[
          {
            icon: 'signOut',
            title: t.signOut,
            detail: t.signedInAs(email),
            action: true,
            busy: leave.isPending,
            onPress: () => leave.mutate(),
          },
          { icon: 'trash', title: t.deleteAccount, look: 'danger', onPress: () => setAsking(true) },
        ]}
      />
    </>
  )
}
