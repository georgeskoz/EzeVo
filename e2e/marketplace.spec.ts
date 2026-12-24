import { execFileSync } from 'node:child_process'
import { type Page, expect, test } from '@playwright/test'

const CUSTOMER = 'http://localhost:4101'
const ADMIN = 'http://localhost:4102'
const MAIL = 'http://127.0.0.1:54324'
const DB = process.env.DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'

const sql = (query: string) => execFileSync('psql', [DB, '-Atqc', query]).toString().trim()
const unique = (name: string) => `${name}-${Date.now()}@example.com`

async function emailedCode(address: string): Promise<string> {
  let code = ''
  await expect(async () => {
    const found = await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`)
    const { messages } = (await found.json()) as { messages: { Subject: string }[] }
    code = messages[0]?.Subject.match(/\d{6}/)?.[0] ?? ''
    expect(code).not.toBe('')
  }).toPass({ timeout: 10_000 })
  return code
}

async function signIn(page: Page, address: string, confirm: string) {
  await page.getByLabel('Email').fill(address)
  await page.getByRole('button', { name: 'Send the code' }).click()
  await page.getByLabel('6-digit code').fill(await emailedCode(address))
  await page.getByRole('button', { name: confirm, exact: true }).click()
}

async function fillTime(page: Page) {
  await page.getByLabel('Street address').fill('1 Example Street')
  await page.getByLabel('Unit').fill('1204')
  await page.getByLabel('Postal code').fill('m6k3p6')
  await page.getByRole('button', { name: 'Next month' }).click()
  await page.getByRole('radio', { name: /\b15$/ }).click()
  await page.getByRole('radio', { name: '11:00 AM to 1:00 PM' }).click()
  await page.getByLabel('Your name').fill('Test Person')
  await page.getByLabel('Phone number').fill('416 555 0123')
}

test.use({ viewport: { width: 390, height: 844 } })

test('a customer books, the owner changes the price, and the booking keeps its own', async ({
  page,
  browser,
}) => {
  await page.goto(CUSTOMER)
  await page.getByRole('button', { name: 'Book a clean' }).click()
  await page.getByRole('checkbox', { name: /Inside oven/ }).click()
  await expect(page.getByText('$225', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Choose a time' }).click()

  await page.getByRole('button', { name: 'Review booking' }).click()
  await expect(page.getByText('Choose a date.').first()).toBeVisible()
  await fillTime(page)
  await page.getByRole('radio', { name: /Every week/ }).click()
  await page.getByRole('radio', { name: 'Lockbox' }).click()
  await page.getByLabel('Lockbox code').fill('4821')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await expect(page.getByText('$254.25')).toBeVisible()
  await expect(page.getByText('Every week, $216.11 from visit 2')).toBeVisible()
  await signIn(page, unique('customer'), 'Confirm')
  await expect(page.getByRole('button', { name: 'Request this clean' })).toBeVisible()

  // Meanwhile the owner raises the price in the admin site.
  const owner = unique('owner')
  const admin = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage()
  await admin.goto(ADMIN)
  await signIn(admin, owner, 'Sign in')
  await expect(admin.getByText('is not an admin account')).toBeVisible()
  sql(`select private.make_owner('${owner}')`)
  await admin.reload()
  const price = admin.getByLabel('2 bedrooms (4½), Toronto')
  await price.fill('0')
  await expect(admin.getByText('Cannot be zero.')).toBeVisible()
  await expect(admin.getByRole('button', { name: 'Save changes' })).toBeDisabled()
  await price.fill('205')
  await admin.getByLabel('Late-cancellation fee, Toronto').fill('50')
  await admin.getByRole('button', { name: 'Save changes' }).click()
  await expect(admin.getByText('Saved for new bookings')).toBeVisible()
  const change = admin.getByRole('row', { name: /2 bedrooms.*\$195.*\$205/ })
  await expect(change).toContainText(owner)

  // The customer is told, and must agree to the new total.
  await page.getByRole('button', { name: 'Request this clean' }).click()
  await expect(page.getByRole('alert')).toContainText('The total is now $265.55')
  await page.getByRole('button', { name: 'Request this clean' }).click()
  await expect(page.getByText('Looking for a cleaner')).toBeVisible()

  // Another change leaves the booking alone.
  await price.fill('195')
  await admin.getByLabel('Late-cancellation fee, Toronto').fill('45')
  await admin.getByRole('button', { name: 'Save changes' }).click()
  await expect(admin.getByText('Saved for new bookings')).toBeVisible()
  await admin.getByRole('button', { name: 'Bookings' }).click()
  await expect(admin.getByRole('row', { name: /Test Person/ }).first()).toContainText('$265.55')
  expect(sql('select late_cancel_fee_cents from bookings order by created_at desc limit 1')).toBe('5000')

  await page.getByRole('button', { name: 'Cancel this booking' }).click()
  await expect(page.getByText('Cancelling now is free.')).toBeVisible()
  await page.getByRole('button', { name: 'Yes, cancel it' }).click()
  await expect(page.getByText('Cancelled free of charge.')).toBeVisible()
})

test('a move-out clean needs a photo, and uploads it', async ({ page }) => {
  await page.goto(CUSTOMER)
  await page.getByRole('button', { name: 'Book a clean' }).click()
  await page.getByRole('radio', { name: 'Move-out' }).click()
  await page.getByRole('button', { name: 'Choose a time' }).click()
  await fillTime(page)
  await expect(page.getByText('How often')).toHaveCount(0)
  await page.getByRole('button', { name: 'Review booking' }).click()
  await expect(page.getByText('Add at least one photo.').first()).toBeVisible()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Add photos' }).click()
  await (await chooser).setFiles('../apps/customer/assets/icon.png')
  await expect(page.getByRole('button', { name: 'Remove photo 1' })).toBeVisible()
  await page.getByRole('button', { name: 'Review booking' }).click()
  await signIn(page, unique('mover'), 'Confirm')
  await page.getByRole('button', { name: 'Request this clean' }).click()
  await expect(page.getByText('Looking for a cleaner')).toBeVisible()
  expect(
    sql(`select count(*) from storage.objects o join bookings b on o.name = b.photo_paths[1]
         where b.clean_type = 'move'`),
  ).not.toBe('0')
})

test('a city that is not open cannot be booked, in French too', async ({ page }) => {
  await page.goto(CUSTOMER)
  await page.getByRole('button', { name: 'Français' }).click()
  await page.getByRole('radio', { name: /Montréal/ }).click()
  await expect(page.getByText('Le ménage à domicile arrive bientôt à Montréal')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Réserver un ménage' })).toHaveCount(0)

  await page.getByRole('radio', { name: 'Toronto' }).click()
  await page.getByRole('button', { name: 'Réserver un ménage' }).click()
  await page.getByRole('button', { name: 'Choisir l’heure' }).click()
  await page.getByLabel('Code postal').fill('H2X 1Y4')
  await expect(page.getByText(/Cette adresse est à Montréal/)).toBeVisible()
})
