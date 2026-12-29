import { type Page, expect, test } from '@playwright/test'
import {
  ADMIN,
  CLEANER,
  CUSTOMER,
  chargeTax,
  comeBack,
  fillTime,
  signIn,
  signUpCleaner,
  sql,
  unique,
} from './helpers'

test.use({ viewport: { width: 390, height: 844 } })

test.beforeAll(() => void chargeTax(true))

test('a customer books, the owner changes the price, and the booking keeps its own', async ({
  page,
  browser,
}) => {
  await page.goto(CUSTOMER)
  await page.getByRole('button', { name: 'Book a clean' }).click()
  await page.getByRole('checkbox', { name: /Inside oven/ }).click()
  await expect(page.getByText('$225', { exact: true }).last()).toBeVisible()
  await page.getByRole('button', { name: 'Choose a time' }).click()

  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(page.getByText('Choose a date.').first()).toBeVisible()
  await fillTime(page, /Every week/)
  await page.getByRole('radio', { name: 'Lockbox' }).click()
  await page.getByLabel('Lockbox code').fill('4821')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await expect(page.getByText('$254.25', { exact: true }).first()).toBeVisible()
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
  await expect(page.getByRole('heading', { name: 'Looking for a cleaner' })).toBeVisible()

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
  await expect(page.getByRole('heading', { name: 'Day and time' })).toBeVisible()
  await expect(page.getByText('How often')).toHaveCount(0)
  await fillTime(page)
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByRole('button', { name: 'Review booking' }).click()
  await expect(page.getByText('Add at least one photo.').first()).toBeVisible()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Add photos' }).click()
  await (await chooser).setFiles('../apps/customer/assets/icon.png')
  await expect(page.getByRole('button', { name: 'Remove photo 1' })).toBeVisible()
  await page.getByRole('button', { name: 'Review booking' }).click()
  await signIn(page, unique('mover'), 'Confirm')
  await page.getByRole('button', { name: 'Request this clean' }).click()
  await expect(page.getByRole('heading', { name: 'Looking for a cleaner' })).toBeVisible()
  expect(
    sql(`select count(*) from storage.objects o join bookings b on o.name = b.photo_paths[1]
         where b.clean_type = 'move'`),
  ).not.toBe('0')
})

test('a city that is not open cannot be booked, in French too', async ({ page }) => {
  await page.goto(CUSTOMER)
  await page.getByRole('button', { name: 'Français' }).click()
  await page.getByLabel('Province').selectOption('QC')
  await page.getByLabel('Ville').selectOption('montreal')
  await expect(page.getByText('Le ménage à domicile arrive bientôt à Montréal')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Réserver un ménage' })).toHaveCount(0)

  await page.getByLabel('Province').selectOption('ON')
  await page.getByLabel('Ville').selectOption('toronto')
  await page.getByRole('button', { name: 'Réserver un ménage' }).click()
  await page.goto(`${CUSTOMER}/book/place`)
  await page.getByLabel('Code postal').fill('H2X 1Y4')
  await expect(page.getByText(/Cette adresse est à Montréal/)).toBeVisible()
})

async function choosePhoto(page: Page, button: string) {
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: button }).first().click()
  await (await chooser).setFiles('../apps/customer/assets/icon.png')
}

test('a cleaner signs up, is approved, and does a job from offer to finish', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000)
  const phone = { viewport: { width: 390, height: 844 } }

  // Signing up
  const cleaner = await (
    await browser.newContext({
      ...phone,
      permissions: ['geolocation'],
      geolocation: { latitude: 43.64, longitude: -79.42 },
    })
  ).newPage()
  const address = unique('cleaner')
  await signUpCleaner(cleaner, address)
  const asks = (name: string) => expect(cleaner.getByRole('heading', { name })).toBeVisible()
  const next = () => cleaner.getByRole('button', { name: 'Continue', exact: true }).click()

  // Emails follow the language chosen in the app
  const language = () => sql(`select language from cleaners where email = '${address}'`)
  await cleaner.getByRole('button', { name: 'Français' }).click()
  await asks('Comment vous appelez-vous?')
  await expect.poll(language).toBe('fr')
  await cleaner.getByRole('button', { name: 'English' }).click()
  await expect.poll(language).toBe('en')

  // About them, one question at a time
  await next()
  await expect(cleaner.getByText('Please fill in or correct: Name customers see, Legal name.')).toBeVisible()
  await cleaner.getByLabel('Name customers see').fill('Ana')
  await cleaner.getByLabel('Legal name').fill('Ana Example')
  await next()
  await asks('Your phone and address')
  await cleaner.getByLabel('Phone number').fill('416 555 0199')
  await cleaner.getByLabel('Home address').fill('2 Example Street')
  await cleaner.getByLabel('City').fill('Toronto')
  await cleaner.getByLabel('Date of birth').fill('2015-05-31')
  await next()
  await expect(cleaner.getByText('You must be at least 18')).toBeVisible()
  await cleaner.getByLabel('Date of birth').fill('19900531')
  await expect(cleaner.getByLabel('Date of birth')).toHaveValue('1990-05-31')
  await next()
  await asks('Who can speak for you?')

  // Someone who stops here goes on from here
  await cleaner.goto(CLEANER)
  await expect(cleaner.getByText('2 of 11 steps done')).toBeVisible()
  await cleaner.getByRole('button', { name: 'Continue: Two references' }).click()
  for (const n of [1, 2]) {
    await cleaner.getByLabel(`Name of reference ${n}`).fill(`Reference ${n}`)
    await cleaner.getByLabel(`Phone of reference ${n}`).fill(`416 555 010${n}`)
  }
  await next()

  // Their work
  await asks('Where do you want to work?')
  await cleaner.getByRole('checkbox', { name: /Liberty Village/ }).click()
  await next()
  await asks('When can you work?')
  for (const chip of await cleaner.getByRole('checkbox').all()) await chip.click()
  await next()
  await asks('Two quick ones')
  await expect(cleaner.getByRole('checkbox', { name: 'English' })).toBeChecked()
  await cleaner.getByRole('switch', { name: /I bring my own supplies/ }).click()
  await next()

  // Their documents. The selfie is the profile photo too, and the record check comes later.
  await asks('Take a photo of your ID')
  expect(sql(`select cardinality(slots) from cleaners where email = '${address}'`)).toBe('28')
  await choosePhoto(cleaner, 'Choose a photo')
  await next()
  await asks('Now a selfie')
  await choosePhoto(cleaner, 'Choose a photo')
  await next()
  await asks('Your criminal record check')
  await cleaner.getByRole('button', { name: 'I do not have it yet' }).click()
  await asks('Your insurance')
  await choosePhoto(cleaner, 'Choose a photo')
  await next()
  await expect(cleaner.getByText('10 of 11 steps done')).toBeVisible()
  await expect(cleaner.getByRole('button', { name: 'Send my application' })).toHaveCount(0)
  await cleaner.getByRole('button', { name: 'Continue: Criminal record check' }).click()
  await choosePhoto(cleaner, 'Choose a photo')
  await next()
  await expect(cleaner.getByText('Tick the box to share your record check.')).toBeVisible()
  await cleaner.getByRole('checkbox', { name: /I have seen the result/ }).click()
  await next()
  await cleaner.getByRole('button', { name: 'Send my application' }).click()
  await expect(cleaner.getByText('We are reviewing your application')).toBeVisible()

  // A person checks every document
  const owner = unique('reviewer')
  const admin = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage()
  await admin.goto(ADMIN)
  await signIn(admin, owner, 'Sign in')
  await expect(admin.getByText('is not an admin account')).toBeVisible()
  sql(`select private.make_owner('${owner}')`)
  await admin.reload()
  await admin.getByRole('button', { name: 'Cleaners' }).click()
  await admin.getByRole('button', { name: 'Open Ana' }).first().click()
  await expect(admin.getByRole('img', { name: 'Photo ID' })).toBeVisible()
  await admin.getByRole('button', { name: 'Approve this cleaner' }).click()
  await expect(admin.getByRole('alert')).toContainText('Approve all five documents')
  await admin.getByLabel('Insurance end date').fill(`${new Date().getFullYear() + 1}-12-01`)
  for (const kind of ['Photo ID', 'Selfie', 'Criminal record check', 'Insurance certificate', 'Profile photo']) {
    const approve = admin.getByRole('button', { name: `Approve ${kind}` })
    await approve.click()
    await expect(approve).toHaveCount(0)
  }
  await admin.getByLabel('I spoke with both references').click()
  await expect(admin.getByLabel('I spoke with both references')).toBeChecked()
  await admin.getByLabel('I held the video call').click()
  await expect(admin.getByLabel('I held the video call')).toBeChecked()
  await admin.getByRole('button', { name: 'Approve this cleaner' }).click()
  await expect(admin.getByRole('button', { name: 'Pause this cleaner' })).toBeVisible()

  // A customer books, and the cleaner is offered the job
  await page.goto(CUSTOMER)
  await page.getByRole('button', { name: 'Book a clean' }).click()
  await page.getByRole('button', { name: 'Choose a time' }).click()
  await fillTime(page, /Every week/)
  await page.getByRole('radio', { name: 'Lockbox' }).click()
  await page.getByLabel('Lockbox code').fill('4821')
  await page.getByRole('switch', { name: /may take a photo/ }).click()
  await page.getByRole('button', { name: 'Review booking' }).click()
  await signIn(page, unique('booker'), 'Confirm')
  await page.getByRole('button', { name: 'Request this clean' }).click()
  await expect(page.getByRole('heading', { name: 'Looking for a cleaner' })).toBeVisible()

  await cleaner.reload()
  await expect(cleaner.getByText('$146.25').first()).toBeVisible()
  await cleaner.getByRole('button', { name: 'See the details' }).first().click()
  await expect(cleaner.getByText('You see the exact address after you accept.')).toBeVisible()
  await expect(cleaner.getByText('1 Example Street')).toHaveCount(0)
  await cleaner.getByRole('button', { name: 'Accept job' }).click()
  await expect(cleaner.getByRole('heading', { name: '1204 - 1 Example Street' })).toBeVisible()
  await expect(cleaner.getByText('The code shows here on the day')).toBeVisible()
  await cleaner.getByRole('button', { name: 'I am on my way' }).click()
  await expect(cleaner.getByRole('alert')).toContainText('You can start this job on its day.')
  await page.goto(CUSTOMER)
  await page.getByRole('link', { name: 'My bookings' }).click()
  await page.getByRole('button', { name: /A cleaner accepted/ }).click()
  await expect(page.getByText('Ana', { exact: true })).toBeVisible()
  await expect(page.getByText('Criminal record check').filter({ visible: true }).first()).toBeVisible()

  // They write to each other
  await cleaner.getByRole('button', { name: 'Messages' }).click()
  await cleaner.getByLabel('Your message').fill('Is there parking?')
  await cleaner.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(cleaner.getByText('Is there parking?')).toBeVisible()
  await comeBack(page)
  await page.getByRole('button', { name: 'Messages (1 new)' }).click()
  await expect(page.getByText('Is there parking?')).toBeVisible()
  await page.getByLabel('Your message').fill('Yes, behind the building')
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(cleaner.getByText('Yes, behind the building')).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('button', { name: 'Messages', exact: true })).toBeVisible()
  await cleaner.getByRole('button', { name: 'Back' }).click()

  // The day comes
  sql(`update bookings set visit_date = (now() at time zone 'America/Toronto')::date,
       starts_at = now() - interval '5 minutes'
       where id = (select id from bookings order by created_at desc limit 1)`)
  await cleaner.getByRole('button', { name: 'I am on my way' }).click()
  await expect(cleaner.getByText('Code: 4821')).toBeVisible()
  await cleaner.getByRole('switch', { name: /Share my location/ }).click()
  await expect(() => expect(sql('select latitude from positions')).toBe('43.64')).toPass()
  await comeBack(page)
  await expect(page.getByText('Where Ana is now')).toBeVisible()
  await expect(page.locator('.leaflet-container path.leaflet-interactive')).toBeVisible()
  await cleaner.getByRole('button', { name: 'I have arrived' }).click()
  await expect(cleaner.getByRole('heading', { name: 'You have arrived' })).toBeVisible()
  expect(sql('select count(*) from positions')).toBe('0')
  await cleaner.getByRole('button', { name: /Send a new price/ }).click()
  await cleaner.getByLabel('Amount to add, before tax').fill('40')
  await cleaner.getByLabel('What is different?').fill('There is a third bedroom')
  await cleaner.getByRole('button', { name: 'Send to the customer' }).click()
  await expect(cleaner.getByText(/Waiting for the customer/)).toBeVisible()
  await expect(cleaner.getByRole('button', { name: 'Start cleaning' })).toBeDisabled()
  await comeBack(page)
  await page.getByRole('button', { name: 'Approve the new price' }).click()
  await expect(page.getByText('$265.55').first()).toBeVisible()
  await comeBack(cleaner)
  await cleaner.getByRole('button', { name: 'Start cleaning' }).click()
  await expect(cleaner.getByText('0 of 6 done')).toBeVisible()
  for (const box of await cleaner.getByRole('checkbox').all()) await box.click()
  await expect(cleaner.getByText('6 of 6 done')).toBeVisible()
  await expect(cleaner.getByRole('button', { name: 'Finish job' })).toBeDisabled()
  await expect(cleaner.getByText(/^Tick every task/)).toBeVisible()
  await choosePhoto(cleaner, 'Kitchen photo')
  await choosePhoto(cleaner, 'Bathroom photo')
  await cleaner.getByRole('button', { name: 'Finish job' }).click()
  await expect(cleaner.getByText('Thank you. The customer has 24 hours')).toBeVisible()

  // Each rates the other, and sees the other's review once both are in
  await cleaner.getByRole('radio', { name: '5 stars' }).click()
  await cleaner.getByRole('button', { name: 'Send my review' }).click()
  await expect(cleaner.getByText('Your review')).toBeVisible()
  await comeBack(page)
  await expect(page.getByText('What your cleaner wrote')).toHaveCount(0)
  await page.getByRole('radio', { name: '4 stars' }).click()
  await page.getByLabel('Comment, if you like').fill('Careful work')
  await page.getByRole('button', { name: 'Send my review' }).click()
  await expect(page.getByText('What your cleaner wrote')).toBeVisible()
  await cleaner.getByRole('button', { name: 'Back' }).click()
  await cleaner.getByRole('link', { name: 'Earnings' }).click()
  await expect(cleaner.getByText('$176.25').filter({ visible: true }).first()).toBeVisible()
  await cleaner.getByRole('link', { name: 'Me', exact: true }).click()
  await cleaner.getByRole('button', { name: 'My reviews' }).click()
  await expect(cleaner.getByText('1 review', { exact: true })).toBeVisible()

  // The customer reports a problem, and the owner answers
  await expect(page.getByRole('img', { name: 'Finished kitchen' })).toBeVisible()
  await page.getByRole('button', { name: 'Something was missed' }).click()
  await page.getByLabel('Tell us what happened').fill('The tub was not cleaned')
  await page.getByRole('button', { name: 'Send the report' }).click()
  await expect(page.getByText(/We received your report/)).toBeVisible()
  await admin.getByRole('button', { name: 'Bookings' }).click()
  const report = admin.getByRole('listitem').filter({ hasText: 'The tub was not cleaned' }).first()
  await report.getByRole('button', { name: 'Read their messages' }).click()
  await expect(report.getByText('Is there parking?')).toBeVisible()
  await report.getByLabel(/Your answer/).fill('Ana will come back on Tuesday')
  await report.getByRole('button', { name: 'Settle' }).click()
  await page.goto(CUSTOMER)
  await page.getByRole('link', { name: 'My bookings' }).click()
  await page.getByRole('button', { name: /Finished/ }).click()
  await expect(page.getByText('Our answer: Ana will come back on Tuesday')).toBeVisible()

  // Nothing is booked until the customer asks for the next weekly visit, at the repeat price
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('button', { name: /Finished/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Looking for a cleaner/ })).toHaveCount(0)
  await page.getByRole('button', { name: /Finished/ }).click()
  await expect(page.getByText('$187.30 in total, at your repeat price.').last()).toBeVisible()
  await page.getByRole('button', { name: 'Book this visit' }).click()

  // Then it can be the last
  await expect(page.getByRole('heading', { name: 'Looking for a cleaner' })).toBeVisible()
  await page.getByRole('button', { name: 'Stop the repeat visits' }).click()
  await page.getByRole('button', { name: 'Yes, stop them' }).click()
  await expect(page.getByText('You stopped the repeat visits.').last()).toBeVisible()

  // In the profile they can have the next visits booked without being asked
  await page.getByRole('link', { name: 'Me', exact: true }).click()
  const automatic = page.getByRole('switch', { name: 'Book my next visits automatically' })
  await expect(automatic).not.toBeChecked()
  await automatic.click()
  await expect(automatic).toBeChecked()
  await page.reload()
  await expect(automatic).toBeChecked()
})
