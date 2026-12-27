import { Screen, SignIn, useUser } from '@marketplace/mobile'
import { type ReactNode, useEffect, useRef } from 'react'
import { useStrings } from '../data'

/** Someone may open the address of a page before signing in. Signing out leads to the first page. */
export function SignedInOnly(props: {
  onBack: () => void
  onSignedOut: () => void
  children: ReactNode
}) {
  const { t } = useStrings()
  const user = useUser()
  const { onSignedOut } = props
  const before = useRef(user)
  useEffect(() => {
    if (before.current && user === null) onSignedOut()
    before.current = user
  }, [user, onSignedOut])
  if (user !== null) return props.children
  return (
    <Screen title={t.title} onBack={props.onBack}>
      <SignIn />
    </Screen>
  )
}
