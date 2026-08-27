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
| `gupshup` | Real WhatsApp via Gupshup |
| `interakt` | Real WhatsApp via Interakt (template-only) |

While the driver is `mock`, `/floor` shows a **"Demo notify — guests aren't
texted"** badge and `/checklist` flags it. A waitlist that silently fails to
notify is worse than no waitlist, so this state is never hidden.

Real sends get one retry, an 8s timeout (a hung provider must never block the
host stand), and **every attempt** is recorded — so `/history` can show a guest
was never actually reached, not just the final outcome.

### Going live on WhatsApp

Both providers sit on the same Meta plumbing, so all three of these are needed
either way:

1. **A dedicated phone number.** It cannot be one already active on the normal
   WhatsApp or WhatsApp Business app — registering it for the API takes it over.
2. **A verified Meta Business account.** Verification (GST/incorporation docs)
   takes a few days. You can message a handful of test numbers before it clears,
   but not real guests at volume.
3. **An approved message template** — the piece that lets you message someone
   who has never messaged you.

Then fill in `.env` (keys listed in [`.env.example`](./.env.example)):

```bash
NOTIFY_DRIVER="gupshup"
GUPSHUP_API_KEY="..."            # Dashboard → profile → API key
GUPSHUP_SOURCE_NUMBER="9198..."  # your WA number, E.164, no +
GUPSHUP_APP_NAME="..."           # app name exactly as created
GUPSHUP_TEMPLATE_ID="..."        # from the app's Templates tab, once approved
```

Interakt is the same shape but wants the template **name** rather than an ID
(`INTERAKT_API_KEY`, `INTERAKT_TEMPLATE_NAME`, `INTERAKT_TEMPLATE_LANG`).

**The template.** The code sends two variables — guest name, then message body
— so register a **Utility** template with two placeholders in that order:

```
Hi {{1}}, {{2}}
```

If Meta rejects it (a fully-variable body sometimes is), use a specific body
with one placeholder instead — that needs a small change to the driver.

**Testing without any of this:** Gupshup's sandbox works with no template at
all. Message their sandbox number from your phone to open the 24-hour window,
set the three non-template vars, and real messages arrive. That's exactly the
path the code takes when `GUPSHUP_TEMPLATE_ID` is unset.

**Verifying it's live:** the "Demo notify" badge disappears, `/checklist` turns
green for notifications, and `Notification` rows record the provider's response
verbatim — including Meta's exact rejection reason if a send is refused.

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
