import type { AdminPart } from '@marketplace/core'
import type { Words } from './lang'

/** The pages of this site. Job roles open each of them, except the team. */
export const PAGES = {
  prices: ['Prices and fees', 'Prix et frais'],
  services: ['Services and cities', 'Services et villes'],
  bookings: ['Bookings', 'Réservations'],
  cleaners: ['Cleaners', 'Préposés'],
  reviews: ['Reviews', 'Avis'],
  payments: ['Payments', 'Paiements'],
  accounting: ['Accounting', 'Comptabilité'],
  promotions: ['Promotions', 'Promotions'],
  team: ['Team', 'Équipe'],
} satisfies Record<AdminPart | 'team', Words>
