import { api } from './connect'

// Browsers get the same news by email.
export function usePhoneNotifications(_app: 'customer' | 'cleaner', _wanted: boolean) {}
export function useTappedNotification(_open: (bookingId: string) => void) {}
export const signOut = () => api.signOut()
