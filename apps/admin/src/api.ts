import { type Api, ApiError, type ErrorCode, createSupabaseApi } from '@marketplace/core'
import { createClient } from '@supabase/supabase-js'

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

const MESSAGES: Partial<Record<ErrorCode, string>> = {
  network: 'Could not reach the server. Check your connection and try again.',
  wrong_code: 'That code is wrong or has expired.',
  too_many_requests: 'Too many tries. Wait a minute, then try again.',
  not_allowed: 'Your account cannot make this change.',
  changed_by_someone_else:
    'Someone else changed one of these settings after you opened this page. Nothing was saved. Undo your changes to load the latest values.',
  value_out_of_range: 'One of the values is not allowed. Nothing was saved.',
  cleaner_share_above_fee: 'The cleaner’s part cannot be higher than the fee. Nothing was saved.',
  expiry_required: 'Enter the date the insurance ends. It must be in the future.',
  reason_required: 'Write a reason. The person will read it.',
  checks_incomplete:
    'Approve all five documents, call both references and hold the video call first.',
  job_changed: 'Someone else has just changed this. Reload the page to see the latest.',
  no_such_user: 'Nobody has signed in with that address yet. Ask them to sign in on this site once.',
  not_yourself: 'You cannot change your own access. Another owner can.',
  service_not_ready: 'This service is not built yet, so it cannot be opened.',
}

export const errorText = (error: unknown) =>
  (error instanceof ApiError && MESSAGES[error.code]) || 'Something went wrong. Please try again.'
