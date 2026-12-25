// Builds the website into site/: customers at /, cleaners at /pro and the admin pages at /admin.
import { exec } from 'node:child_process'
import { copyFileSync, cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { promisify } from 'node:util'

const { VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY } = process.env
if (!VITE_SUPABASE_URL || !VITE_SUPABASE_PUBLISHABLE_KEY) {
  throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY')
}
const brand = JSON.parse(readFileSync('packages/core/src/brand.json', 'utf8'))
const run = promisify(exec)
const build = async (app, env, options = '') => {
  const { stdout } = await run(`npm run build -w @marketplace/${app}${options}`, {
    env: { ...process.env, ...env },
    maxBuffer: 1e8,
  })
  console.log(stdout)
}

const PAGES = [
  {
    app: 'customer',
    path: '',
    name: brand.name,
    title: `${brand.name}: ménage à domicile, home cleaning`,
    description:
      'Réservez un ménage et voyez le prix complet avant. Book a home clean and see the full price first.',
  },
  {
    app: 'cleaner',
    path: '/pro',
    name: `${brand.name} Pro`,
    title: `${brand.name} Pro: faites des ménages, clean homes with us`,
    description:
      'Choisissez vos secteurs et vos heures. Choose your areas and hours, and see what you receive before you accept.',
  },
]

/** What a browser, a search engine and a phone's home screen want to know. */
function finish({ app, path, name, title, description }) {
  const folder = `site${path}`
  copyFileSync(`apps/${app}/assets/icon.png`, `${folder}/icon.png`)
  writeFileSync(
    `${folder}/app.webmanifest`,
    JSON.stringify({
      name,
      short_name: name,
      start_url: `${path}/`,
      scope: `${path}/`,
      display: 'standalone',
      background_color: '#F4F7FB',
      theme_color: '#FFFFFF',
      icons: [{ src: `${path}/icon.png`, sizes: '1024x1024', type: 'image/png' }],
    }),
  )
  const head = `
    <meta name="description" content="${description}" />
    <meta name="theme-color" content="#FFFFFF" />
    <meta name="apple-mobile-web-app-title" content="${name}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:image" content="https://${brand.domain}${path}/icon.png" />
    <link rel="manifest" href="${path}/app.webmanifest" />
    <link rel="apple-touch-icon" href="${path}/icon.png" />
    <style>#root { height: 100dvh }</style>
  </head>`
  const page = readFileSync(`${folder}/index.html`, 'utf8')
  if (!/<title>.*<\/title>/.test(page)) throw new Error(`${folder}/index.html has no title`)
  writeFileSync(
    `${folder}/index.html`,
    page.replace(/<title>.*<\/title>/, `<title>${title}</title>`).replace('</head>', head),
  )
}

rmSync('site', { recursive: true, force: true })
await Promise.all([
  ...PAGES.map(({ app, path }) =>
    build(app, {
      WEB_PATH: path,
      EXPO_PUBLIC_SUPABASE_URL: VITE_SUPABASE_URL,
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: VITE_SUPABASE_PUBLISHABLE_KEY,
    }),
  ),
  build('admin', {}, ' -- --base=/admin/'),
])
for (const page of PAGES) {
  cpSync(`apps/${page.app}/dist`, `site${page.path}`, { recursive: true })
  finish(page)
}
cpSync('apps/admin/dist', 'site/admin', { recursive: true })
