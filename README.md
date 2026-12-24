# EzeVo

A home services marketplace, starting with home cleaning in Toronto. EzeVo is a working name:
change it in `packages/core/src/brand.json`, in `supabase/functions/_shared/messages.ts`, and in the
sign-in email (`supabase/config.jsonc` and `supabase/templates/code.html`).

| Folder | What it is |
| --- | --- |
| `apps/customer` | Customer app for iOS, Android and web (Expo, React Native, NativeWind) |
| `apps/cleaner` | Cleaner app: sign-up, job offers, and running a job |
| `apps/admin` | Admin website: prices and fees, services and cities, bookings, cleaners, reviews |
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

The domain is ezevo.ca, managed in Cloudflare. Nothing is deployed yet. Going online needs:

1. A hosted Supabase project, with its site address and sign-in email sender set to the domain.
2. A Resend account with the domain verified. Deploy the `send-messages` function and give it
   `SEND_MESSAGES_KEY` (any long random text), `RESEND_API_KEY`, `EMAIL_FROM` and `EMAIL_REPLY_TO`.
3. Two Vault secrets in the database: `send_messages_url` (the function's address) and
   `send_messages_key` (the same random text). Until both exist, messages wait in `private.outbox`.
4. For phone notifications, an Expo project for each app: build with `CUSTOMER_EAS_PROJECT_ID` and
   `CLEANER_EAS_PROJECT_ID`. For the map on Android, a `GOOGLE_MAPS_ANDROID_KEY`.

## Check it

```sh
npm run typecheck && npm test
npm run db:test
SUPABASE_PUBLISHABLE_KEY=... npm run test:db -w @marketplace/core
npm run db:reset && npm run build && npm run e2e
```

## How prices work

- Prices, fees, percentages and time estimates are rows in `settings`, changed only through
  `save_settings()`. Every change is written to `change_history`.
- `quote_clean()` in the database decides the price. `packages/core/src/pricing.ts` shows the same
  price while the customer fills in the form, and a test compares the two.
- A booking stores its own price and cancellation rule, so later changes never affect it.
- A service can open in a city only when `categories.ready` is true. A migration sets that once
  the service is finished.

## How jobs work

- A booking is offered to up to five approved cleaners who work in that area at that hour, are
  free, and are insured on the day. The first to accept gets it. `private.check_requests()` runs
  every minute: it fills empty places, and after two hours tells the customer nobody was free.
- Cleaners read jobs only through `get_offers()` and `get_jobs()`. Those decide what is shown:
  no address before accepting, and door codes only on the day.
- Identity documents and record checks are in the private `cleaner-documents` folder. Only the
  cleaner, the owner, and admins with `can_review_cleaners` can open them.
- Every approval, refusal and pause is made by a person and needs a reason, except an approval.

## How messages, repeats, reviews and location work

- Triggers put every message in `private.outbox`. The database calls `send-messages` every 10
  seconds while something waits, and tries a failed one up to 6 times. The words are in
  `supabase/functions/_shared/messages.ts`. News that can wait for the app goes by phone
  notification, and by email only when there is no phone to notify.
- When a repeat visit ends, or nobody takes it, the next is booked at the repeat price agreed at
  the start. The same cleaner is asked alone for 24 hours, then everyone.
- Neither side sees the other's review until both have written one, or 14 days have passed. Owners
  can hide a review with a reason.
- Chat is open from acceptance until two days after the visit. A replacement cleaner never sees
  what was written to the one before.
- Location is shared only while the cleaner is on the way and turns it on. Only the latest point is
  kept, and it is deleted on arrival. It stops while the app is in the background.
- Admins see a warning when an applicant's name and birth date, phone, or document file match
  another account. A person still decides.

## Not built yet

- Payments. A cleaner's pay and any late-cancellation fee are recorded, never charged or paid.
- Google and Apple sign-in, which need developer accounts.
- Deleting old identity documents automatically.
