# EzeVo

A home services marketplace, starting with home cleaning in Toronto. EzeVo is a working name:
change it in `packages/core/src/brand.json`, in `supabase/functions/_shared/messages.ts`, and in the
sign-in email (`supabase/config.jsonc` and `supabase/templates/code.html`).

| Folder | What it is |
| --- | --- |
| `apps/customer` | Customer app for iOS and Android, and the website's customer pages (Expo, React Native, NativeWind) |
| `apps/cleaner` | Cleaner app and website pages: sign-up, job offers, and running a job |
| `apps/admin` | Admin website: prices and fees, services and cities, bookings, cleaners, reviews, payments, promotions, accounting, team |
| `packages/core` | Shared types, prices, dates and server access |
| `packages/mobile` | What the two apps share: look, sign-in, photos, chat, reviews, shared wording |
| `supabase` | Database, access rules, message sender and database tests |
| `e2e` | Browser tests that drive the three apps against the local database |
| `preview` | Builds a clickable preview that needs no server |

## Run it

You need Node 22 and Docker.

```sh
npm install
cp supabase/functions/.env.example supabase/functions/.env
npm run db:start          # prints the local address and publishable key
cp apps/customer/.env.example apps/customer/.env
cp apps/cleaner/.env.example apps/cleaner/.env
cp apps/admin/.env.example apps/admin/.env   # put the key in all three files
npm run customer          # customer app in a browser
npm run cleaner           # cleaner app in a browser
npm run admin             # admin website
```

Emails sent locally, sign-in codes included, appear at http://127.0.0.1:54324. To become the owner, sign in to the
admin site once, then run this in the database:

```sql
select private.make_owner('you@example.com');
```

## Going online

The domain is ezevo.ca, managed in Cloudflare. Nothing is deployed yet. In order:

1. **Database.** Make a hosted Supabase project in Canada. In its Settings, Integrations, connect
   this repository with working directory `.`, production branch `main` and "Deploy to production"
   on. From then on every push to `main` installs new migrations and functions there.
   The link leaves out the keys and the sign-in settings, which the Deploy action sets. In GitHub,
   under Settings, Secrets and variables, Actions, add `SUPABASE_PROJECT_REF` (the 20 letters before
   `.supabase.co`) and `SUPABASE_ACCESS_TOKEN`: a token limited to this one project, that may read
   and write Project settings, Auth config, Database and Edge function secrets. Then open Actions,
   Deploy, Run workflow, with the box unticked. It refuses a project that holds another app.
   Without the link, also add `SUPABASE_DB_PASSWORD`, and let the token write Edge Functions and
   read API keys and API key secrets: Deploy then installs the database and functions too.
2. **Email.** A Resend account with the domain verified. Add `RESEND_API_KEY`, and if wanted
   `EMAIL_FROM` and `EMAIL_REPLY_TO`, and run Deploy again. Until then nobody can sign in, because
   Supabase's own test emails reach only its project team, with a link instead of a code.
3. **Owner.** Add `OWNER_EMAIL`, sign in to the admin website once (step 4), and run Deploy again.
4. **Website.** In Vercel, import this repository, keep the root directory at `./`, and add
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`: `vercel.json` has the rest.
   Customers are at `/`, cleaners at `/pro` and the admin pages at `/admin`. In the
   project's Domains add `admin.ezevo.ca`, which opens the admin pages, and the city sites
   `toronto.ezevo.ca`, `ottawa.ezevo.ca` and `montreal.ezevo.ca`; in Cloudflare add the record Vercel
   shows for each, as "DNS only". `ezevo.ca` itself follows at the launch. Search engines are kept
   out at any other address, and out of the admin pages everywhere. Then run Deploy again, so that
   Stripe, Google and Apple may send people back to these addresses.
5. **Apps.** For iPhone, on a computer with Git and Node 22 or newer, run
   `node scripts/iphone.mjs https://<project>.supabase.co sb_publishable_...` in this folder, with
   the project's publishable key. It signs in to Expo and Apple, and prepares the signing and each
   app's place at Apple. Commit the files it changes. Then add an Expo access token as the GitHub
   secret `EXPO_TOKEN` and run the GitHub action "iPhone": it builds on GitHub's own Macs, which
   uses none of Expo's monthly builds, and sends both apps to TestFlight. For Android, set
   `GOOGLE_MAPS_ANDROID_KEY` with `eas env:set` first, then run `eas build -p android` in each
   app's folder.
6. **Google and Apple sign-in**, if wanted: set each up under Authentication in Supabase, then build
   with `EXPO_PUBLIC_SIGN_IN_WITH=apple,google`. The buttons stay hidden until then. For people who
   hide their address with Apple, also register the domain with Apple's email relay.
7. **Promotions**: in the admin site, under Promotions, save a mailing address. Customers are asked
   whether they want offers only from then on. For text messages, get a Canadian number at Twilio,
   add `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM` (the number, or a messaging
   service's id) as GitHub secrets, and run Deploy again.
8. **App Store.** The store's reviewers cannot receive our sign-in codes. Make up a password of 12
   characters or more, add it as the GitHub secret `REVIEW_PASSWORD`, and run Deploy: it makes the two
   accounts in `packages/core/src/brand.json` (`reviewers`), with made-up visits that renew
   themselves. They are only ever matched with each other. The same password goes into App Store
   Connect. The addresses of the privacy policy, the terms and our email go into
   `packages/core/src/links.json`; the apps show each one once it is filled in.
9. **Payments**, below.

### Payments

Only Stripe's test mode works: the database accepts no other mode, and the code refuses a live key.
Lifting that is a deliberate change, for after a payments lawyer has approved the flow.

- Turn on Connect in EzeVo's own Stripe account, and complete its
  [platform profile](https://dashboard.stripe.com/settings/connect/platform-profile).
- Add the secret test key (`sk_test_`) as the GitHub secret `STRIPE_SECRET_KEY`, then run Deploy
  again. It also sets up the two webhooks to the `stripe-webhook` function, one for the platform and
  one for the cleaners' accounts, and saves the secrets they are signed with.
- In Stripe, set EzeVo's own payouts to manual. Refunds, disputes and Stripe's fees come out of
  EzeVo's balance, and so do the cleaners' weekly payouts: an empty balance makes them fail.
- Turn test payments on in the admin site, under Payments.

## The website

`node scripts/build-site.mjs` builds it into `site/`, from the same code as the apps, so a change to a
screen reaches both. What only the website has: its home page (`Home.web.tsx`), the menu
(`SiteHeader.web.tsx`), an address for every page (`PATHS` in each `App.tsx`), a two-column layout on
computers (`Screen` in `packages/mobile/src/ui.tsx`), and a map from OpenStreetMap (`CleanerMap.tsx`),
whose free tiles are for light use. Browsers get news by email, not by phone notification.

The city sites are this same website. `packages/core/src/sites.json` says which cities each one offers;
their prices and whether they are open come from the admin pages. For a new one, add a line there and
the domain in Vercel and Cloudflare.

Everything a person reads is in French and English: `strings.ts` in the apps, and `t('English',
'Français')` in the admin pages.

## Check it

```sh
npm run typecheck && npm test
npm run db:test
SUPABASE_PUBLISHABLE_KEY=... npm run test:db -w @marketplace/core
npm run db:reset && npm run build && npm run e2e
```

## How the team works

- A superadmin may do everything, and alone manages the team, the job roles, and whether payments
  are on. `private.make_owner()` makes the main account: a superadmin that nobody can change or
  remove from the site, so the business is never locked out.
- Everyone else has a job role (`job_roles.rights`), which says for each page whether they may see it
  or also change it. The position is only a title.
- `private.can(part, 'see' or 'change')` decides, in every access rule and function. The site hides
  what is closed with `can()` in `packages/core/src/types.ts`. For a new page, add it to
  `private.are_rights()`, `ADMIN_PARTS` and `apps/admin/src/parts.ts`.
- People can be added before they ever signed in. They wait in `admin_invites`, and join when they
  open the admin site with that address. No email is sent.
- A sign-in with a password never opens the admin site: anyone could register someone else's address
  that way. Nothing in EzeVo uses passwords.

## How prices work

- Prices, fees, percentages and time estimates are rows in `settings`, changed only through
  `save_settings()`. Every change is written to `change_history`.
- `quote_clean()` in the database decides the price. `packages/core/src/pricing.ts` shows the same
  price while the customer fills in the form, and a test compares the two.
- A booking stores its own price and cancellation rule, so later changes never affect it.
- Express (as soon as possible, or later today) adds a fee. Work between `after_hours_start` and
  `after_hours_end` costs `after_hours_rate` for the hours that fall there. A visit pays the higher
  of the two, never both, and EzeVo's share is the same percentage of all of it. The amounts are in
  admin, under Prices and fees.
- Express goes at once to every cleaner nearby who takes Express jobs, and evening visits to those who
  take evening jobs, whatever their usual hours. Both switches are in EzeVo Pro, under Me, and start
  off. Cancelling Express is free until someone accepts, then it costs the Express fee.
- A service can open in a city only when `categories.ready` is true. A migration sets that once
  the service is finished.

## How promotions work

- A promotion is a code with a discount in percent or dollars, a first and a last day, and optional
  limits: cities, a minimum price, a number of bookings, first bookings only. Each customer uses a
  code once, recognized by account and by phone number. A cancelled request gives the use back.
- The discount comes out of EzeVo's share. The cleaner is paid on the full price, and a discount can
  never be larger than the share (`private.platform_share()`). Repeat visits after the first go
  without it.
- `bookings.promo_cents` is the discount. `quote` is what the customer pays, with a `promotion` line.
- `?code=...` on any customer page fills in the code, for links on social media.
- Offers go only to people who ticked a box for them, by email and by text apart. Each choice is
  kept in `private.offer_choice_log` as proof, because Canada's anti-spam law asks for it. Every
  offer carries the mailing address and a link to stop, which works without signing in.
- Whoever may change Promotions can send one once by email and once by text, and first as a test to themselves.
  Texts leave between 9 AM and 8 PM, Toronto time. All words are in
  `supabase/functions/_shared/offers.ts`, which the admin preview uses too.

## How jobs work

- A booking is offered to up to five approved cleaners who work in that area at that hour, are
  free, and are insured on the day. The first to accept gets it. `private.check_requests()` runs
  every minute: it fills empty places, and after two hours tells the customer nobody was free.
- Cleaners read jobs only through `get_offers()` and `get_jobs()`. Those decide what is shown:
  no address before accepting, and door codes only on the day.
- Identity documents and record checks are in the private `cleaner-documents` folder. Only the
  cleaner, and people whose job role may change Cleaners, can open them.
- Every approval, refusal and pause is made by a person and needs a reason, except an approval.

## How messages, repeats, reviews and location work

- Triggers put every message in `private.outbox`. The database calls `send-messages` every 10
  seconds while something waits, and tries a failed one up to 6 times. The words are in
  `supabase/functions/_shared/messages.ts`. News that can wait for the app goes by phone
  notification, and by email only when there is no phone to notify.
- When a repeat visit ends, or nobody takes it, the customer is asked about the next one, at the
  repeat price agreed at the start: in the app at once, and by one message the day after. Nothing is
  booked until they say yes (`request_next_visit`). In their profile they can turn on automatic
  booking (`private.auto_repeats`, off by default); then the next visit is booked by itself. The
  same cleaner is asked alone for 24 hours, then everyone.
- Neither side sees the other's review until both have written one, or 14 days have passed.
  Whoever may change Reviews can hide one with a reason.
- Chat is open from acceptance until two days after the visit. A replacement cleaner never sees
  what was written to the one before.
- Either side can report the other from the conversation, and block them: the conversation closes and
  `send_offers()` never matches the two again. The report waits in the admin site, under Bookings.
- Location is shared only while the cleaner is on the way and turns it on. Only the latest point is
  kept, and it is deleted on arrival. It stops while the app is in the background.
- Admins see a warning when an applicant's name and birth date, phone, or document file match
  another account. A person still decides.

## Small things that keep people coming back

For customers:

- The home page shows the next visit, or offers the last one again at today's price. "Book again" copies everything but the day, the code to get in and any repeat plan.
- Someone who has finished a visit for this customer can be asked first. They alone get the offer for 12 hours, then everyone does. The price does not change.
- A visit can be moved while nobody has accepted it, or as long as cancelling is free. The time is given up at once and the same cleaner is asked first.
- During the clean, the customer sees the task list fill in.
- Up to three tasks can be marked as what matters most, until the clean starts. The cleaner sees them with a star, and the next visit to the same home keeps them.
- Once someone accepts, the booking lists a few things to do before the visit, chosen from the booking itself.
- A rating of 4 or 5 can come with ready-made compliments. They follow the same rule as reviews: shown once both sides have written, or after 14 days.

For cleaners:

- "I am running late" works from the day of the visit. The customer gets a notification in their language, once for each new time.
- The sign-up asks one thing per screen (`apps/cleaner/src/steps.ts` lists the steps) and saves each answer, so someone can stop and go on later. The record check and the insurance can wait, but the application is sent only once everything is in.
- After approval there are four tabs: Jobs, Calendar, Earnings and Me. An offer can be answered on the Jobs page.
- The Calendar tab shows a month: yellow for days with jobs (one dot each), an orange dot for an offer, grey for a day off. A tap on a day shows its plan, with directions, and a switch to take it off. It goes back as far as `get_jobs()` does, 60 days.
- Days off stop offers for those days. Jobs already accepted stay, and the page says so.
- The weekly goal is kept on the phone only; we never see it. Milestones come from `get_my_milestones()`.

A button that cannot be used yet says why under it, and a long form names the fields to go back to (`PleaseCheck`). Long lists show the first few, then "Show all" (`ShortList`).

Both have a Help page (`HelpPage` in `packages/mobile`), ready-made messages that fill the field but are not sent until Send is pressed, and a button that adds a visit to a calendar. The answers about fees and hours read the current settings.

## How payments work

- `private.plan_payments()` decides what should happen, and `run-payments` asks Stripe for it, every
  10 seconds while there is something to do. The booking's price is held on the saved card when free
  cancellation ends, and charged when the cleaner finishes. A late-cancellation fee is taken from
  the hold. Tips go to the cleaner in full.
- Each payment is made to EzeVo's own Stripe balance, asked for by the owner. Every Monday from 9 AM
  Toronto time, `private.make_payouts()` pays each cleaner their part of what was charged before that
  Monday (`private.payouts`, one for each cleaner and week), tips and their part of late fees
  included. Stripe gets one transfer for each visit, tied to its payment (`private.payout_items`).
  A failed one is tried 8 times, over a day or two, and then waits for someone in the admin site.
- `private.cleaner_dues` says what each payment still owes. A visit with an open report, a dispute or
  a refund under way waits, and the rest is paid. A refund after the payout comes off the next one.
  After a lost dispute, the cleaner's part of it stays unpaid.
- From the cleaner's Stripe balance to their bank, Stripe chooses the delay: up to 7 days.
- To go back to payments straight into the cleaners' own accounts, set `ROUTE` in
  `supabase/functions/_shared/stripe.ts` to 'direct'. A payment remembers its way in
  `stripe_account`, which is empty when the money came to EzeVo. For direct ones, an open report holds
  all of that cleaner's payouts at Stripe instead.
- Without a working card when the visit should start, the booking is cancelled at no cost.
- Cleaners' accounts are made with Stripe's version 2 of accounts, with Stripe carrying the losses
  (`createAccount`). Stripe refuses new platforms anything else.
- The "Stripe trial" action tries all of this against Stripe's test mode. For the transfers it
  needs one cleaner's account that a person has finished on Stripe's page.

## How accounting works

- `private.book_entries()` works income out from payments and refunds; nobody types it in. People
  enter only expenses, tax payments and the tax settings. `get_books()` gives a period to the
  Accounting page, and `packages/core/src/books.ts` adds it up.
- Sales tax follows the province of the home that is cleaned. Income tax depends on where the
  company is based, so its rate is typed in under "Tax settings".
- Only payments with `live` set count as income. Every payment is a test today: **the migration that
  allows real charges must set `payments.live` to true for them.**
- An expense is never changed or deleted. A correction voids it and adds another. Receipts are in
  the private `receipts` folder.
- Superadmins see it, and people whose job role opens Accounting.
- **Sales tax starts only on the day entered in "Tax settings"**, with a registration number, and
  the day of the visit decides. A trigger copies it to `province_taxes.since`; `private.taxes_on()`
  and `taxesOn()` in `pricing.ts` are the only places that work a tax out. A visit already booked
  keeps its price until it is moved or changed; the page counts those booked without a tax now due.
- The page follows [the $30,000 limit](https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/2-2/small-suppliers.html)
  in one quarter and in four. The limit counts the whole company and its associates, so their other
  sales are typed in. `private.check_sales_limit()` emails superadmins at 80% and past 100%. It
  never starts the tax by itself: only a registered business may charge it.
- Cleaners get a statement by email on the first of the month, and see each month under Earnings
  (`private.statement_lines()`): price, EzeVo's fee, pay, tips and refunds, by the day the customer
  paid, and apart from that the weekly payouts by the day they were sent. They pay their own taxes.
- The cleaner's part is never income, also while it waits in EzeVo's Stripe balance for the payout.
- For an accountant to confirm: who sells the cleaning, the cleaner or EzeVo. The app charges the
  customer from EzeVo's registration alone, on the full price. If the cleaner is the seller, the
  cleaner's own registration decides that tax, and EzeVo's applies to its fee.
- For an accountant to confirm: that EzeVo sends all of the sales tax on a clean, and that a
  late-cancellation fee includes tax. For another province or a US state, add its rows to
  `province_taxes`, and widen the province checks; its rules have not been studied.

## What is kept, and for how long

- Both apps can delete an account, unless a visit, payment or problem is still open. Bookings keep
  their dates and amounts, without the customer's name, address, phone, photos or messages.
- For a cleaner who worked, identity and income records stay in `private.closed_cleaners` for 7
  years; for one who was refused or paused, 2 years.
- A blocked customer's email is kept for 2 years after the account is deleted, or until the block is
  lifted.
- The proof that someone agreed to receive offers, or stopped them, is kept for 3 years after their
  last choice, also when the account is gone.
- Identity photos are deleted 30 days after approval, and everything about a refused applicant or
  an abandoned application after 90 days (`private.forget_old_documents()`). These periods are
  proposals for a privacy lawyer to confirm.
- The `clean-up` function deletes the files themselves, and the customer's record at Stripe.

## Not built yet

- From the master plan: reading names off documents by machine (a person checks them), sending a
  cleaner at once instead of at a booked time, arrival noticed by location, and search with promoted
  providers, which needs more than one open service.
- Real charges, on purpose.
- Nothing has run on a real phone, or on the hosted services above.
