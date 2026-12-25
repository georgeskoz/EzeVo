import type { ServiceStatus } from '@marketplace/core'
import type { Words } from './lang'

export const STATUS: Record<ServiceStatus, Words> = {
  hidden: ['Hidden', 'Masqué'],
  coming_soon: ['Coming soon', 'Bientôt offert'],
  pilot: ['Pilot', 'Projet pilote'],
  active: ['Active', 'Actif'],
  paused: ['Paused', 'En pause'],
}
