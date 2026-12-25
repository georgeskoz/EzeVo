// Builds the website: the admin pages, and the two apps at /customer and /cleaner to try on a phone.
import { execSync } from 'node:child_process'
import { cpSync, rmSync } from 'node:fs'

const { VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY } = process.env
if (!VITE_SUPABASE_URL || !VITE_SUPABASE_PUBLISHABLE_KEY) {
  throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY')
}
const build = (app, env) =>
  execSync(`npm run build -w @marketplace/${app}`, {
    stdio: 'inherit',
    env: { ...process.env, ...env },
  })

rmSync('site', { recursive: true, force: true })
build('admin')
cpSync('apps/admin/dist', 'site', { recursive: true })
for (const app of ['customer', 'cleaner']) {
  build(app, {
    WEB_PATH: `/${app}`,
    EXPO_PUBLIC_SUPABASE_URL: VITE_SUPABASE_URL,
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: VITE_SUPABASE_PUBLISHABLE_KEY,
  })
  cpSync(`apps/${app}/dist`, `site/${app}`, { recursive: true })
}
