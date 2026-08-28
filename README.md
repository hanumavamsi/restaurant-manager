# Restaurant Waitlist & Seating

Single-restaurant walk-in waitlist + floor plan manager. Built from
[`restaurant-waitlist-mvp.md`](./restaurant-waitlist-mvp.md). No payments, no
multi-tenant auth — a shared staff PIN gates the manager screens.

**Stack:** Next.js 16 (App Router, TypeScript), Prisma 6 + SQLite, TanStack
Query (3s poll), Tailwind CSS, pointer events for drag/resize/rotate.

## Setup

```bash
npm install
cp .env.example .env      # defaults are fine for local dev
npx prisma migrate dev    # creates prisma/dev.db and applies the schema
npm run db:seed           # seeds a 9-table floor + 3 combos
npm run dev               # http://localhost:3000
```

Staff PIN defaults to `1234` — set `STAFF_PIN` in `.env` to change it.

## Routes

| Route | Who | What |
|---|---|---|
| `/floor` | Staff | Live floor plan, waitlist, seating, layout editing |
| `/history` | Staff | Per-day covers, median wait, no-show rate, failed notifications |
| `/checklist` | Staff | Pre-service readiness checks. Printable |
| `/qr` | Staff | Printable QR sign for the host stand |
| `/join` | Guest | Check in to the waitlist |
| `/w/[publicId]` | Guest | Live position + wait estimate |
| `/find` | Guest | Lost your link? Re-sends it to your phone |

## Scripts

| Command | What |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` / `npm start` | Production build + serve |
| `npm run db:seed` | Re-seed the floor (wipes existing data) |
| `npm run db:reset` | Drop, recreate, migrate, reseed |
| `npm test` | Vitest suite (allocator scoring + bucket logic) |

## Guest notifications

`NOTIFY_DRIVER` selects the driver in
[`src/lib/notify/index.ts`](./src/lib/notify/index.ts):

| Value | Behaviour |
|---|---|
| `mock` (default) | Logs to the server console. **Never texts anyone.** |
| `meta` | WhatsApp direct from Meta — no reseller fee |
| `msg91` | SMS via MSG91 (needs Indian DLT registration) |
| `gupshup` | WhatsApp via Gupshup |
| `interakt` | WhatsApp via Interakt (template-only) |

While the driver is `mock`, `/floor` shows a **"Demo notify — guests aren't
texted"** badge and `/checklist` flags it. A waitlist that silently fails to
notify is worse than no waitlist, so this state is never hidden.

Real sends get one retry, an 8s timeout (a hung provider must never block the
host stand), and **every attempt** is recorded — so `/history` can show a guest
was never actually reached, not just the final outcome.

### Going live with WhatsApp (Meta Cloud API)

Direct from Meta — no reseller, no monthly fee, no per-message markup, and no
Indian DLT registration (that's a TRAI rule for SMS/voice, not WhatsApp). You
configure the Meta app yourself instead of using a vendor dashboard.

1. **A dedicated phone number.** It cannot be active on the regular WhatsApp or
   WhatsApp Business app — registering it takes it over.
2. At [developers.facebook.com](https://developers.facebook.com) create an app
   (type **Business**) and add the **WhatsApp** product.
3. Under **WhatsApp → API Setup**, add and verify your number, then copy the
   **Phone number ID** (a numeric id, *not* the phone number itself).
4. Create a **System User** token under Business Settings with the
   `whatsapp_business_messaging` permission. The token shown on the API Setup
   page expires in 24 hours — fine for a first test, useless in production.
5. **Business verification** (PAN / incorporation docs) lifts you off the test
   allow-list so you can message real guests. Meta accepts a sole
   proprietorship; this is materially lighter than DLT.
6. Submit a **Utility** template with two body placeholders, in this order —
   the driver sends guest name, then message:

   ```
   Hi {{1}}, {{2}}
   ```

7. Fill in `.env` and restart:

```bash
NOTIFY_DRIVER="meta"
META_ACCESS_TOKEN="..."      # System User token
META_PHONE_NUMBER_ID="..."   # numeric id from API Setup
META_TEMPLATE_NAME="..."     # once approved
```

**Testing before verification:** add your own number as a test recipient in the
dashboard and leave `META_TEMPLATE_NAME` unset — the driver then sends plain
text, which works for allow-listed numbers. Real guests need the template.

If Meta rejects `Hi {{1}}, {{2}}` (a fully-variable body sometimes is), use a
fixed body with one placeholder; that needs a small driver change.

### Going live with SMS (MSG91)

SMS skips WhatsApp's Meta requirements entirely — no dedicated number, no
business verification, no message-template review by Meta. India does require
**DLT registration** (TRAI's sender-ID and template registry), but that's a form
and a day or two rather than document review.

1. Sign up at [msg91.com](https://msg91.com) and copy your **Auth Key**.
2. Register your **sender ID** (6 letters, e.g. `HANUMA`) and your message
   template on the DLT portal. MSG91's dashboard walks through this.
3. Create the flow/template in MSG91 and copy its **template ID**.
4. Fill in `.env` and restart:

```bash
NOTIFY_DRIVER="msg91"
MSG91_AUTH_KEY="..."
MSG91_TEMPLATE_ID="..."
```

The message text lives in your DLT-approved template on MSG91's side — the app
sends `name` and `message` as variables to fill it, so a template written like
`Hi ##name##, ##message##` works. **The template text is fixed at registration**,
so every notification the app sends reads the same way unless you register
additional templates.

MSG91 returns HTTP 200 even when it rejects a send, so the driver inspects the
response body — a rejection is recorded as FAILED, never as a delivered message.

### Gupshup / Interakt

Resellers over the same Meta API — same dedicated number, verification, and
template requirements, plus a monthly fee, in exchange for a friendlier
dashboard. Keys are in [`.env.example`](./.env.example); Gupshup wants a
template **ID**, Interakt the template **name**. Gupshup's sandbox sends without
a template but only reaches numbers that messaged it in the last 24 hours, so
it is a demo tool, not a soft launch.

### Verifying any driver is live

The "Demo notify" badge disappears, `/checklist` turns green for notifications,
and `Notification` rows record the provider's response verbatim — including the
exact rejection reason if a send is refused.

## Guest link recovery

Guests lose their status link constantly — closed tab, dead phone. `/find`
takes the phone number they joined with and re-sends the link.

The API deliberately **never reveals whether a number is on the list** and never
returns the `publicId`. Otherwise anyone could probe numbers to learn who is at
the restaurant, or walk away with a link that cancels a stranger's spot. The
link only travels to the phone that owns it, rate-limited tighter than joining.

## Saved layouts

`/floor`'s toolbar has a **Layout** switcher. Exactly one layout is ever active
(driving live status taps, seating, combos); switching is a deliberate admin
action and refuses if the current layout has seated parties.

Create blank or duplicated from the current layout; rename/delete via ✎/✕ (not
the active one, not one with seated parties). Edit mode snaps drag/resize to a
visual grid (`Layout.gridSize`, default 20px) and offers drag-and-drop table
presets plus an entry door that snaps to any wall. Editing always operates on
the **active** layout.

## Visual design

Warm-hospitality system rather than default Tailwind neutrals: cream/stone
surfaces, deep wine accent, Fraunces display serif with Inter, JetBrains Mono
for tabular numerals — tokens in [`globals.css`](./src/app/globals.css).

Floor status colors (FREE/HELD/OCCUPIED/LOCKED) were retuned to warmer hues
while keeping spec §7's intent — colour *is* the information design, the only
saturated thing on screen. Each border/fill pair clears WCAG 3:1 against both
its fill and the canvas. See [`statusColors.ts`](./src/lib/statusColors.ts).

## Deviations from the spec

1. **Prisma 6, not 7.** Spec's schema uses `url = env("DATABASE_URL")` inside
   `datasource`; Prisma 7 removed that in favour of driver adapters. Pinned 6
   rather than add adapter boilerplate to an MVP.

2. **Manager party routes are `/api/parties/:id/...`, not
   `/api/waitlist/:id/...`.** Next.js can't have two sibling dynamic segments
   with different param names (`[id]` and `[publicId]`), and the spec uses both.
   Public routes are exactly as spec'd; manager-only ones moved one level over.

3. **Allocator constants rebalanced.** Spec §5's literal formula ranks a plain
   6-top *above* a 5-seat combo for a party of 5 — contradicting §15's own
   acceptance check. Same intent, retuned constants
   (`waste*15`, `combo +8`, `setup*2`). See [`score.ts`](./src/lib/allocator/score.ts).

4. **Added `Party.noShowCount`** — the "first miss requeues, second drops" rule
   needs somewhere to count.

5. **Added `Party.heldTableId` / `heldComboId`** — so notify/no-show/seat act on
   the exact unit held for *that* party. Without it, a no-show freed any HELD
   table on the floor, which breaks with two parties notified at once.

6. **Added the `Layout` model** — the floor is no longer a single fixed canvas.
   Additive: original behaviour is just "one layout, always active."

Everything else — data model, status machine, combo activation/breakdown,
concurrency, wait estimation, rate limiting, grace timer, edit-mode geometry —
is implemented as spec'd.

## Acceptance checks (spec §15)

All verified against a running dev server:

- [x] Tap a free table 3× → HELD → OCCUPIED → FREE, persists across reload
- [x] Rotate to 45°, reload → still 45°
- [x] Drag off-canvas → clamps to bounds
- [x] Activate `T4 + T5` → both render locked, not offered separately
- [x] Activate `T3 + T4` while `T4 + T5` active → 409, readable message
- [x] Party of 5 → `T4 + T5` (cap 5) ranks above `T6` (cap 6)
- [x] Party of 2 → a 2-top ranks above any 4-top
- [x] Two tabs seat the same table → second gets 409 and refreshes
- [x] Notify → unit HELD, countdown starts, no-show requeues
- [x] QR → `/join` → status page shows correct position
- [x] Party of 2 behind a party of 8 ranks ahead (size buckets interleave)
- [x] Party waiting 1.5× its quote is pinned to the top, flagged amber

## Known gaps for production

- **SQLite** is fine for one restaurant on one machine; swap to `postgresql`
  before running multi-instance or serverless.
- **Rate limiting** is in-memory — resets on restart, not shared across
  instances. Move to Redis if you scale out.
- **`STAFF_PIN`** is one shared secret, not per-user auth (spec's explicit
  non-goal).
- **No TLS/session hardening** beyond `httpOnly` cookies — put it behind a
  reverse proxy before exposing it publicly.
- **Set `PUBLIC_BASE_URL`** in production; recovery links otherwise fall back to
  the request origin, which is wrong behind a proxy.
- **History day boundary** is the server's local midnight. A multi-timezone
  deploy would need the restaurant's timezone stored per location.
