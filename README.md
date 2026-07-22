# LLPOS

LLPOS is a responsive, installable point-of-sale system for the AK Ghor annual festival stall. It replaces the original single-file prototype with a maintainable application that can be placed directly in Git.

This first full build covers the POS, customer displays, menu management, event days, inventory, orders, analytics, manual Zelle reconciliation, offline order queuing, and annual setup. Automatic bank-text/Zelle matching is intentionally reserved for a later phase.

## What is included

- Separate POS 1, POS 2, and POS 3 register configurations
- A separately addressable customer display for every register
- Friday, Saturday, and Sunday, plus the ability to add future selling days
- Menu search and categories
- Add, edit, archive, price, color, schedule, and stock-track products without editing code
- Cash and Zelle rules configured per register
- Collision-safe global order numbers and per-register counters
- Atomic checkout: an order, stock deduction, analytics, and its paired display update together
- Inventory opening setup, live adjustments, low/sold-out warnings, and an audit log
- Order search, filters, CSV export, and reversible stock-safe voids
- Visual sales, item, payment, POS, and closeout analytics
- Manual Zelle states: waiting, received, review, overdue, and missing
- Editable Zelle accounts and QR images
- PWA/full-screen support and an offline order outbox
- Responsive layouts for desktop, iPad, Android tablets, phones, and landscape customer displays

## Project layout

```text
app/
  api/state/route.ts          Shared state API
  components/                 POS, display, and state-sync UI
  display/page.tsx            Customer-facing display route
  globals.css                 Complete responsive design system
  layout.tsx                  App metadata and PWA settings
  page.tsx                    Main POS route
db/
  schema.ts                   D1 database schema
drizzle/                      Generated database migration
lib/
  default-state.ts            Initial event/menu configuration
  format.ts                   Money/date helpers
  state-reducer.ts            Validated business rules
  state-store.ts              Atomic D1 state persistence
  types.ts                    Shared data types
public/
  manifest.webmanifest        Installable-app manifest
  sw.js                       Offline shell and asset cache
tests/                        Business-rule and rendered-route tests
```

## Run locally

Requirements: Node.js 22.13 or newer and pnpm.

```bash
pnpm install
pnpm dev
```

Open `http://localhost:3000` for the POS.

Customer displays:

- `http://localhost:3000/display?station=POS1`
- `http://localhost:3000/display?station=POS2`
- `http://localhost:3000/display?station=POS3`

The local server creates its D1 table and starter state automatically. Local database files live under `.wrangler/` and are intentionally ignored by Git.

## Test before an event

```bash
pnpm lint
pnpm exec tsc --noEmit
pnpm test
```

`pnpm test` runs the checkout/inventory edge-case tests, builds the production app, and verifies both public routes.

## Annual setup checklist

1. Open **Manage → Event & days** and update the event name, year, selling days, display wording, and brand color.
2. Open **Manage → Products** to add new items, edit prices and colors, select selling days, or archive items no longer sold.
3. Open **Inventory → Opening setup** for each day and enter the opening quantity for every tracked product.
4. Open **Manage → Registers** and confirm which stations accept Cash or Zelle.
5. Open **Manage → Zelle & QR** to update the account list and QR images.
6. Open each customer-display link on its assigned device and add it to the home screen.
7. Complete one small test order on every register, confirm that only its paired display changes, then void the test order.
8. Check the offline banner and reconnect behavior once before the event.

## Display media

For the best offline behavior, place an image or muted looping video in `public/media/`, then enter a path such as `/media/stall-loop.mp4` under **Manage → Event & days**. Remote `https://` image or video URLs also work while online.

The idle display uses a polished animated brand scene when no media file is configured.

## iPad and tablet use

- In Safari on iPad, open the desired POS or display URL, tap **Share**, then **Add to Home Screen**. Launching that icon removes most browser chrome.
- On Android/Chrome, use **Install app** or **Add to Home screen**.
- Keep auto-lock disabled while the stall is open.
- Use the in-app full-screen button where the browser supports it. iPad home-screen mode is the most reliable full-screen option on iOS.

## Offline behavior

The interface and previously loaded assets remain available after a connection drop. A new checkout that cannot reach the database is stored in that device's outbox with a unique request ID. It retries when the connection returns, and the server refuses duplicate retries.

Important operational limit: a fully offline device cannot verify the last shared item against other offline registers. Keep the hotspot available whenever possible and treat the outbox warning as something to reconcile promptly.

## Deploy

The project is configured for Cloudflare Workers/Sites with a D1 binding named `DB` in `.openai/hosting.json`. The generated SQL migration is committed under `drizzle/`.

On a new environment:

1. Create or attach the D1 database as binding `DB`.
2. Apply the committed migration, or allow the hosting platform to apply it.
3. Build and deploy the Worker application.

No Firebase project or Firebase client credentials are required by this build.

## Data and resets

The live event state is stored in D1. The starter menu only seeds an empty database. Editing `lib/default-state.ts` later will not overwrite a live event.

The `RESET_DEMO` server action is included for automated/local testing but is not exposed as an everyday UI button, reducing the chance of an accidental event-day reset.

## Deferred Zelle automation

This build keeps the clean manual workflow and recent-payment panel but does not listen to iPhone bank messages. The later Zelle phase can connect an approved message-ingestion bridge and match confirmations primarily by amount and time window. The existing payment statuses, order IDs, timestamps, display rules, and account management are designed to support that addition without rebuilding the POS.
