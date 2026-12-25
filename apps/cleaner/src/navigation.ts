import type { DocumentKind } from '@marketplace/core'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'

export type Routes = {
  Home: undefined
  Details: undefined
  Documents: { kinds: DocumentKind[] }
  Availability: undefined
  Offer: { id: string }
  Job: { id: string }
  Chat: { id: string }
  Earnings: undefined
  DaysOff: undefined
  Help: undefined
}

export type ScreenProps<Name extends keyof Routes> = NativeStackScreenProps<Routes, Name>
