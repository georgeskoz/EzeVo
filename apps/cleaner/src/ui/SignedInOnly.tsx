import { Screen, SignIn, useUser } from '@marketplace/mobile'
import type { ReactNode } from 'react'
import { useStrings } from '../data'

/** Someone may open the address of a page before signing in. */
export function SignedInOnly(props: { onBack: () => void; children: ReactNode }) {
  const { t } = useStrings()
  if (useUser() !== null) return props.children
  return (
    <Screen title={t.title} onBack={props.onBack}>
      <SignIn />
    </Screen>
  )
}
