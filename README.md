# EzeVo

A home services marketplace, starting with home cleaning in Toronto. EzeVo is a working name:
change it in `packages/core/src/brand.json` and in the two email subjects in
`supabase/config.jsonc` and `supabase/templates/code.html`.

| Folder | What it is |
| --- | --- |
| `apps/customer` | Customer app for iOS, Android and web (Expo, React Native, NativeWind) |
| `apps/cleaner` | Cleaner app: sign-up, job offers, and running a job |
| `apps/admin` | Admin website: prices and fees, services and cities, bookings, cleaners |
| `packages/core` | Shared types, prices, dates and server access |
| `packages/mobile` | What the two apps share: look, sign-in, photos, shared wording |
| `supabase` | Database, access rules, sign-in email and database tests |
| `e2e` | Browser tests that drive the three apps against the local database |
| `preview` | Builds a clickable preview that needs no server |

## Run it

You need Node 22 and Docker.

```sh
npm install
npm run db:start          # prints the local address and publishable key
cp apps/customer/.env.example apps/customer/.env
cp apps/cleaner/.env.example apps/cleaner/.env
cp apps/admin/.env.example apps/admin/.env   # put the key in all three files
npm run customer          # customer app in a browser
npm run cleaner           # cleaner app in a browser
npm run admin             # admin website
```

Sign-in codes sent locally appear at http://127.0.0.1:54324. To become the owner, sign in to the
admin site once, then run this in the database:

```sql
select private.make_owner('you@example.com');
```

## Going online

The domain is ezevo.ca, managed in Cloudflare. Nothing is deployed yet. When the hosted Supabase
project exists, set its site address and sign-in email sender to that domain.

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

## Not built yet

- Payments. A cleaner's pay and any late-cancellation fee are recorded, never charged or paid.
- Booking the later visits of a repeat clean. The first visit and the discount are stored.
- Booking emails, push notifications and live location. Open apps check for news every 15 seconds.
- Ratings and reviews, chat, and deleting old identity documents automatically.
