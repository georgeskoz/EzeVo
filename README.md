# EzeVo

A home services marketplace, starting with home cleaning in Toronto. EzeVo is a working name:
change it in `packages/core/src/brand.json` and in the two email subjects in
`supabase/config.jsonc` and `supabase/templates/code.html`.

| Folder | What it is |
| --- | --- |
| `apps/customer` | Customer app for iOS, Android and web (Expo, React Native, NativeWind) |
| `apps/admin` | Admin website: prices and fees, services and cities, bookings |
| `packages/core` | Shared types, prices, dates and server access |
| `supabase` | Database, access rules, sign-in email and database tests |
| `e2e` | Browser tests that drive both apps against the local database |
| `preview` | Builds a clickable preview that needs no server |

## Run it

You need Node 22 and Docker.

```sh
npm install
npm run db:start          # prints the local address and publishable key
cp apps/customer/.env.example apps/customer/.env
cp apps/admin/.env.example apps/admin/.env   # put the key in both files
npm run customer          # customer app in a browser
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

## Not built yet

- Payments, on purpose: they wait for a payments lawyer's answer. A late-cancellation fee is
  recorded on the booking and never charged.
- The cleaner app, offering jobs to cleaners, and the 2-hour "nobody accepted" step.
- Booking the later visits of a repeat clean. The first visit and the discount are stored.
- Booking emails and push notifications. Only sign-in codes are sent.
