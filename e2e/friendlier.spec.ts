import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { CLEANER, CUSTOMER, comeBack, fillPlace, fillTime, signIn, signUpCleaner, sql, unique } from './helpers'

test.use({ viewport: { width: 390, height: 844 } })

const LATEST = '(select id from bookings order by created_at desc limit 1)'

test('book again with the same cleaner, move it, and take a day off', async ({ page, browser }) => {
  test.setTimeout(120_000)
  const cleanerEmail = unique('dana')
  const phone = { viewport: { width: 390, height: 844 } }
  const cleaner = await (await browser.newContext(phone)).newPage()
  await signUpCleaner(cleaner, cleanerEmail)
  sql(`update cleaners set status = 'approved', display_name = 'Dana', phone = '+14165550188',
         languages = '{en}', has_supplies = true, areas = '{toronto_west}',
         slots = array(select (d * 100 + h)::smallint from generate_series(0, 6) d, unnest(array[9, 11, 13, 15]) h)
       where email = '${cleanerEmail}';
       insert into cleaner_documents (cleaner_id, kind, path, status, expires_on)
       select user_id, 'insurance', user_id || '/insurance', 'approved', current_date + 300
       from cleaners where email = '${cleanerEmail}'`)

  // A first visit, done
  await page.goto(CUSTOMER)
  await page.getByRole('button', { name: 'Book a clean' }).click()
  await page.getByRole('button', { name: 'Choose a time' }).click()
  await expect(page.getByText('Who should come?')).toHaveCount(0)
  await fillTime(page)
  await page.getByRole('button', { name: 'Review booking' }).click()
  await signIn(page, unique('regular'), 'Confirm')
  await page.getByRole('button', { name: 'Request this clean' }).click()
  await expect(page.getByRole('heading', { name: 'Looking for a cleaner' })).toBeVisible()
  sql(`update bookings set status = 'accepted',
         cleaner_id = (select user_id from cleaners where email = '${cleanerEmail}') where id = ${LATEST}`)
  sql(`update bookings set status = 'finished' where id = ${LATEST}`)

  // The same again, from the home page
  await page.goto(CUSTOMER)
  await page.getByRole('button', { name: 'Book again' }).click()
  await expect(page.getByRole('radio', { name: /Ask Dana first/ })).toBeChecked()
  await page.getByRole('button', { name: 'Next month' }).click()
  await page.getByRole('radio', { name: /\b16$/ }).click()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(page.getByLabel('Street address')).toHaveValue('1 Example Street')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await page.getByRole('button', { name: 'Request this clean' }).click()
  await expect(page.getByText('Step 1 of 5', { exact: false })).toBeVisible()
  expect(sql(`select preferred_until > now() from bookings where id = ${LATEST}`)).toBe('t')

  await cleaner.goto(CLEANER)
  await expect(cleaner.getByText(/ 16, 11:00/)).toBeVisible()
  await cleaner.getByRole('button', { name: 'See the details' }).click()
  await expect(cleaner.getByText('About $48.75 an hour').last()).toBeVisible()
  await cleaner.getByRole('button', { name: 'Accept job' }).click()
  await expect(cleaner.getByRole('heading', { name: '1204 - 1 Example Street' })).toBeVisible()

  // Into a calendar
  await comeBack(page)
  await expect(page.getByRole('heading', { name: 'A cleaner accepted' })).toBeVisible()
  const saved = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Add to my calendar' }).click()
  expect(readFileSync(await (await saved).path(), 'utf8')).toContain('BEGIN:VEVENT')

  // Ready-made messages fill the field, and wait for Send
  await page.getByRole('button', { name: 'Messages' }).click()
  await page.getByRole('group', { name: 'Ready-made messages' }).getByRole('button').first().click()
  await expect(page.getByLabel('Your message')).not.toHaveValue('')
  expect(sql(`select count(*) from chat_messages where booking_id = ${LATEST}`)).toBe('0')
  await page.getByRole('button', { name: 'Back' }).click()

  // A new day: the cleaner is asked again
  await page.getByRole('button', { name: 'Move this visit' }).click()
  await page.getByRole('button', { name: 'Next month' }).click()
  await page.getByRole('radio', { name: /\b17$/ }).click()
  await page.getByRole('button', { name: 'Move the visit' }).click()
  await expect(page.getByText('Step 1 of 5', { exact: false })).toBeVisible()
  expect(sql(`select extract(day from visit_date) || status from bookings where id = ${LATEST}`)).toBe('17requested')
  await cleaner.goto(CLEANER)
  await expect(cleaner.getByText(/ 17, 11:00/)).toBeVisible()

  // That day off: the offer goes
  await cleaner.getByRole('link', { name: 'Calendar' }).click()
  await cleaner.getByRole('button', { name: 'Next month' }).click()
  await expect(cleaner.getByRole('radio', { name: /\b17, New job offer$/ })).toBeVisible()
  await cleaner.getByRole('radio', { name: /\b20, Free$/ }).click()
  await cleaner.getByRole('switch', { name: 'Take this day off' }).click()
  await expect(cleaner.getByRole('radio', { name: /\b20, Day off$/ })).toBeChecked()
  await cleaner.getByRole('switch', { name: 'Take this day off' }).click()
  await expect(cleaner.getByRole('radio', { name: /\b20, Free$/ })).toBeChecked()
  await cleaner.getByRole('button', { name: 'Take several days off' }).click()
  await cleaner.getByRole('button', { name: 'Next month' }).click()
  await cleaner.getByRole('checkbox', { name: /\b17$/ }).click()
  await expect(cleaner.getByRole('checkbox', { name: /\b17$/ })).toBeChecked()
  await expect(async () =>
    expect(sql(`select count(*) from cleaner_days_off d join cleaners c on c.user_id = d.cleaner_id
      where c.email = '${cleanerEmail}'`)).toBe('1'),
  ).toPass({ timeout: 5_000 })
  await cleaner.goto(CLEANER)
  await expect(cleaner.getByText('No offers right now', { exact: false })).toBeVisible()

  // A goal, and help
  await cleaner.getByRole('link', { name: 'Earnings' }).click()
  await cleaner.getByRole('button', { name: 'Set a weekly goal' }).click()
  await cleaner.getByLabel(/goal/i).last().fill('500')
  await cleaner.getByRole('button', { name: 'Save' }).click()
  await expect(cleaner.getByRole('progressbar').first()).toBeVisible()
  await cleaner.reload()
  await expect(cleaner.getByRole('button', { name: 'Change my goal' })).toBeVisible()
  await page.goto(`${CUSTOMER}/help`)
  await page.getByRole('button', { name: 'Can I move a visit?' }).click()
  await expect(page.getByText(/Free until 24 hours/)).toBeVisible()
})

test('what matters most, running late, and a compliment', async ({ page, browser }) => {
  test.setTimeout(90_000)
  const cleanerEmail = unique('eli')
  const cleaner = await (
    await browser.newContext({ viewport: { width: 390, height: 844 } })
  ).newPage()
  await signUpCleaner(cleaner, cleanerEmail)
  sql(`update cleaners set status = 'approved', display_name = 'Eli' where email = '${cleanerEmail}'`)

  await page.goto(CUSTOMER)
  await page.getByRole('button', { name: 'Book a clean' }).click()
  await page.getByRole('button', { name: 'Choose a time' }).click()
  await fillTime(page)
  await page.getByRole('button', { name: 'Review booking' }).click()
  await signIn(page, unique('fan'), 'Confirm')
  await page.getByRole('button', { name: 'Request this clean' }).click()
  await page.getByRole('button', { name: 'Choose', exact: true }).click()
  const wishes = page.getByRole('group', { name: 'What matters most' }).getByRole('checkbox')
  for (const n of [0, 1, 2]) await wishes.nth(n).click()
  await expect(wishes.nth(3)).toBeDisabled()
  await wishes.nth(0).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('button', { name: 'Change', exact: true })).toBeVisible()
  expect(sql(`select cardinality(focus) from bookings where id = ${LATEST}`)).toBe('2')

  sql(`update bookings set status = 'accepted', visit_date = (now() at time zone 'America/Toronto')::date,
         cleaner_id = (select user_id from cleaners where email = '${cleanerEmail}') where id = ${LATEST}`)
  await comeBack(page)
  await expect(page.getByRole('heading', { name: 'Before the visit' })).toBeVisible()
  await cleaner.goto(CLEANER)
  await cleaner.getByRole('button', { name: 'See this job' }).click()
  await expect(cleaner.getByRole('heading', { name: 'What matters most' })).toBeVisible()
  await cleaner.getByRole('button', { name: 'I am running late' }).click()
  await cleaner.getByRole('button', { name: '20 minutes' }).click()
  await expect(cleaner.getByText('The customer knows you are about 20 minutes late.')).toBeVisible()
  await comeBack(page)
  await expect(page.getByText('Running about 20 minutes late.')).toBeVisible()

  sql(`update bookings set status = 'finished', finished_at = now() where id = ${LATEST}`)
  await comeBack(page)
  await page.getByRole('radio', { name: /^5/ }).click()
  await page.getByRole('checkbox', { name: 'On time' }).click()
  await page.getByRole('button', { name: 'Send my review' }).click()
  await expect(page.getByRole('heading', { name: 'Your review' })).toBeVisible()
  expect(sql(`select compliments from reviews where booking_id = ${LATEST}`)).toBe('{on_time}')
})

test('Express: whoever wants these jobs is asked at once, and the first to accept comes', async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000)
  const email = unique('finn')
  const cleaner = await (
    await browser.newContext({ viewport: { width: 390, height: 844 } })
  ).newPage()
  await signUpCleaner(cleaner, email)
  // No hours at all: Express follows its own switch.
  sql(`update cleaners set status = 'approved', display_name = 'Finn', phone = '+14165550188',
         languages = '{en}', has_supplies = true, areas = '{toronto_west}'
       where email = '${email}';
       insert into cleaner_documents (cleaner_id, kind, path, status, expires_on)
       select user_id, 'insurance', user_id || '/insurance', 'approved', current_date + 300
       from cleaners where email = '${email}'`)

  await page.goto(CUSTOMER)
  await page.getByRole('button', { name: 'Express, today' }).click()
  await page.getByRole('button', { name: 'Choose a time' }).click()
  await expect(page.getByRole('radio', { name: /^Express/ })).toBeChecked()
  await expect(page.getByText('How often')).toHaveCount(0)
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await fillPlace(page)
  await page.getByRole('button', { name: 'Review booking' }).click()
  await expect(page.getByText('Cancel free until a cleaner accepts.', { exact: false })).toBeVisible()
  await signIn(page, unique('hurry'), 'Confirm')
  await page.getByRole('button', { name: 'Request Express now' }).click()
  await expect(page.getByRole('heading', { name: 'Finding someone right now' })).toBeVisible()
  expect(sql(`select express and asap and cancellation_fee_cents is null from bookings where id = ${LATEST}`)).toBe('t')

  // Not for those who have not asked for it
  await cleaner.goto(CLEANER)
  await expect(cleaner.getByText('No offers right now', { exact: false })).toBeVisible()
  await cleaner.getByRole('button', { name: 'Get Express jobs' }).click()
  for (const name of [/jobs for today/, /evening and night/]) {
    await cleaner.getByRole('switch', { name }).click()
    await expect(cleaner.getByRole('switch', { name })).toBeChecked()
    await expect
      .poll(() =>
        sql(`select ${name.source.includes('today') ? 'takes_express' : 'takes_after_hours'}
             from cleaners where email = '${email}'`),
      )
      .toBe('t')
  }
  await cleaner.getByRole('link', { name: 'Jobs' }).click()
  await expect(cleaner.getByText('First to accept gets it')).toBeVisible()
  await cleaner.getByRole('button', { name: 'See the details' }).click()

  // Someone else is faster, then it comes back
  sql(`update bookings set status = 'accepted',
         cleaner_id = (select user_id from cleaners where status = 'approved' and email <> '${email}' limit 1)
       where id = ${LATEST}`)
  await cleaner.getByRole('button', { name: 'Accept job' }).click()
  await expect(cleaner.getByRole('heading', { name: 'Someone else was faster' })).toBeVisible()
  sql(`update bookings set status = 'requested', cleaner_id = null where id = ${LATEST}`)
  await cleaner.goto(CLEANER)
  await cleaner.getByRole('button', { name: 'Accept job' }).click()
  await expect(cleaner.getByRole('heading', { name: '1204 - 1 Example Street' })).toBeVisible()
  await cleaner.getByRole('button', { name: 'I am on my way' }).click()
  await expect(cleaner.getByRole('button', { name: 'I have arrived' })).toBeVisible()
  await comeBack(page)
  await expect(page.getByRole('heading', { name: 'Your cleaner is on the way' })).toBeVisible()
})
