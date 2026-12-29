import type { DocumentKind } from '@marketplace/core'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { StepId } from './steps'

export type ProblemKind = 'late' | 'price' | 'no-entry' | 'leave' | 'give-back'

export type Routes = {
  Home: undefined
  /** `returning` is for someone who already has an account: no sign-up progress. */
  SignIn: { returning?: boolean } | undefined
  /** `fix` changes one answer and goes back to the list. */
  Step: { step: StepId; fix?: boolean }
  Documents: { kinds: DocumentKind[] }
  MyDocuments: undefined
  Availability: undefined
  /** `taken` once someone else was faster. */
  Offer: { id: string; taken?: boolean }
  Job: { id: string }
  Problem: { id: string; kind: ProblemKind }
  Chat: { id: string }
  Calendar: undefined
  DaysOff: undefined
  Earnings: undefined
  /** `month` is "2026-12". */
  Statement: { month: string }
  Reviews: undefined
  Me: undefined
  Help: undefined
}

export type ScreenProps<Name extends keyof Routes> = NativeStackScreenProps<Routes, Name>
