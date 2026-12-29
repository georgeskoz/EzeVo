import { readFileSync } from 'node:fs'
import { type Page, expect, test } from '@playwright/test'
import { ADMIN, CUSTOMER, chargeTax, emailedCode, signIn, sql, unique } from './helpers'

test('the owner keeps the books, and lets an accountant in', async ({ page, browser }) => {
  test.setTimeout(90_000)
  chargeTax(false)
  await page.setViewportSize({ width: 1280, height: 900 })
  const owner = unique('books-owner')
  const accountant = unique('accountant')
  await page.goto(`${ADMIN}#accounting`)
  await signIn(page, owner, 'Sign in')
  await expect(page.getByText('is not an admin account')).toBeVisible()
  // A test payment for a home in Montreal
  sql(`select private.make_owner('${owner}');
    insert into cleaners (user_id, email, status) select id, email, 'paused' from auth.users where email = '${owner}';
    with b as (
      insert into bookings (customer_id, request_id, city_id, language, contact_name, contact_phone, street,
        postal_code, home_type, bedrooms, bathrooms, clean_type, has_pets, customer_has_supplies,
        photo_consent, access_method, visit_date, window_start, starts_at, frequency, quote, total_cents,
        late_cancel_fee_cents, late_cancel_cleaner_share_cents, free_cancel_hours, commission_bps, status)
      select id, gen_random_uuid(), 'montreal', 'en', 'Test', '+14165550123', '1 Example', 'H2X 1Y4',
        'condo', 1, 1, 'standard', false, false, false, 'home', current_date, 9, now(), 'once',
        '{"lines": [], "subtotal": 20000, "minutes": 120, "total": 22995,
          "taxes": [{"code": "gst", "cents": 1000}, {"code": "qst", "cents": 1995}]}',
        22995, 4500, 3500, 24, 2500, 'cancelled'
      from auth.users where email = '${owner}' returning id, customer_id)
    insert into payments (booking_id, cleaner_id, kind, status, amount_cents, captured_cents, platform_cents)
    select id, customer_id, 'visit', 'captured', 22995, 22995, 7995 from b`)
  await page.reload()

  // Customers pay no sales tax yet
  const site = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-CA' })).newPage()
  await site.goto(CUSTOMER)
  await expect(site.getByRole('button', { name: 'Book a clean' }).first()).toBeVisible()
  await expect(site.getByText(/HST/)).toHaveCount(0)
  await expect(page.getByText('GST/HST: not charged to customers.')).toBeVisible()
  await expect(page.getByText('$0.00 of $30,000')).toHaveCount(2)
  await expect(page.getByText('other sales are not entered yet')).toBeVisible()
  await page.getByLabel(/^Other taxable sales, this quarter and/).fill('25000')
  await page.getByRole('button', { name: 'Save tax settings' }).click()
  await expect(page.getByText('Sales are close to $30,000.')).toBeVisible()
  await expect(page.getByText('$25,000.00 of $30,000')).toBeVisible()
  await expect(page.getByText('Nothing in this period yet.')).toBeVisible()
  await page.getByLabel('GST/HST number').fill('123456789 RT0001')
  await page.getByLabel('Registered for GST/HST since').fill('2020-01-01')
  await page.getByLabel('Income tax rate').fill('10')
  await page.getByRole('button', { name: 'Save tax settings' }).click()
  await expect(page.getByText('This changes what customers pay:')).toBeVisible()
  await expect(page.getByText('Ontario: HST 13%')).toBeVisible()
  await expect(page.getByText('Quebec: GST 5%')).toBeVisible()
  expect(sql('select count(*) from province_taxes where since is not null')).toBe('0')
  await page.getByRole('button', { name: 'Yes, change it' }).click()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await expect(page.getByText(/^GST\/HST: charged since/)).toBeVisible()
  await expect(page.getByText('QST, in Quebec: not charged to customers.')).toBeVisible()
  await site.reload()
  await expect(site.getByText(/with HST 13%/)).toBeVisible()

  // An expense with its receipt
  await page.getByRole('button', { name: 'Add an expense' }).click()
  await page.getByLabel('What it was for').selectOption({ label: 'Software and hosting' })
  await page.getByRole('textbox', { name: 'Paid to' }).fill('Example Hosting')
  await page.getByLabel('Total in Canadian dollars').fill('113')
  await page.getByRole('button', { name: 'Ontario', exact: true }).click()
  await expect(page.getByLabel('GST or HST on the receipt')).toHaveValue('13')
  await page.getByLabel('Receipt, a photo or PDF').setInputFiles({
    name: 'receipt.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4'),
  })
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const row = page.getByRole('row', { name: /Example Hosting/ })
  await expect(row).toContainText('$13.00')
  await row.getByRole('button', { name: 'Receipt Example Hosting' }).click()
  await expect(row.getByRole('link', { name: 'Open Receipt' })).toBeVisible()
  const total = page.getByRole('row', { name: /^Total/ })
  await expect(total).toContainText('−$100.00')

  // Test payments are kept apart from real income
  await page.getByLabel('Include test payments').check()
  await expect(page.getByText('They are not real income.')).toBeVisible()
  await expect(page.getByRole('row', { name: /^Quebec/ })).toContainText('$229.95$29.95$150.00$50.00')
  await expect(page.getByRole('row', { name: /^QST/ })).toContainText('$19.95')
  await expect(page.getByText(/not entered yet: about/)).toBeVisible()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download for the accountant' }).click(),
  ])
  expect(file.suggestedFilename()).toMatch(/^TEST-/)
  expect(readFileSync(await file.path(), 'utf8')).toContain('QC,229.95,10.00,19.95,150.00,50.00')
  await page.getByLabel('Include test payments').uncheck()

  // A correction, then removing it
  await row.getByRole('button', { name: /Correct/ }).click()
  await page.getByLabel('Total in Canadian dollars').fill('56.50')
  await page.getByLabel('GST or HST on the receipt').fill('6.50')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(total).toContainText('−$50.00')
  await expect(row).toHaveCount(1)
  await expect(row.getByRole('button', { name: 'Receipt Example Hosting' })).toBeVisible()

  // The accountant sees it, once allowed to
  const other = await (await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-CA' })).newPage()
  await other.goto(ADMIN)
  await signInFrench(other, accountant)
  await page.getByRole('button', { name: 'Team' }).click()
  await page.getByRole('button', { name: 'Add someone' }).click()
  await page.getByLabel(/Their email/).fill(accountant)
  await page.getByLabel('Their name').fill('Alex Example')
  await page.getByLabel('Job role').selectOption('Operator')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('row', { name: new RegExp(accountant) })).toBeVisible()
  await other.reload()
  await expect(other.getByRole('button', { name: 'Paiements' })).toBeVisible()
  await expect(other.getByRole('button', { name: 'Comptabilité' })).toHaveCount(0)
  await page.getByRole('button', { name: `Change ${accountant}` }).click()
  await page.getByLabel('Job role').selectOption('Accountant')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('row', { name: new RegExp(accountant) })).toContainText('See and change: Accounting')
  await other.reload()
  await expect(other.getByRole('button', { name: 'Réservations' })).toHaveCount(0)
  await other.getByRole('button', { name: 'Comptabilité' }).click()
  await expect(other.getByRole('row', { name: /^Total/ })).toContainText('−50,00')
  expect(await other.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.getByRole('button', { name: 'Accounting' }).click()
  await page.getByRole('button', { name: 'Remove Example Hosting' }).click()
  await page.getByRole('button', { name: 'Yes, remove Example Hosting' }).click()
  await expect(row).toHaveCount(0)
  expect(sql('select count(*) from expenses where voided_at is not null')).toBe('2')
})

async function signInFrench(page: Page, address: string) {
  await page.getByRole('textbox', { name: 'Courriel' }).fill(address)
  await page.getByRole('button', { name: 'Envoyer le code' }).click()
  await page.getByRole('textbox', { name: /6 chiffres/ }).fill(await emailedCode(address))
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click()
  await expect(page.getByText('n’est pas un compte d’administration')).toBeVisible()
}
