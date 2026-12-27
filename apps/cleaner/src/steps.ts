import type { Cleaner, DocumentKind } from '@marketplace/core'
import { isInPlace } from './data'

/** What the sign-up asks, in order: one short question to a page, in three parts. */
export const STEPS = [
  { id: 'name', part: 0 },
  { id: 'contact', part: 0 },
  { id: 'references', part: 0 },
  { id: 'areas', part: 1 },
  { id: 'hours', part: 1 },
  { id: 'kit', part: 1 },
  { id: 'id', part: 2 },
  { id: 'selfie', part: 2 },
  { id: 'profile_photo', part: 2 },
  { id: 'record_check', part: 2 },
  { id: 'insurance', part: 2 },
] as const

/** The tax number is optional, so it is only on the list at the end. */
export type StepId = (typeof STEPS)[number]['id'] | 'hst'

export const isStep = (id: string): id is StepId => id === 'hst' || STEPS.some((s) => s.id === id)

export function isDone(cleaner: Cleaner, step: StepId): boolean {
  switch (step) {
    case 'name':
      return !!cleaner.display_name && !!cleaner.legal_name
    case 'contact':
      return !!cleaner.phone && !!cleaner.birth_date && !!cleaner.home_address
    case 'references':
      return cleaner.reference_contacts.length >= 2
    case 'areas':
      return cleaner.areas.length > 0
    case 'hours':
      return cleaner.slots.length > 0
    case 'kit':
      return cleaner.languages.length > 0
    case 'hst':
      return !!cleaner.hst_number
    default:
      return isInPlace(cleaner, step satisfies DocumentKind)
  }
}

export const missingSteps = (cleaner: Cleaner) =>
  STEPS.map((s) => s.id).filter((id) => !isDone(cleaner, id))

/** The next question still open after this one. */
export function nextStep(cleaner: Cleaner, step: StepId, justDone: StepId[]) {
  const from = STEPS.findIndex((s) => s.id === step)
  return STEPS.slice(from + 1).find((s) => !justDone.includes(s.id) && !isDone(cleaner, s.id))?.id
}
