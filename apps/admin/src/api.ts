import { type Api, ApiError, type ErrorCode, createSupabaseApi } from '@marketplace/core'
import { createClient } from '@supabase/supabase-js'
import { type Words, t } from './lang'

export const isDemo = import.meta.env.VITE_DEMO === '1'

async function connect(): Promise<Api> {
  if (import.meta.env.VITE_DEMO === '1') {
    return (await import('@marketplace/core/demo')).createDemoApi('admin')
  }
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) throw new Error('Copy .env.example to .env and fill it in.')
  return createSupabaseApi(createClient(url, key, { auth: { detectSessionInUrl: false } }))
}

export const api = await connect()

const MESSAGES: Partial<Record<ErrorCode, Words>> = {
  network: ['Could not reach the server. Check your connection and try again.', 'Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.'],
  wrong_code: ['That code is wrong or has expired.', 'Ce code est erroné ou expiré.'],
  too_many_requests: ['Too many tries. Wait a minute, then try again.', 'Trop d’essais. Attendez une minute, puis réessayez.'],
  not_allowed: ['Your account cannot make this change.', 'Votre compte ne permet pas ce changement.'],
  changed_by_someone_else:
    ['Someone else changed one of these settings after you opened this page. Nothing was saved. Undo your changes to load the latest values.', 'Quelqu’un d’autre a modifié un de ces réglages après l’ouverture de cette page. Rien n’a été enregistré. Annulez vos changements pour charger les dernières valeurs.'],
  value_out_of_range: ['One of the values is not allowed. Nothing was saved.', 'Une des valeurs n’est pas permise. Rien n’a été enregistré.'],
  cleaner_share_above_fee: ['The cleaner’s part cannot be higher than the fee. Nothing was saved.', 'La part du préposé ne peut pas dépasser les frais. Rien n’a été enregistré.'],
  expiry_required: ['Enter the date the insurance ends. It must be in the future.', 'Entrez la date de fin de l’assurance. Elle doit être à venir.'],
  reason_required: ['Write a reason. The person will read it.', 'Écrivez une raison. La personne la lira.'],
  checks_incomplete:
    ['Approve all five documents, call both references and hold the video call first.', 'Approuvez d’abord les cinq documents, appelez les deux références et faites l’appel vidéo.'],
  job_changed: ['Someone else has just changed this. Reload the page to see the latest.', 'Quelqu’un d’autre vient de modifier ceci. Rechargez la page pour voir la dernière version.'],
  photo_missing: ['The receipt did not arrive. Choose the file again.', 'Le reçu n’est pas arrivé. Choisissez le fichier de nouveau.'],
  no_such_user: ['Nobody has signed in with that address yet. Ask them to sign in on this site once.', 'Personne ne s’est encore connecté avec cette adresse. Demandez à la personne de se connecter une fois sur ce site.'],
  not_yourself: ['You cannot change your own access. Another owner can.', 'Vous ne pouvez pas modifier votre propre accès. Un autre propriétaire le peut.'],
  service_not_ready: ['This service is not built yet, so it cannot be opened.', 'Ce service n’est pas encore prêt et ne peut donc pas être ouvert.'],
}

export const errorText = (error: unknown) =>
  t(
    ...((error instanceof ApiError && MESSAGES[error.code]) || [
      'Something went wrong. Please try again.',
      'Un problème est survenu. Veuillez réessayer.',
    ]),
  )
