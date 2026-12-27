// Builds the three apps in demo mode into preview/dist, as plain files that work from any folder.
import { spawn } from 'node:child_process'
import { copyFileSync, globSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const here = import.meta.dirname
const out = join(here, 'dist')
rmSync(out, { recursive: true, force: true })

const run = (command, cwd, env) =>
  new Promise((resolve, reject) => {
    spawn(command, { cwd: join(here, cwd), shell: true, stdio: 'inherit', env: { ...process.env, ...env } })
      .on('exit', (code) => (code ? reject(new Error(`${command} failed`)) : resolve()))
  })
await Promise.all([
  ...['customer', 'cleaner'].map((app) =>
    run(`npx expo export --platform web --output-dir "${out}/${app}"`, `../apps/${app}`, {
      EXPO_PUBLIC_DEMO: '1',
    }),
  ),
  run(`npx vite build --outDir "${out}/admin"`, '../apps/admin', { VITE_DEMO: '1' }),
])

// Expo writes addresses from the site root; make them relative to the page.
for (const file of globSync(`${out}/{customer,cleaner}/**/*.{html,js}`)) {
  const text = readFileSync(file, 'utf8')
  writeFileSync(file, text.replace(/(["'`])\/(_expo\/|assets\/|favicon\.ico)/g, '$1$2'))
}
for (const page of ['index.html', 'pro.html']) copyFileSync(join(here, page), join(out, page))
