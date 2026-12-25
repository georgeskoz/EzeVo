import { type Page, expect, test } from '@playwright/test'
import { CLEANER, CUSTOMER, fillTime, signIn, unique } from './helpers'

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
          .filter((el) => el.checkVisibility() && el.getBoundingClientRect().width > 0)
          .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
          .map((el) => el.outerHTML.slice(0, 120)),
      )
      .then((wide) => expect(wide).toEqual([])),
  ).toPass({ timeout: 5_000 })

for (const viewport of SIZES) {
  test(`pages fit a screen ${viewport.width} wide, in French`, async ({ browser }) => {
    const page = await (await browser.newContext({ viewport, locale: 'fr-CA' })).newPage()
    for (const path of ['', '/book', '/book/time', '/bookings']) {
      await page.goto(CUSTOMER + path)
      await expect(page.getByRole('heading', { level: 1 }).filter({ visible: true })).toBeVisible()
      await fits(page)
    }
    await page.goto(CLEANER)
    await expect(page.getByLabel('Courriel')).toBeVisible()
    await fits(page)
  })
}

test('every page has an address, and the browser can go back and reload', async ({ page }) => {
  await page.goto(CUSTOMER)
  await page.getByRole('radio', { name: '3', exact: true }).click()
  await expect(page.getByText('$265 before tax, about 4 hours')).toBeVisible()
  await page.getByRole('button', { name: 'Book a clean' }).click()
  await expect(page).toHaveURL(`${CUSTOMER}/book`)
  await expect(page).toHaveTitle('Your clean | EzeVo')
  await page.getByRole('button', { name: 'Choose a time' }).click()
  await fillTime(page)
  await page.reload()
  await expect(page.getByLabel('Street address')).toHaveValue('1 Example Street')
  await page.getByRole('radio', { name: 'Lockbox' }).click()
  await page.getByLabel('Lockbox code').fill('4821')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await expect(page).toHaveURL(`${CUSTOMER}/book/review`)

  // The code is not kept, so it is asked again.
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain('4821')
  await page.reload()
  await expect(page).toHaveURL(`${CUSTOMER}/book/time`)
  await page.getByLabel('Lockbox code').fill('4821')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await page.goBack()
  await expect(page.getByLabel('Lockbox code')).toBeVisible()
  await page.goForward()

  await signIn(page, unique('website'), 'Confirm')
  await page.getByRole('button', { name: 'Request this clean' }).click()
  await expect(page.getByText('Looking for a cleaner')).toBeVisible()
  await expect(page).toHaveURL(/\/bookings\/[0-9a-f-]{36}$/)
  await page.reload()
  await expect(page.getByText('Looking for a cleaner')).toBeVisible()
  await page.getByRole('link', { name: 'EzeVo' }).click()
  await expect(page).toHaveURL(`${CUSTOMER}/`)
})

test('an address opened before signing in asks for the email first', async ({ page }) => {
  await page.goto(`${CUSTOMER}/bookings/00000000-0000-0000-0000-000000000000`)
  await expect(page.getByRole('textbox', { name: 'Email' })).toBeVisible()
  await page.goto(`${CLEANER}/earnings`)
  await expect(page.getByRole('textbox', { name: 'Email' })).toBeVisible()
  await signIn(page, unique('earner'), 'Confirm')
  await expect(page.getByRole('heading', { name: 'Earnings and reviews' })).toBeVisible()
  await expect(page).toHaveURL(`${CLEANER}/earnings`)
})
