import { type Page, expect, test } from '@playwright/test'
import { ADMIN, CLEANER, CUSTOMER, chargeTax, comeBack, fillTime, signIn, signUpCleaner, sql, unique } from './helpers'

test.use({ viewport: { width: 390, height: 844 } })
test.beforeAll(() => {
  sql(`update payment_mode set mode = 'test'`)
  chargeTax(true)
  // Visits that other tests left open would be offered to this cleaner too.
  sql(`update bookings set status = 'no_match' where status = 'requested'`)
})
test.afterAll(() => void sql(`update payment_mode set mode = 'off'`))

/** Presses a button that opens a Stripe page in a new tab, does something there, and comes back. */
async function atStripe(page: Page, button: string, act: (tab: Page) => Promise<void>) {
  const opened = page.waitForEvent('popup')
  await page.getByRole('button', { name: button }).click()
  const tab = await opened
  const closed = tab.waitForEvent('close')
  await act(tab)
  // The website closes it when Stripe sends the person back.
  await closed
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
}

test('a visit is held, paid, tipped and refunded', async ({ page, browser }) => {
  test.setTimeout(200_000)
  const cleanerEmail = unique('paid-cleaner')
  const payer = unique('payer')
  const cleaner = await (
    await browser.newContext({ viewport: { width: 390, height: 844 } })
  ).newPage()
  await signUpCleaner(cleaner, cleanerEmail)
  sql(`update cleaners set status = 'approved', display_name = 'Bea', phone = '+14165550188',
         languages = '{en}', has_supplies = true, areas = '{toronto_west}',
         slots = array(select (d * 100 + 11)::smallint from generate_series(0, 6) d)
       where email = '${cleanerEmail}';
       insert into cleaner_documents (cleaner_id, kind, path, status, expires_on)
       select user_id, 'insurance', user_id || '/insurance', 'approved', current_date + 300
       from cleaners where email = '${cleanerEmail}'`)
  await cleaner.goto(CLEANER)
  await atStripe(cleaner, 'Add bank details', async () => {})
  await expect(cleaner.getByRole('button', { name: 'Add bank details' })).toHaveCount(0)

  // A card is needed before the request. This one will be refused later.
  await page.goto(CUSTOMER)
  await page.getByRole('button', { name: 'Book a clean' }).click()
  await page.getByRole('button', { name: 'Choose a time' }).click()
  await fillTime(page)
  await page.getByRole('button', { name: 'Review booking' }).click()
  await signIn(page, payer, 'Confirm')
  await expect(page.getByRole('button', { name: 'Request this clean' })).toBeDisabled()
  await atStripe(page, 'Add a card', (tab) =>
    tab.getByRole('link', { name: 'Use card 0002' }).click(),
  )
  await expect(page.getByText('Visa ending in 0002')).toBeVisible()
  await page.getByRole('button', { name: 'Request this clean' }).click()
  await expect(page.getByRole('heading', { name: 'Looking for a cleaner' })).toBeVisible()
  await comeBack(cleaner)
  await cleaner.getByRole('button', { name: 'Accept job' }).click()
  await expect(cleaner.getByRole('heading', { name: '1204 - 1 Example Street' })).toBeVisible()
  await comeBack(page)
  await expect(page.getByText('Your card is held 24 hours before the visit.')).toBeVisible()

  // The day comes, and the bank says no
  sql(`update bookings set visit_date = (now() at time zone 'America/Toronto')::date,
         starts_at = now() + interval '5 minutes'
       where id = (select id from bookings order by created_at desc limit 1)`)
  await expect(async () => {
    await comeBack(page)
    await expect(page.getByText('Your card was refused')).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 30_000 })
  await cleaner.getByRole('button', { name: 'I am on my way' }).click()
  await expect(cleaner.getByRole('alert')).toContainText('has not gone through yet')
  await atStripe(page, 'Use another card', (tab) =>
    tab.getByRole('link', { name: 'Use card 4242' }).click(),
  )
  await expect(async () => {
    await comeBack(page)
    await expect(page.getByText('$220.35 is held on your card.')).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 30_000 })

  // The work, and then the money
  for (const step of ['I am on my way', 'I have arrived', 'Start cleaning']) {
    await cleaner.getByRole('button', { name: step }).click()
  }
  await expect(cleaner.getByText('0 of 6 done')).toBeVisible()
  for (const box of await cleaner.getByRole('checkbox').all()) await box.click()
  await cleaner.getByRole('button', { name: 'Finish job' }).click()
  await expect(cleaner.getByText('Thank you. The customer has 24 hours')).toBeVisible()
  await expect(async () => {
    await comeBack(page)
    await expect(page.getByText('$220.35 paid.')).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 30_000 })
  await page.getByRole('radio', { name: '$30', exact: true }).click()
  await page.getByRole('button', { name: 'Send a $30 tip' }).click()
  await expect(page.getByText('You left a $30 tip. Thank you.')).toBeVisible()
  await expect(async () => {
    await comeBack(cleaner)
    await expect(cleaner.getByText('You got a $30 tip.')).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 30_000 })

  // The owner refunds a part
  const owner = unique('payer-owner')
  const admin = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage()
  await admin.goto(`${ADMIN}#payments`)
  await signIn(admin, owner, 'Sign in')
  await expect(admin.getByText('is not an admin account')).toBeVisible()
  sql(`select private.make_owner('${owner}')`)
  await admin.reload()
  await expect(admin.getByRole('heading', { name: 'Test payments are on' })).toBeVisible()
  const visit = admin.getByRole('row', { name: /Clean.*\$220\.35.*Paid/ })
  await expect(visit).toContainText('$74.10')
  await visit.getByRole('button', { name: /Refund/ }).click()
  await admin.getByLabel('Amount in dollars').fill('50')
  await admin.getByLabel('Reason, for our records').fill('The tub was missed')
  await admin.getByRole('button', { name: 'Refund $50.00' }).click()
  await expect(async () => {
    await comeBack(page)
    await expect(page.getByText('$50.00 refunded.')).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 30_000 })

  // What the cleaner is owed waits until the owner settles a report: $113.06 of the visit, and the tip
  const payouts = async (words: string) => {
    await cleaner.goto(CLEANER)
    await cleaner.getByRole('link', { name: 'Earnings' }).click()
    await expect(cleaner.getByText(words).last()).toBeVisible({ timeout: 2_000 })
  }
  await page.getByRole('button', { name: 'Something was missed' }).click()
  await page.getByLabel(/what happened/i).fill('The tub')
  await page.getByRole('button', { name: 'Send the report' }).click()
  await expect(page.getByText('We received your report.')).toBeVisible()
  await expect(() => payouts('$143.06 waits until we settle a customer’s report.')).toPass({ timeout: 30_000 })
  await admin.getByRole('button', { name: 'Bookings' }).click()
  await admin.getByLabel(/Your answer/).fill('We refunded $50')
  await admin.getByRole('button', { name: 'Settle' }).click()
  await expect(() => payouts('$143.06')).toPass({ timeout: 30_000 })
  await expect(cleaner.getByText('waits until we settle')).toHaveCount(0)

  // The statement: $195 less 25%, the tip, and the cleaner's part of the refund
  await cleaner.getByRole('button', { name: /\$143\.06$/ }).click()
  await expect(cleaner.getByRole('heading', { name: /^Statement for/ })).toBeVisible()
  await expect(cleaner.getByText('These are test payments, not real income.')).toBeVisible()
  await expect(cleaner.getByText('−$33.19').first()).toBeVisible()
  await expect(cleaner.getByText(/in sales tax\. EzeVo sends it/)).toBeVisible()
  await expect(cleaner.getByText('Sent to you')).toHaveCount(0)
  expect(sql(`select sum(pay) from private.statement_lines((select user_id from cleaners where email = '${cleanerEmail}'))`))
    .toBe('14306')

  // Monday comes
  sql(`update payments set captured_at = captured_at - interval '7 days' where status = 'captured';
       delete from private.payout_runs`)
  const week = cleaner.getByText(/^Week before/)
  await expect(async () => {
    await payouts('Next payout')
    await expect(week).toBeVisible({ timeout: 1_000 })
    await expect(week).not.toContainText('being sent', { timeout: 100 })
  }).toPass({ timeout: 45_000 })
  await admin.getByRole('button', { name: 'Payments' }).click()
  await expect(admin.getByRole('row', { name: /Bea.*\$143\.06.*Sent/ })).toBeVisible()

  // The payout is on this month's statement, apart from what was earned
  const thisMonth = new Intl.DateTimeFormat('en-CA', { month: 'long', year: 'numeric', timeZone: 'America/Toronto' })
  await cleaner.getByRole('button', { name: new RegExp(`^${thisMonth.format(new Date())}, `) }).click()
  await expect(cleaner.getByText('Sent to you')).toBeVisible()
  await expect(cleaner.getByText('What you earned in a week is sent the Monday after')).toBeVisible()

  // The owner blocks the customer, and lets someone else into the admin site
  await admin.getByRole('button', { name: 'Bookings' }).click()
  const customer = admin.getByRole('row', { name: /Finished/ }).first()
  await customer.getByRole('button', { name: 'Block' }).click()
  await customer.getByLabel('Reason, for our records').fill('Test')
  await customer.getByRole('button', { name: 'Block this customer' }).click()
  await expect(customer.getByText('Blocked: Test')).toBeVisible()
  expect(sql('select email from private.blocked_customers')).toContain(payer)
  await admin.getByRole('button', { name: 'Team' }).click()
  await admin.getByRole('button', { name: 'Add someone' }).click()
  await admin.getByLabel(/Their email/).fill(cleanerEmail)
  await admin.getByLabel('Their name').fill('Sam Example')
  await admin.getByLabel('Position').fill('Manager, Toronto')
  await admin.getByLabel('Job role').selectOption('Customer support')
  await admin.getByRole('button', { name: 'Save' }).click()
  const row = admin.getByRole('row', { name: new RegExp(cleanerEmail) })
  await expect(row).toContainText('Manager, Toronto')
  await expect(row).toContainText('Customer support')
  await row.getByRole('button', { name: /^Remove/ }).click()
  await row.getByRole('button', { name: /^Yes, remove/ }).click()
  await expect(row).toHaveCount(0)

  // What Stripe was asked for: every payment into EzeVo's own balance, then the cleaner's part
  const log = await (await fetch('http://localhost:4110/log')).json()
  expect(log.filter((x: { invalid?: string }) => x.invalid)).toEqual([])
  const sent = (end: string) =>
    log.filter((x: { path: string; status: number }) => x.path.endsWith(end) && x.status === 200)
  const account = sql(`select stripe_account from cleaner_accounts a join cleaners c
    on c.user_id = a.cleaner_id where c.email = '${cleanerEmail}'`)
  expect(sent('/capture').at(-1)).toMatchObject({
    account: '',
    form: { amount_to_capture: '22035' },
  })
  const tip = sent('payment_intents').at(-1)
  expect(tip).toMatchObject({ account: '', form: { amount: '3000', capture_method: 'automatic' } })
  expect(tip.form).not.toHaveProperty('application_fee_amount')
  expect(sent('refunds').at(-1)).toMatchObject({
    account: '',
    form: { amount: '5000' },
  })
  const transfers = sent('transfers').filter((x: { method: string }) => x.method === 'POST')
  expect(
    transfers.map((x: { form: { amount: string; destination: string } }) => [x.form.amount, x.form.destination]).sort(),
  ).toEqual([
    ['11306', account],
    ['3000', account],
  ])

  // The customer deletes the account: the card goes at Stripe too, and the payment stays
  await page.goto(CUSTOMER)
  await page.getByRole('link', { name: 'Me', exact: true }).click()
  await page.getByRole('button', { name: 'Delete my account' }).click()
  await page.getByRole('button', { name: 'Yes, delete it' }).click()
  await expect(page.getByLabel('Email')).toBeVisible()
  expect(sql(`select count(*) from auth.users where email = '${payer}'`)).toBe('0')
  expect(sql(`select count(*) from payments where status = 'captured'`)).not.toBe('0')
  sql('select private.run_clean_up()')
  await expect(() => expect(sql('select count(*) from private.clean_ups')).toBe('0')).toPass()
  const after = await (await fetch('http://localhost:4110/log')).json()
  expect(after.at(-1)).toMatchObject({ method: 'DELETE', status: 200 })
  expect(after.filter((x: { invalid?: string }) => x.invalid)).toEqual([])
})
