// Builds both apps for iPhone and sends them to TestFlight. Run on your own computer, because it
// asks for your Expo and Apple passwords. They go to Expo's own tool, never to this script.
//   node scripts/iphone.mjs https://<project>.supabase.co [customer|cleaner]
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'

const [url, only] = process.argv.slice(2)
if (!/^https:\/\/[a-z]{20}\.supabase\.co$/.test(url ?? '')) {
  throw new Error('Add the Supabase address: node scripts/iphone.mjs https://<project>.supabase.co')
}
if (only && !['customer', 'cleaner'].includes(only)) throw new Error('Say customer or cleaner')

// Fixed words and checked values only, because Windows needs a shell to start npx.
function run(command, folder = '.', show = true) {
  const result = spawnSync(command, {
    cwd: folder,
    shell: true,
    stdio: show ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
  })
  return { ok: result.status === 0, text: `${result.stdout ?? ''}${result.stderr ?? ''}` }
}
const eas = (command, folder, show) => run(`npx --yes eas-cli@28.5.0 ${command}`, folder, show)
function must(result, what) {
  if (result.ok) return
  if (result.text) console.error(result.text)
  console.error(`\nStopped: ${what}. Fix it, then run the same line again.`)
  process.exit(1)
}

if (!existsSync('node_modules/expo')) must(run('npm ci'), 'the code could not be installed')

const ask = createInterface({ input: process.stdin, output: process.stdout })
const key = (await ask.question('Paste the Supabase key that starts with sb_publishable_: ')).trim()
ask.close()
if (!/^sb_publishable_[\w-]+$/.test(key)) {
  throw new Error('That is not the publishable key. Never use the secret one here.')
}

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
  must(
    eas('build --platform ios --profile production --auto-submit --no-wait', folder),
    `the ${app} app was not sent to Expo`,
  )
}

console.log('\nExpo is building now, then sends the apps to TestFlight. Copy these lines to Claude:')
for (const app of apps) console.log(`${app}: ${idOf(app)}`)
