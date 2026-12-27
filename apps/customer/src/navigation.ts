import type { NativeStackScreenProps } from '@react-navigation/native-stack'

export type Routes = {
  Home: undefined
  City: undefined
  Clean: undefined
  Time: undefined
  Place: undefined
  Photos: undefined
  Review: undefined
  Bookings: undefined
  Booking: { id: string }
  Chat: { id: string }
  Focus: { id: string }
  Move: { id: string }
  Cancel: { id: string }
  Report: { id: string; kind: 'missed' | 'damage' }
  Me: undefined
  Offers: { token?: string } | undefined
  Help: undefined
}

export type ScreenProps<Name extends keyof Routes> = NativeStackScreenProps<Routes, Name>
