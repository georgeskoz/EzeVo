import { expect, test } from '@playwright/test'
import { CLEANER, CUSTOMER, sql } from './helpers'

const PASSWORD = 'made up for this test'

/** What Apple's reviewer goes through: signing in with a password, and reporting somebody. */
test('the store reviewers sign in, look around, report and block', async ({ page, browser }) => {
  sql(`select private.set_review_accounts('appreview@ezevo.ca', 'appreview.pro@ezevo.ca', '${PASSWORD}')`)

  await page.goto(CUSTOMER)
  await page.getByRole('link', { name: 'Me' }).or(page.getByRole('button', { name: 'Me', exact: true })).first().click()
  await page.getByRole('textbox', { name: 'Email' }).fill('AppReview@ezevo.ca')
  await page.getByRole('button', { name: 'Send the code' }).click()
  await page.getByLabel('Password').fill('not this one at all')
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()
  await expect(page.getByText('appreview@ezevo.ca').first()).toBeVisible()

  const context = await browser.newContext()
  const cleaner = await context.newPage()
  await cleaner.goto(`${CLEANER}/sign-in?returning=true`)
  await cleaner.getByRole('textbox', { name: 'Email' }).fill('appreview.pro@ezevo.ca')
  await cleaner.getByRole('button', { name: 'Send the code' }).click()
  await cleaner.getByLabel('Password').fill(PASSWORD)
  await cleaner.getByRole('button', { name: 'Confirm', exact: true }).click()
  await expect(cleaner.getByRole('button', { name: 'Accept' }).first()).toBeVisible()

  const id = sql(`select id from bookings where status = 'accepted'
    and customer_id = (select user_id from private.review_accounts where side = 'customer')`)
  await page.goto(`${CUSTOMER}/bookings/${id}/messages`)
  await page.getByRole('button', { name: 'Report or block' }).click()
  await page.getByRole('button', { name: 'Send the report' }).click()
  await expect(page.getByText('This is needed').or(page.getByRole('alert')).first()).toBeVisible()
  await page.getByLabel('What happened?').fill('Rude messages')
  await page.getByRole('switch', { name: 'Also block this person' }).click()
  await page.getByRole('button', { name: 'Send the report' }).click()
  await expect(page.getByText('Thank you. We received your report.')).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByText('This conversation is closed.')).toBeVisible()
  expect(sql(`select kind || ' ' || details from problems where booking_id = '${id}'`)).toBe('conduct Rude messages')
  await context.close()
})
