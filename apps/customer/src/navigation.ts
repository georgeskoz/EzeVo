import type { NativeStackScreenProps } from '@react-navigation/native-stack'

export type Routes = {
  Home: undefined
  Clean: undefined
  Time: undefined
  Review: undefined
  Bookings: undefined
  Booking: { id: string }
  Chat: { id: string }
  Offers: { token?: string } | undefined
  Help: undefined
}

export type ScreenProps<Name extends keyof Routes> = NativeStackScreenProps<Routes, Name>
