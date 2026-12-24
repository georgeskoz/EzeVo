import { type Api, createSupabaseApi } from '@marketplace/core'
import { createClient } from '@supabase/supabase-js'
import { Platform } from 'react-native'
import { sessionStorage } from './session-storage'

export const isDemo = process.env.EXPO_PUBLIC_DEMO === '1'

function connect(): Api {
  if (process.env.EXPO_PUBLIC_DEMO === '1') {
    return (require('@marketplace/core/demo') as typeof import('@marketplace/core/demo')).createDemoApi(
      'customer',
    )
  }
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) throw new Error('Copy .env.example to .env and fill it in.')
  return createSupabaseApi(
    createClient(url, key, {
      auth: {
        storage: Platform.OS === 'web' ? undefined : sessionStorage,
        detectSessionInUrl: false,
      },
    }),
  )
}

export const api = connect()
