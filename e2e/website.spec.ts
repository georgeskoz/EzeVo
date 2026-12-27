import { type Page, expect, test } from '@playwright/test'
import { ADMIN, CLEANER, CUSTOMER, emailedCode, fillPlace, signIn, sql, unique } from './helpers'

const SIZES = [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 820, height: 1100 },
  { width: 1280, height: 800 },
]

/** Nothing on the page may be wider than the screen. */
const fits = (page: Page) =>
  expect(() =>
    page
      .evaluate(() =>
        [...document.querySelectorAll('main, #root *')]
          // Drawings are cut off at the edge of their box.
          .filter((el) => !el.closest('svg'))
          .filter((el) => el.checkVisibility() && el.getBoundingClientRect().width > 0)
          .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
          .map((el) => el.outerHTML.slice(0, 120)),
      )
      .then((wide) => expect(wide).toEqual([])),
  ).toPass({ timeout: 5_000 })

for (const viewport of SIZES) {
  test(`pages fit a screen ${viewport.width} wide, in French`, async ({ browser }) => {
    const page = await (await browser.newContext({ viewport, locale: 'fr-CA' })).newPage()
    for (const path of [
      '',
      '/city',
      '/book',
      '/book/time',
      '/book/place',
      '/bookings',
      '/me',
      '/help',
      '/offers',
      '/offers/test',
    ]) {
      await page.goto(CUSTOMER + path)
      await expect(page.getByRole('heading', { level: 1 }).filter({ visible: true })).toBeVisible()
      await fits(page)
    }
    await page.goto(CLEANER)
    await expect(page.getByRole('button', { name: 'Commencer', exact: true }).first()).toBeVisible()
    await fits(page)
    await page.goto(`${CLEANER}/sign-in`)
    await expect(page.getByLabel('Courriel')).toBeVisible()
    await fits(page)
  })
}

test('every page has an address, and the browser can go back and reload', async ({ page }) => {
  await page.goto(CUSTOMER)
  await page.getByRole('radio', { name: '3', exact: true }).click()
  await expect(page.getByText('About 4 hours').first()).toBeVisible()
  await expect(page.getByText('$265', { exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Book a clean' }).click()
  await expect(page).toHaveURL(`${CUSTOMER}/book`)
  await expect(page).toHaveTitle('Your clean | EzeVo')
  await page.getByRole('button', { name: 'Choose a time' }).click()
  await expect(page.getByText('Step 2 of 4')).toBeVisible()
  await page.getByRole('button', { name: 'Next month' }).click()
  await page.getByRole('radio', { name: /\b15$/ }).click()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(page).toHaveURL(`${CUSTOMER}/book/place`)
  await page.getByRole('button', { name: 'Review booking' }).click()
  await expect(
    page.getByText('Please fill in or correct: Street address, Postal code, Your name, Phone number.'),
  ).toBeVisible()
  await fillPlace(page)
  await page.reload()
  await expect(page.getByLabel('Street address')).toHaveValue('1 Example Street')
  await page.getByRole('radio', { name: 'Lockbox' }).click()
  await page.getByLabel('Lockbox code').fill('4821')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await expect(page).toHaveURL(`${CUSTOMER}/book/review`)
  await expect(page.getByText('You gave no unit number.', { exact: false })).toBeHidden()
  await page.getByRole('button', { name: 'I have a promotion code' }).click()
  await expect(page.getByLabel('Promotion code')).toBeVisible()

  // The code is not kept, so it is asked again.
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain('4821')
  await page.reload()
  await expect(page).toHaveURL(`${CUSTOMER}/book/place`)
  await page.getByLabel('Lockbox code').fill('4821')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await page.goBack()
  await expect(page.getByLabel('Lockbox code')).toBeVisible()
  await page.goForward()

  await expect(page.getByText('No cleaner will come, and you pay nothing.')).toBeVisible()
  await signIn(page, unique('website'), 'Confirm')
  await page.getByRole('button', { name: 'Request this clean' }).click()
  await expect(page.getByRole('heading', { name: 'Looking for a cleaner' })).toBeVisible()
  await expect(page).toHaveURL(/\/bookings\/[0-9a-f-]{36}$/)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Looking for a cleaner' })).toBeVisible()
  await page.getByRole('link', { name: 'EzeVo' }).click()
  await expect(page).toHaveURL(`${CUSTOMER}/`)
})

test('an address opened before signing in asks for the email first', async ({ page }) => {
  await page.goto(`${CUSTOMER}/bookings/00000000-0000-0000-0000-000000000000`)
  await expect(page.getByRole('textbox', { name: 'Email' })).toBeVisible()
  await page.goto(`${CLEANER}/earnings`)
  await expect(page.getByRole('textbox', { name: 'Email' })).toBeVisible()
  await signIn(page, unique('earner'), 'Confirm')
  await expect(page.getByRole('heading', { name: 'Earnings' })).toBeVisible()
  await expect(page).toHaveURL(`${CLEANER}/earnings`)
})

test('the live website says it is a test, on every page', async ({ browser }) => {
  const page = await (await browser.newContext({ locale: 'fr-CA' })).newPage()
  for (const address of [CUSTOMER, `${CUSTOMER}/book`, `${CUSTOMER}/bookings`, CLEANER, `${CLEANER}/help`]) {
    await page.goto(address)
    await expect(page.getByRole('note').filter({ visible: true })).toContainText('Version bêta d’essai')
  }
})

test('a city site offers its own cities first', async ({ page }) => {
  await page.goto(CUSTOMER.replace('localhost', 'ottawa.localhost'))
  const city = page.getByRole('combobox', { name: 'City' })
  await expect(city).toHaveValue('ottawa')
  await page.getByRole('combobox', { name: 'Province' }).selectOption('QC')
  await expect(city).toHaveValue('gatineau')
  await expect(page.getByRole('link', { name: 'Montreal' })).toHaveAttribute(
    'href',
    'https://montreal.ezevo.ca/',
  )
  await page.goto(CUSTOMER.replace('localhost', 'montreal.localhost'))
  await expect(page.getByText('Home cleaning is coming soon to Montreal')).toBeVisible()
  await page.goto(CUSTOMER.replace('localhost', 'toronto.localhost'))
  await expect(page.getByRole('heading', { name: 'Home cleaning in Toronto' })).toBeVisible()

  // An address elsewhere still works, at that city's prices.
  await page.goto(`${CUSTOMER.replace('localhost', 'montreal.localhost')}/book/place`)
  await page.getByLabel('Postal code').fill('M6K 3P6')
  await expect(page.getByText('Prices are now for Toronto', { exact: false })).toBeVisible()
})

test('the admin pages are in French too, and fit a phone', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: 'fr-CA',
  })
  const page = await context.newPage()
  const owner = unique('proprio')
  await page.goto(ADMIN)
  await page.getByLabel('Courriel').fill(owner)
  await page.getByRole('button', { name: 'Envoyer le code' }).click()
  await page.getByLabel('Code à 6 chiffres').fill(await emailedCode(owner))
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await expect(page.getByText('n’est pas un compte d’administration')).toBeVisible()
  sql(`select private.make_owner('${owner}')`)
  await page.reload()
  for (const name of [
    'Prix et frais',
    'Services et villes',
    'Réservations',
    'Préposés',
    'Avis',
    'Paiements',
    'Promotions',
    'Comptabilité',
    'Équipe',
  ]) {
    await page.getByRole('button', { name }).click()
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  }
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Team' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Team' })).toBeVisible()
})
