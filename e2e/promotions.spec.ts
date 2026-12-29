import { expect, test } from '@playwright/test'
import { chargeTax, ADMIN, CUSTOMER, MAIL, fillTime, signIn, sql, unique } from './helpers'

test.beforeAll(() => void chargeTax(true))

test('a promotion is made, shared, used, sent and stopped', async ({ page, browser }) => {
  test.setTimeout(120_000)
  const owner = unique('promo-owner')
  const admin = await (
    await browser.newContext({ viewport: { width: 1280, height: 900 } })
  ).newPage()
  await admin.goto(`${ADMIN}#promotions`)
  await signIn(admin, owner, 'Sign in')
  await expect(admin.getByText('is not an admin account')).toBeVisible()
  sql(`select private.make_owner('${owner}')`)
  sql('update private.offer_settings set mailing_address = null')
  await admin.reload()

  // Customers are asked to agree only once there is an address to show.
  await admin.getByLabel('Mailing address customers will see').fill('PO Box 1, Toronto ON M5V 1A1')
  await admin.getByRole('button', { name: 'Save the address' }).click()
  await expect(admin.getByRole('button', { name: 'Saved' })).toBeVisible()

  // Never more than EzeVo's own share
  const code = `HELLO${Date.now() % 1_000_000}`
  await admin.getByRole('button', { name: 'New promotion' }).click()
  await admin.getByLabel('Code', { exact: false }).first().fill(code.toLowerCase())
  await admin.getByLabel('Discount').fill('30')
  await admin.getByRole('button', { name: 'Create the promotion' }).click()
  await expect(admin.getByRole('alert')).toBeVisible()
  await admin.getByLabel('Discount').fill('20')
  await expect(
    admin.getByText('the customer pays $156, the cleaner gets $146.25 and EzeVo keeps $9.75'),
  ).toBeVisible()
  await admin.getByLabel('Only for a customer’s first booking').uncheck()
  await admin.getByRole('button', { name: 'Create the promotion' }).click()
  const card = admin.getByRole('region', { name: code })
  await expect(card).toContainText('20% off')
  await card.getByRole('button', { name: 'Share on social media' }).click()
  await expect(card).toContainText(`https://montreal.ezevo.ca/?code=${code}`)

  // A customer follows the link
  await page.setViewportSize({ width: 390, height: 844 })
  const customer = unique('promo-customer')
  await page.goto(`${CUSTOMER}/?code=${code}`)
  await expect(page.getByText(`Your code ${code} is added`)).toBeVisible()
  await page.getByRole('button', { name: 'Book a clean' }).click()
  await page.getByRole('button', { name: 'Choose a time' }).click()
  await fillTime(page)
  await page.getByRole('button', { name: 'Review booking' }).click()
  await expect(page.getByText(`${code} takes $39 off.`)).toBeVisible()
  await expect(page.getByText('$176.28').first()).toBeVisible()
  await signIn(page, customer, 'Confirm')
  const byEmail = page.getByRole('switch', { name: 'Send me offers by email' })
  await expect(byEmail).not.toBeChecked()
  await expect(page.getByText('PO Box 1, Toronto ON M5V 1A1', { exact: false })).toBeVisible()
  await byEmail.click()
  await page.getByRole('button', { name: 'Request this clean' }).click()
  await expect(page.getByRole('heading', { name: 'Looking for a cleaner' })).toBeVisible()
  await expect(page.getByText('-$39.00')).toBeVisible()
  expect(
    sql(`select total_cents, promo_cents, pay_cents from bookings b
      join auth.users u on u.id = b.customer_id where u.email = '${customer}'`),
  ).toBe('17628|3900|14625')

  // The next offer reaches them, and only them
  const next = `NEXT${Date.now() % 1_000_000}`
  await admin.getByRole('button', { name: 'New promotion' }).click()
  await admin.getByLabel('Code', { exact: false }).first().fill(next)
  await admin.getByLabel('Discount').fill('10')
  await admin.getByLabel('Only for a customer’s first booking').uncheck()
  await admin.getByRole('button', { name: 'Create the promotion' }).click()
  const second = admin.getByRole('region', { name: next })
  await second.getByRole('button', { name: 'Send by email' }).click()
  await second.getByLabel('Your words in English, if you like').fill('Happy new year!')
  await second.getByRole('button', { name: /^Send to those who agreed/ }).click()
  await second.getByRole('button', { name: /^Yes, send it now/ }).click()
  await expect(second.getByRole('alert')).toBeVisible() // the French words are missing
  await second.getByLabel('Your words in French, if you like').fill('Bonne année !')
  await second.getByRole('button', { name: /^Send to those who agreed/ }).click()
  await second.getByRole('button', { name: /^Yes, send it now/ }).click()
  await expect(second.getByRole('status')).toContainText('On its way')
  let email = { Text: '' }
  await expect(async () => {
    const query = encodeURIComponent(`to:${customer} subject:"10% off"`)
    const found = await (await fetch(`${MAIL}/api/v1/search?query=${query}`)).json()
    email = await (await fetch(`${MAIL}/api/v1/message/${found.messages[0].ID}`)).json()
  }).toPass({ timeout: 40_000 })
  expect(email.Text).toContain('Happy new year!')
  expect(email.Text).toContain('PO Box 1, Toronto ON M5V 1A1')
  await expect(second).toContainText(/Emails, .*: \d+ of \d+ sent/)

  // A text message, as a test to the owner
  sql(`insert into private.offer_choices (user_id, email_ok, sms_ok, phone, city_id, language)
    select id, false, true, '+14165550177', 'toronto', 'en' from auth.users where email = '${owner}'`)
  await second.getByRole('button', { name: 'Send by text message' }).click()
  await second.getByRole('button', { name: 'Send a test to me' }).click()
  await expect(second.getByRole('status')).toContainText('The test is on its way')
  await expect(async () => {
    const log = await (await fetch('http://localhost:4110/log')).json()
    const text = log.find((x: { text?: { Body: string } }) => x.text?.Body.includes(next))?.text
    expect(text).toMatchObject({ To: '+14165550177', From: '+14165550100' })
  }).toPass({ timeout: 40_000 })

  // The link in the email ends it, on any device
  const token = email.Text.match(/\/offers\/(\w+)/)?.[1]
  const stranger = await (await browser.newContext()).newPage()
  await stranger.goto(`${CUSTOMER}/offers/${token}`)
  await stranger.getByRole('button', { name: 'Stop the offers' }).click()
  await expect(stranger.getByText('We will not send you any more offers.')).toBeVisible()
  expect(
    sql(`select email_ok from private.offer_choices c join auth.users u on u.id = c.user_id
      where u.email = '${customer}'`),
  ).toBe('f')

  await second.getByRole('button', { name: 'End it early' }).click()
  await second.getByRole('button', { name: 'Yes, end it now' }).click()
  await expect(second).toContainText('Ended')
})
