import { type Api, createSupabaseApi } from '@marketplace/core'
import { createClient } from '@supabase/supabase-js'
import { Platform } from 'react-native'
import { sessionStorage } from './session-storage'

export const isDemo = process.env.EXPO_PUBLIC_DEMO === '1'

export let api: Api

let app: 'customer' | 'cleaner' = 'customer'
/** EzeVo Pro, the cleaners' app? */
export const isPro = () => app === 'cleaner'

/** Called once, before anything is shown. */
export function connect(role: 'customer' | 'cleaner') {
  app = role
  if (process.env.EXPO_PUBLIC_DEMO === '1') {
    const demo = require('@marketplace/core/demo') as typeof import('@marketplace/core/demo')
    api = demo.createDemoApi(role)
    return
  }
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) throw new Error('Copy .env.example to .env and fill it in.')
  api = createSupabaseApi(
    createClient(url, key, {
      auth: {
        // On the website both apps share one address, and each keeps its own sign-in.
        storageKey: `ezevo-${role}`,
        storage: Platform.OS === 'web' ? undefined : sessionStorage,
        detectSessionInUrl: false,
        flowType: 'pkce',
      },
    }),
  )
}
