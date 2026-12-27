// Builds everything in demo mode into preview/dist, as plain files that work from any folder: the
// website (customer, cleaner, admin), and the two phone apps as they look in a browser.
//   node preview/build.mjs [part ...]   builds only those parts
import { spawn } from 'node:child_process'
import { copyFileSync, globSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const here = import.meta.dirname
const out = join(here, 'dist')
const PARTS = ['customer', 'cleaner', 'admin', 'customer-app', 'cleaner-app']
const chosen = process.argv.length > 2 ? process.argv.slice(2) : PARTS
for (const part of chosen) rmSync(join(out, part), { recursive: true, force: true })

const run = (command, cwd, env) =>
  new Promise((resolve, reject) => {
    spawn(command, { cwd: join(here, cwd), shell: true, stdio: 'inherit', env: { ...process.env, ...env } })
      .on('exit', (code) => (code ? reject(new Error(`${command} failed`)) : resolve()))
  })
const build = (part) => {
  if (part === 'admin') {
    return run(`npx vite build --outDir "${out}/admin"`, '../apps/admin', { VITE_DEMO: '1' })
  }
  const app = part.replace('-app', '')
  return run(`npx expo export --platform web --output-dir "${out}/${part}"`, `../apps/${app}`, {
    EXPO_PUBLIC_DEMO: '1',
    EXPO_PUBLIC_APP_LOOK: part === app ? '' : '1',
  })
}
// Two builds of one app share a cache, so they take turns.
await Promise.all(
  ['customer', 'cleaner', 'admin'].map(async (app) => {
    for (const part of chosen.filter((x) => x.replace('-app', '') === app)) await build(part)
  }),
)

// Expo writes addresses from the site root; make them relative to the page.
for (const file of globSync(`${out}/{customer,cleaner}{,-app}/**/*.{html,js}`)) {
  const text = readFileSync(file, 'utf8')
  writeFileSync(file, text.replace(/(["'`])\/(_expo\/|assets\/|favicon\.ico)/g, '$1$2'))
}
for (const page of ['index.html', 'pro.html']) copyFileSync(join(here, page), join(out, page))
