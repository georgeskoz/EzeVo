// Prepares both apps for TestFlight, once. Run on your own computer, because it asks for your Expo
// and Apple passwords. They go to Expo's own tool, never to this script.
//   node scripts/iphone.mjs https://<project>.supabase.co sb_publishable_... [customer|cleaner]
// Afterwards, commit the files it changed. The GitHub action "iPhone" then builds and uploads.
//
// This script must never read the keyboard itself: on Windows it would keep it, and the questions
// Expo's tool asks would get no answer.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const [url, key, only] = process.argv.slice(2)
if (!/^https:\/\/[a-z]{20}\.supabase\.co$/.test(url ?? '')) {
  throw new Error('Add the Supabase address: node scripts/iphone.mjs https://<project>.supabase.co sb_publishable_...')
}
if (!/^sb_publishable_[\w-]+$/.test(key ?? '')) {
  throw new Error('After the address, add the publishable key. Never use the secret one here.')
}
if (only && !['customer', 'cleaner'].includes(only)) throw new Error('Say customer or cleaner')

// Fixed words and checked values only, because Windows needs a shell to start npx.
function run(command, folder = '.', show = true, env = {}) {
  const result = spawnSync(command, {
    cwd: folder,
    shell: true,
    env: { ...process.env, ...env },
    stdio: show ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
  })
  return { ok: result.status === 0, text: `${result.stdout ?? ''}${result.stderr ?? ''}` }
}
const eas = (command, folder, show, env) =>
  run(`npx --yes eas-cli@28.5.0 ${command}`, folder, show, env)
const appNumber = join(mkdtempSync(join(tmpdir(), 'iphone-')), 'app-number')
const stop = fileURLToPath(new URL('./iphone-stop.cjs', import.meta.url)).replaceAll('\\', '/')
const questionsOnly = {
  NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require "${stop}"`.trim(),
  IPHONE_APP_NUMBER: appNumber,
}
function must(result, what) {
  if (result.ok) return
  if (result.text) console.error(result.text)
  console.error(`\nStopped: ${what}. Fix it, then run the same line again.`)
  process.exit(1)
}

if (!existsSync('node_modules/expo')) must(run('npm ci'), 'the code could not be installed')

if (!eas('whoami', '.', false).ok) must(eas('login'), 'you are not signed in to Expo')

const projectOf = (app) => `apps/${app}/expo-project.json`
const idOf = (app) => JSON.parse(readFileSync(projectOf(app), 'utf8')).id
const apps = only ? [only] : ['customer', 'cleaner']

for (const app of apps) {
  const folder = `apps/${app}`
  console.log(`\n--- The ${app} app ---`)
  if (!idOf(app)) {
    // It makes the project, then stops because it cannot write the number into our settings.
    const { text } = eas('init --force --non-interactive', folder, false)
    const id = text.match(/"projectId":\s*"([0-9a-f-]{36})"/)?.[1]
    if (!id) must({ ok: false, text }, 'Expo did not make a project')
    writeFileSync(projectOf(app), `{ "id": "${id}" }\n`)
  }
  for (const [name, value] of [
    ['EXPO_PUBLIC_SUPABASE_URL', url],
    ['EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY', key],
  ]) {
    must(
      eas(
        `env:set production --name ${name} --value ${value} --visibility plaintext --non-interactive`,
        folder,
        false,
      ),
      'Expo did not save the settings',
    )
  }
  console.log('\nFirst, the signing.')
  must(
    eas('build --platform ios --profile production --no-wait', folder, true, questionsOnly),
    `the signing of the ${app} app is not ready`,
  )
  const settings = JSON.parse(readFileSync(`${folder}/eas.json`, 'utf8'))
  if (!settings.submit.production.ios?.ascAppId) {
    console.log("\nNow the app's place at Apple.")
    must(
      // Nothing is at this address, and nothing is fetched from it.
      eas('submit --platform ios --profile production --url https://ezevo.ca/none.ipa', folder, true, questionsOnly),
      `the ${app} app has no place at Apple yet`,
    )
    const ascAppId = readFileSync(appNumber, 'utf8')
    if (!/^\d+$/.test(ascAppId)) must({ ok: false, text: '' }, 'Apple gave no number for the app')
    settings.submit.production = { ios: { ascAppId } }
    writeFileSync(`${folder}/eas.json`, `${JSON.stringify(settings, null, 2)}\n`)
  }
}

console.log('\nDone. Everything is ready to be built. Copy these lines to Claude:')
for (const app of apps) {
  const { submit } = JSON.parse(readFileSync(`apps/${app}/eas.json`, 'utf8'))
  console.log(`${app}: ${idOf(app)} ${submit.production.ios.ascAppId}`)
}
