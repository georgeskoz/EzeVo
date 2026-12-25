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
  not_yourself: ['You cannot change your own access. Another superadmin can.', 'Vous ne pouvez pas modifier votre propre accès. Un autre superadministrateur le peut.'],
  main_account: ['This is the main account. Nobody can change or remove it here.', 'C’est le compte principal. Personne ne peut le modifier ou le retirer ici.'],
  job_role_in_use: ['Someone still has this job role. Give them another one first.', 'Quelqu’un a encore ce rôle. Donnez-lui-en un autre d’abord.'],
  code_taken: ['This code already exists. Choose another one.', 'Ce code existe déjà. Choisissez-en un autre.'],
  promo_ended: ['This promotion is not running, or its last day has passed.', 'Cette promotion n’est pas en cours, ou son dernier jour est passé.'],
  discount_above_share: ['This is more than EzeVo’s share on the smallest clean, so EzeVo would lose money. Lower the discount or raise the smallest price it works for.', 'C’est plus que la part d’EzeVo sur le plus petit ménage, et EzeVo perdrait de l’argent. Baissez le rabais ou augmentez le prix minimum.'],
  address_needed: ['Save your mailing address first. The law asks for it in every offer.', 'Enregistrez d’abord votre adresse postale. La loi la demande dans chaque offre.'],
  sms_not_ready: ['No account for text messages is connected yet.', 'Aucun compte de textos n’est encore connecté.'],
  phone_needed: ['To test a text, first save your own phone number on the “Our offers” page of the website, with the same email.', 'Pour essayer un texto, enregistrez d’abord votre numéro à la page « Nos offres » du site, avec le même courriel.'],
  note_needs_both: ['Write your message in both languages, or in neither.', 'Écrivez votre message dans les deux langues, ou dans aucune.'],
  already_sent: ['This was already sent this way. Create a new promotion to write again.', 'Cette offre a déjà été envoyée ainsi. Créez une nouvelle promotion pour écrire de nouveau.'],
  nobody_to_send: ['Nobody who agreed to receive offers can use this code yet. Nothing was sent.', 'Personne ayant accepté de recevoir des offres ne peut encore utiliser ce code. Rien n’a été envoyé.'],
  service_not_ready: ['This service is not built yet, so it cannot be opened.', 'Ce service n’est pas encore prêt et ne peut donc pas être ouvert.'],
}

export const errorText = (error: unknown) =>
  t(
    ...((error instanceof ApiError && MESSAGES[error.code]) || [
      'Something went wrong. Please try again.',
      'Un problème est survenu. Veuillez réessayer.',
    ]),
  )
