// Draws the App Store pictures of both apps, in English and French, from the preview with made-up
// people. 1320 x 2868 is the 6.9-inch iPhone, which the store scales down for the others.
//   node preview/build.mjs customer-app cleaner-app
//   CHROMIUM_PATH=/usr/bin/google-chrome node store/screenshots.mjs <output folder>
import { createReadStream, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { join, resolve, sep } from 'node:path'

const root = join(import.meta.dirname, '..')
const { chromium } = createRequire(join(root, 'e2e/package.json'))('@playwright/test')
const out = resolve(process.argv[2] ?? join(root, 'store/pictures'))
const dist = join(root, 'preview/dist')
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json' }

const server = createServer((request, response) => {
  const file = resolve(join(dist, decodeURIComponent(new URL(request.url, 'http://x').pathname)))
  if (!file.startsWith(dist + sep) || !existsSync(file)) return response.writeHead(404).end()
  response.writeHead(200, { 'Content-Type': TYPES[file.split('.').pop()] ?? 'application/octet-stream' })
  createReadStream(file).pipe(response)
})
await new Promise((ready) => server.listen(0, '127.0.0.1', ready))
const address = `http://127.0.0.1:${server.address().port}`

const WORDS = {
  en: {
    book: 'Book a clean', deep: /^Deep/, time: 'Choose a time', visit: 'See this visit', chat: /^Messages/,
    write: 'Your message', send: 'Send', job: 'See this job', tabs: { Calendar: 'Calendar', Earnings: 'Earnings' },
    talk: [['cleaner', 'Hello! I am 10 minutes away.'], ['customer', 'Great. You can park in front of the building.'],
      ['cleaner', 'Thank you! Anything I should know?'], ['customer', 'The cat is shy. Please keep the balcony door closed.']],
  },
  fr: {
    book: 'Réserver un ménage', deep: /^Grand/, time: 'Choisir l’heure', visit: 'Voir cette visite', chat: /^Messages/,
    write: 'Votre message', send: 'Envoyer', job: 'Voir ce ménage', tabs: { Calendar: 'Calendrier', Earnings: 'Revenus' },
    talk: [['cleaner', 'Bonjour! J’arrive dans 10 minutes.'], ['customer', 'Parfait. Vous pouvez vous stationner devant l’immeuble.'],
      ['cleaner', 'Merci! Autre chose à savoir?'], ['customer', 'Le chat est timide. Gardez la porte du balcon fermée, s’il vous plaît.']],
  },
}
const CAPTIONS = {
  customer: {
    en: ['See the full price before you book', 'Pick your day, or ask for today', 'Know when your cleaner is on the way', 'Write to your cleaner in the app', 'All your visits in one place'],
    fr: ['Voyez le prix complet avant de réserver', 'Choisissez le jour, ou demandez aujourd’hui', 'Sachez quand la personne est en route', 'Écrivez à la personne dans l’app', 'Toutes vos visites au même endroit'],
  },
  cleaner: {
    en: ['See your pay before you accept', 'Every step of the job, clearly', 'Write to your customer in the app', 'Your week at a glance', 'Know what you have earned'],
    fr: ['Voyez votre paie avant d’accepter', 'Chaque étape du ménage, clairement', 'Écrivez à votre client dans l’app', 'Votre semaine en un coup d’œil', 'Sachez ce que vous avez gagné'],
  },
}

const font = (path) =>
  `url(data:font/ttf;base64,${readFileSync(join(root, 'node_modules/@expo-google-fonts', path)).toString('base64')})`
const HEAD = font('bricolage-grotesque/700Bold/BricolageGrotesque_700Bold.ttf')
const LOOKS = {
  customer: ['#C9D8FF', '#13233B', '#E6EDFF', '#FFF3CC', '#C9D8FF', '#D9F2E5'],
  cleaner: ['#13233B', '#FFFFFF'],
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })

/** The phone on a coloured page, with a line of words above it. */
async function draw(app, lang, n, shot) {
  const page = await browser.newPage({ viewport: { width: 1320, height: 2868 } })
  const [first, ink, ...others] = LOOKS[app]
  const ground = [first, ...others][n] ?? first
  await page.setContent(`<style>
    @font-face { font-family: Head; src: ${HEAD} }
    body { margin: 0; height: 2868px; overflow: hidden; background: ${ground}; text-align: center }
    h1 { margin: 0; height: 470px; padding: 40px 90px 0; display: flex; align-items: center; justify-content: center;
      font: 700 104px/1.08 Head; letter-spacing: -2px; color: ${ink}; text-wrap: balance }
    img { display: block; width: 1100px; margin: 0 auto; border: 22px solid ${app === 'cleaner' ? '#FFD24A' : '#13233B'};
      border-radius: 110px }
  </style><h1></h1><img>`)
  await page.evaluate(([words, src]) => {
    document.querySelector('h1').textContent = words
    document.querySelector('img').src = src
  }, [CAPTIONS[app][lang][n], `data:image/png;base64,${shot.toString('base64')}`])
  await page.evaluate(() => Promise.all([document.fonts.ready, document.querySelector('img').decode()]))
  const folder = join(out, app, lang)
  mkdirSync(folder, { recursive: true })
  // The store refuses pictures with transparency; a JPEG has none.
  await page.screenshot({ path: join(folder, `${n + 1}.jpg`), type: 'jpeg', quality: 92 })
  await page.close()
}

for (const lang of ['en', 'fr']) {
  const t = WORDS[lang]
  const context = await browser.newContext({
    // Taller than the picture shows, so the cut falls between things.
    viewport: { width: 440, height: 940 },
    deviceScaleFactor: 3,
    locale: `${lang}-CA`,
    timezoneId: 'America/Toronto',
  })
  const pages = { customer: await context.newPage(), cleaner: await context.newPage() }
  const open = async (app) => {
    await pages[app].goto(`${address}/${app}-app/index.html`)
    await pages[app].evaluate(() => document.fonts.ready)
  }
  const press = (app, name) => pages[app].getByRole('button', { name }).filter({ visible: true }).first().click()
  const shoot = async (app, n) => {
    await pages[app].waitForTimeout(900)
    await pages[app].evaluate(() => document.activeElement?.blur())
    await draw(app, lang, n, await pages[app].screenshot())
  }
  const { customer, cleaner } = pages

  // Some of Ana's work is moved into this week, and Sam's address looks like one.
  const change = (app, how) =>
    pages[app].evaluate(
      ([source, today]) => {
        for (const key of Object.keys(localStorage)) {
          let state = null
          try {
            state = JSON.parse(localStorage.getItem(key))
          } catch {}
          if (!state?.bookings) continue
          new Function('state', 'today', source)(state, today)
          localStorage.setItem(key, JSON.stringify(state))
        }
      },
      [how, new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date())],
    )
  const visit = (n) => `state.bookings.find((b) => b.id === 'demo-visit-${n}')`
  await open('cleaner')
  // The preview stores its people only once something changes, such as Ana refusing an offer.
  await press('cleaner', { en: 'Not this one', fr: 'Pas celui-ci' }[lang])
  await pages.cleaner.waitForFunction(() => Object.values(localStorage).some((x) => x.includes('demo-visit-0')))
  await change('cleaner', `
    for (const b of [${visit(2)}, ${visit(3)}]) {
      const now = new Date().toISOString()
      Object.assign(b, { visit_date: today, starts_at: now, finished_at: now, confirmed_at: now })
    }
    ${visit(0)}.unit = '1204'
    for (const b of state.bookings) b.refused_by = []
    state.catalogue.paymentMode = 'off'`)
  await open('cleaner')
  await shoot('cleaner', 0)
  await cleaner.getByText(t.tabs.Earnings, { exact: true }).last().click()
  await shoot('cleaner', 4)
  await cleaner.getByText(t.tabs.Calendar, { exact: true }).last().click()
  await shoot('cleaner', 3)

  await open('customer')
  await press('customer', t.book)
  await customer.getByRole('radio', { name: t.deep }).click()
  await shoot('customer', 0)
  await press('customer', t.time)
  await shoot('customer', 1)

  // Today is the day of Sam's visit, and Ana is on the way.
  await change('customer', `Object.assign(${visit(0)},
    { visit_date: today, starts_at: new Date().toISOString(), status: 'on_the_way' })`)
  await open('customer')
  await press('customer', t.visit)
  await shoot('customer', 2)
  await open('cleaner')
  await press('cleaner', t.job)
  await shoot('cleaner', 1)
  await press('customer', t.chat)
  await press('cleaner', t.chat)
  for (const [app, words] of t.talk) {
    await pages[app].getByLabel(t.write).fill(words)
    await press(app, t.send)
    await pages[app].getByText(words).waitFor()
    await pages[app].waitForTimeout(300)
  }
  await pages.customer.waitForTimeout(4500)
  await shoot('customer', 3)
  await shoot('cleaner', 2)
  await open('customer')
  await customer.getByText({ en: 'Bookings', fr: 'Réservations' }[lang], { exact: true }).last().click()
  await shoot('customer', 4)
  await context.close()
}
await browser.close()
server.close()
