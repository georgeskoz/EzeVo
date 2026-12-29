import { execFileSync } from 'node:child_process'
import { type Page, expect } from '@playwright/test'

export const CUSTOMER = 'http://localhost:4101'
export const ADMIN = 'http://localhost:4102'
export const CLEANER = 'http://localhost:4103'
export const MAIL = 'http://127.0.0.1:54324'
const DB = process.env.DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'

export const sql = (query: string) => execFileSync('psql', [DB, '-Atqc', query]).toString().trim()
/** Registered for every sales tax, or for none, as on the Accounting page. */
export const chargeTax = (on: boolean) =>
  sql(`update tax_settings set gst_hst_number = ${on ? "'123456789 RT0001'" : 'null'}, qst_number = ${on ? "'1234567890 TQ0001'" : 'null'},
    gst_hst_since = ${on ? "'2020-01-01'" : 'null'}, qst_since = ${on ? "'2020-01-01'" : 'null'}`)
export const unique = (name: string) => `${name}-${Date.now()}@example.com`

export async function emailedCode(address: string): Promise<string> {
  let code = ''
  await expect(async () => {
    const found = await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`)
    const { messages } = (await found.json()) as { messages: { Subject: string }[] }
    code = messages[0]?.Subject.match(/\d{6}/)?.[0] ?? ''
    expect(code).not.toBe('')
  }).toPass({ timeout: 10_000 })
  return code
}

export async function signIn(page: Page, address: string, confirm: string) {
  await page.getByRole('textbox', { name: 'Email' }).fill(address)
  await page.getByRole('button', { name: 'Send the code' }).click()
  await page.getByRole('textbox', { name: '6-digit code' }).fill(await emailedCode(address))
  await page.getByRole('button', { name: confirm, exact: true }).click()
}

/** A new cleaner starts from the first page, and lands on the first question. */
export async function signUpCleaner(page: Page, address: string) {
  await page.goto(CLEANER)
  await page.getByRole('button', { name: 'Start', exact: true }).first().click()
  await signIn(page, address, 'Confirm')
  await expect(page.getByRole('heading', { name: 'What is your name?' })).toBeVisible()
}

/** The day and time, then the page about the home. */
export async function fillTime(page: Page, frequency?: RegExp) {
  await page.getByRole('button', { name: 'Next month' }).click()
  await page.getByRole('radio', { name: /\b15$/ }).click()
  await page.getByRole('radio', { name: '11:00 AM to 1:00 PM' }).click()
  if (frequency) await page.getByRole('radio', { name: frequency }).click()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await fillPlace(page)
}

export async function fillPlace(page: Page) {
  await page.getByLabel('Street address').fill('1 Example Street')
  await page.getByRole('textbox', { name: 'Unit' }).fill('1204')
  await page.getByLabel('Postal code').fill('m6k3p6')
  await page.getByLabel('Your name').fill('Test Person')
  await page.getByLabel('Phone number').fill('416 555 0123')
}

/** What coming back to the app does, instead of waiting for the next check for news. */
export const comeBack = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
