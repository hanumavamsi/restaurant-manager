# Restaurant Waitlist & Seating — MVP v1 Spec

Build target: one working day. Single restaurant, no auth beyond a shared PIN, no payments.

---

## 1. Scope

### In scope for v1
- Manager floor plan editor: place tables, **set orientation (rotation)**, resize, set capacity/zone/movable.
- **One-tap status toggle** on every table: `FREE → HELD → OCCUPIED → FREE`.
- Combo definitions (declared table groupings) with a single button to activate/break down.
- Guest QR check-in form → joins the waitlist.
- Guest live status page (position + estimated wait).
- Manager waitlist panel with ranked seating suggestions.
- Notify guest (adapter pattern — v1 logs + shows toast; real telephony is a drop-in later).

### Explicitly out of v1
- `DIRTY` / bussing status (add in v2 — cycle becomes 4-state).
- Multi-restaurant / tenanting.
- Reservations for a future date (this is walk-in waitlist only).
- Staff accounts and roles.
- Real WebSockets — v1 polls every 3s.

---

## 2. Stack

| Layer | Choice | Why |
|---|---|---|
| Framework | Next.js 15 (App Router, TypeScript) | One repo, API routes + UI |
| DB | SQLite via Prisma | Zero setup today; swap `provider` to `postgresql` later, schema unchanged |
| Styling | Tailwind CSS | Speed |
| Data fetching | TanStack Query, `refetchInterval: 3000` | Poor-man's realtime, good enough for 2 concurrent staff |
| Drag/rotate | Plain pointer events on absolutely-positioned divs | No library needed; see §7 |
| QR | `qrcode` npm package, rendered server-side | One-off print |

```bash
npx create-next-app@latest restaurant-waitlist --typescript --tailwind --app --src-dir
cd restaurant-waitlist
npm i @prisma/client @tanstack/react-query qrcode nanoid
npm i -D prisma @types/qrcode
npx prisma init --datasource-provider sqlite
```

---

## 3. Data model

`prisma/schema.prisma`

```prisma
datasource db {
  provider = "sqlite"
  url      = env("DATABASE_URL")
}

generator client {
  provider = "prisma-client-js"
}

// ─── Floor ────────────────────────────────────────────────

model Table {
  id        String  @id @default(cuid())
  code      String  @unique          // "T1", "P4" — what staff shout across the room
  minCap    Int     @default(1)
  maxCap    Int
  zone      String  @default("Main") // Main | Patio | Private
  movable   Boolean @default(false)  // can it be pushed to form a combo

  // Geometry — units are pixels on a fixed 1200x800 canvas
  x         Float
  y         Float
  width     Float   @default(90)
  height    Float   @default(90)
  rotation  Int     @default(0)      // degrees, 0-359, snapped to 15
  shape     String  @default("rect") // rect | round

  status    String  @default("FREE") // FREE | HELD | OCCUPIED | LOCKED

  assignments  Assignment[]
  comboMembers ComboMember[]

  @@index([status])
}

// A combo is a *declared* valid arrangement, curated by the manager once.
// Never compute capacity as sum(members) — the junction seat is usually lost,
// and not every physically adjacent pair can actually be joined.
model Combo {
  id           String  @id @default(cuid())
  name         String                  // "T4 + T5"
  effectiveCap Int                     // manager types the real number
  setupMinutes Int     @default(4)     // time to physically push tables together
  isActive     Boolean @default(false)

  members     ComboMember[]
  assignments Assignment[]
}

model ComboMember {
  id      String @id @default(cuid())
  comboId String
  tableId String
  combo   Combo  @relation(fields: [comboId], references: [id], onDelete: Cascade)
  table   Table  @relation(fields: [tableId], references: [id], onDelete: Cascade)

  @@unique([comboId, tableId])
}

// ─── Waitlist ─────────────────────────────────────────────

model Party {
  id          String   @id @default(cuid())
  publicId    String   @unique          // short nanoid used in the status URL
  name        String
  phone       String
  size        Int
  preference  String?                   // "Patio" | "Indoor" | null
  note        String?

  status      String   @default("WAITING") // WAITING | NOTIFIED | SEATED | NO_SHOW | CANCELLED
  joinedAt    DateTime @default(now())
  notifiedAt  DateTime?
  seatedAt    DateTime?
  releasedAt  DateTime?
  quotedMins  Int                          // estimate shown at join time

  assignments   Assignment[]
  notifications Notification[]

  @@index([status, joinedAt])
}

// The link between a party and whatever it was seated at.
// Exactly one of tableId / comboId is set.
model Assignment {
  id         String   @id @default(cuid())
  partyId    String
  tableId    String?
  comboId    String?
  seatedAt   DateTime @default(now())
  releasedAt DateTime?

  party Party  @relation(fields: [partyId], references: [id])
  table Table? @relation(fields: [tableId], references: [id])
  combo Combo? @relation(fields: [comboId], references: [id])
}

model Notification {
  id        String   @id @default(cuid())
  partyId   String
  channel   String   // MOCK | WHATSAPP | VOICE | SMS
  status    String   // SENT | FAILED
  detail    String?
  createdAt DateTime @default(now())
  party     Party    @relation(fields: [partyId], references: [id])
}
```

---

## 4. Core rules

### 4.1 The seating-unit abstraction
Everything downstream (allocator, waitlist, floor view) works with **units**, never raw tables.

```ts
type Unit =
  | { kind: 'table'; id: string; label: string; cap: number; setupMinutes: 0;  zone: string }
  | { kind: 'combo'; id: string; label: string; cap: number; setupMinutes: number; zone: string }
```

`getAvailableUnits()`:
- every `Table` with `status === 'FREE'` → a table unit with `cap = maxCap`
- every `Combo` where **all** members have `status === 'FREE'` → a combo unit with `cap = effectiveCap`

### 4.2 Status machine

| Status | Meaning | Set by |
|---|---|---|
| `FREE` | Available | Tap cycle, or release |
| `HELD` | Reserved for a notified party, or manager is holding it | Tap cycle, or notify action |
| `OCCUPIED` | Guests seated | Tap cycle, or seat action |
| `LOCKED` | Member of an active combo — not independently seatable | Combo activation only |

`LOCKED` is never reachable by tapping. The tap cycle is strictly the three states the manager asked for.

### 4.3 Combo activation
```
activateCombo(comboId):
  in a transaction:
    assert every member table status === 'FREE'   // else 409
    set every member table status = 'LOCKED'
    set combo.isActive = true

breakDownCombo(comboId):
  assert combo has no open Assignment
  set every member status = 'FREE'
  set combo.isActive = false
```
Seating a party on a combo activates it implicitly if it isn't already.

### 4.4 Concurrency
Two staff on two phones will tap the same table. Every seat/hold mutation runs inside `prisma.$transaction` and re-reads status inside the transaction, returning **409 with the current state** if it changed. The UI shows: *"T4 was just taken by someone else."* and refreshes.

---

## 5. Allocator — suggest, never auto-assign

The manager keeps the final call, or he stops trusting the app by day three. For the selected party, return a ranked list; he taps one.

```ts
function score(unit: Unit, party: Party): number | null {
  const waste = unit.cap - party.size;
  if (waste < 0) return null;              // too small
  if (waste > 2) return null;              // don't burn a 6-top on a couple

  let s = 0;
  s += waste * 10;                          // wasted seats hurt
  s += unit.kind === 'combo' ? 25 : 0;      // combos cost labour
  s += unit.setupMinutes * 3;               // and time
  if (unit.kind === 'table' && tableIsComboCapable(unit.id)) s += 15;
                                            // avoid fragmenting the only 6-top option
  if (party.preference && unit.zone === party.preference) s -= 20;
  return s;                                 // lower is better
}
```

Each suggestion renders with its reason so the choice is legible:
> **T9** · 6 seats · ready now
> **T4 + T5** · 6 seats · ~4 min setup

### 5.1 Queue fairness
Strict FIFO starves small parties while a party of 8 blocks the head of the queue. Bucket by size:

- Buckets: `1-2`, `3-4`, `5-6`, `7+`
- Within a bucket: FIFO by `joinedAt`
- **Starvation guard:** any party where `waitedMins > 1.5 × quotedMins` is pinned to the top of the whole list and flagged amber in the UI.

### 5.2 Wait estimate
```ts
quotedMins = median(last 20 completed dwell times for this size bucket) 
             × (partiesAheadInBucket + 1)
```
Seed the median with `{ '1-2': 45, '3-4': 60, '5-6': 75, '7+': 90 }` until you have 5 real samples per bucket. Dwell time = `releasedAt - seatedAt`.

---

## 6. API routes

All under `src/app/api/`. Manager routes check a `staff_pin` httpOnly cookie.

| Method | Path | Body / Params | Returns |
|---|---|---|---|
| `GET` | `/api/floor` | — | `{ tables[], combos[], assignments[] }` — the whole floor state, polled |
| `POST` | `/api/tables` | `{ code, maxCap, zone, x, y }` | new table |
| `PATCH` | `/api/tables/:id` | any of `{ x, y, width, height, rotation, code, minCap, maxCap, zone, movable, shape }` | updated table |
| `DELETE` | `/api/tables/:id` | — | 204 |
| `POST` | `/api/tables/:id/cycle-status` | — | `{ status }` — advances FREE→HELD→OCCUPIED→FREE |
| `POST` | `/api/combos` | `{ name, effectiveCap, setupMinutes, tableIds[] }` | new combo |
| `DELETE` | `/api/combos/:id` | — | 204 |
| `POST` | `/api/combos/:id/activate` | — | 200 or 409 |
| `POST` | `/api/combos/:id/breakdown` | — | 200 or 409 |
| `GET` | `/api/waitlist` | — | ordered parties + computed waits |
| `POST` | `/api/waitlist` | `{ name, phone, size, preference?, note? }` | `{ publicId, quotedMins }` — **public, rate-limited by IP** |
| `GET` | `/api/waitlist/:publicId` | — | `{ position, quotedMins, status }` — **public** |
| `GET` | `/api/waitlist/:id/suggestions` | — | ranked `Unit[]` with scores and reasons |
| `POST` | `/api/waitlist/:id/notify` | — | fires adapter, sets party `NOTIFIED`, holds the unit if one is pre-selected |
| `POST` | `/api/waitlist/:id/seat` | `{ unitKind, unitId }` | creates Assignment, sets statuses |
| `POST` | `/api/waitlist/:id/no-show` | — | requeues at position 3, or drops on second miss |
| `POST` | `/api/assignments/:id/release` | — | closes Assignment, frees the unit |

---

## 7. Screen 1 — Floor plan (`/floor`)

The primary screen. Runs on a tablet at the host stand, read at arm's length.

### Layout
```
┌───────────────────────────────────────────────┬──────────────────┐
│  ZONE TABS   [ Main ] [ Patio ]   [ Edit ⚙ ]  │  WAITLIST        │
│                                               │  ─────────────   │
│   ┌────┐        ╭────╮      ┌──────────┐      │  1 Sharma · 4    │
│   │ T1 │        │ T2 │      │ T4  +  T5│      │    waiting 12m   │
│   │ 2  │        │ 4  │      │    6     │      │    [Suggest]     │
│   └────┘        ╰────╯      └──────────┘      │  ─────────────   │
│      ╱ rotated 30°                            │  2 Iyer · 2      │
│   ┌────┐                                      │    waiting 4m    │
│   │ T3 │  ← tap cycles status                 │  ─────────────   │
│   └────┘                                      │  + Add walk-in   │
└───────────────────────────────────────────────┴──────────────────┘
```

### Table tile behaviour (view mode)
- **Single tap** → `POST /cycle-status`. Optimistic update, revert + toast on failure.
- **Long press / right click** → context menu: `Seat a party…`, `Release`, `Table settings`.
- A `LOCKED` table renders greyed with a dashed border and a link icon; tapping it does nothing but shows *"Part of T4 + T5. Break down the combo to use separately."*
- An active combo renders as a **single tile spanning its members' bounding box**, drawn above them.
- Occupied tables show party name + elapsed time (`Sharma · 34m`) — elapsed time turns amber past the median dwell.

### Colour = status (this is the whole information design of the screen)
| Status | Fill | Border |
|---|---|---|
| FREE | `#F1F5F0` | `#9CA89A` |
| HELD | `#FFF4D6` | `#E0A93A` — 2px, gentle pulse |
| OCCUPIED | `#E8EDF7` | `#5B7CC7` |
| LOCKED | `#EDEDED` | `#C4C4C4` dashed |

Keep everything else on the screen achromatic. Status colour must be the only saturated thing in view — a manager should read the floor in under two seconds from four feet away.

---

## 8. Edit mode — placement and **orientation**

Toggled by the `Edit ⚙` button. In edit mode, status tapping is disabled (prevents fat-fingering a table into OCCUPIED while dragging).

### Geometry model
Each table is an absolutely positioned div inside a `1200 × 800` canvas that scales to fit with CSS `transform: scale()`.

```tsx
<div
  style={{
    left: t.x, top: t.y, width: t.width, height: t.height,
    transform: `rotate(${t.rotation}deg)`,
    transformOrigin: 'center center',
    borderRadius: t.shape === 'round' ? '50%' : 8,
  }}
/>
```

Rotation is purely visual — the browser handles hit-testing on the rotated element, so no manual coordinate maths is needed for clicks.

### The three edit handles
Selecting a table shows:

1. **Body drag** — move. Snaps to a 10px grid; hold `Alt` to move freely.
2. **Corner handle (bottom-right)** — resize `width`/`height`. Min 60px.
3. **Rotation handle (a dot on a stem above the tile)** — drag around the centre.

```ts
function onRotateDrag(e: PointerEvent, table: Table) {
  const cx = table.x + table.width / 2;
  const cy = table.y + table.height / 2;
  const { x, y } = toCanvasCoords(e);         // account for canvas scale + offset
  const deg = (Math.atan2(y - cy, x - cx) * 180) / Math.PI + 90;
  const snapped = e.shiftKey
    ? Math.round(deg / 15) * 15               // Shift = 15° snap
    : Math.round(deg);
  setRotation(((snapped % 360) + 360) % 360);
}
```

### Keyboard (a manager laying out 30 tables will live on these)
| Key | Action |
|---|---|
| `R` | rotate +90° |
| `Shift + R` | rotate −90° |
| `[` / `]` | rotate ∓15° |
| Arrow keys | nudge 10px (`Shift` = 1px) |
| `D` | duplicate selected table (offset 20/20, auto-increments code) |
| `Delete` | delete (confirm if it has history) |
| `Esc` | deselect |

Rotation displays as a live numeric badge (`30°`) beside the handle, and the settings panel has a plain number input as a fallback — dragging to an exact 45° on a touchscreen is miserable.

### Persistence
Geometry changes are **debounced 400ms** then `PATCH`ed. Don't fire a request per pointermove. Show a small `Saved` tick in the toolbar; on failure, keep the local state and show `Retry`.

### Table settings panel (right side, when selected)
`code` · `minCap` · `maxCap` · `zone` (select) · `shape` (rect/round) · `movable` (toggle) · `rotation` (number) · `Delete table`

### Combo builder
In edit mode: multi-select tables with `Ctrl+click` → `Create combo` button appears → dialog asks for **effective capacity** (pre-filled with `sum(maxCap) − 1` as a hint, editable, because the real number is a physical fact only the manager knows) and **setup minutes**. Only tables with `movable: true` can be multi-selected, and the dialog warns if a combo spans zones.

Existing combos are listed below the table settings panel with `Activate` / `Break down` / `Delete`.

---

## 9. Screen 2 — Guest check-in (`/join`)

Reached by scanning the QR at the host stand. Phone-first, single column, large touch targets.

**Fields:** Name · Phone (10-digit, IN format) · Party size (stepper `−  4  +`, not a dropdown) · Seating preference (chips: Any / Indoor / Patio) · Note (optional, one line).

On submit → redirect to `/w/[publicId]`.

Copy: the button says `Join the waitlist`, and the confirmation says `You're on the list` — same verb through the flow.

**Rate limit:** 3 submissions per IP per 10 minutes, and reject a duplicate `phone` that already has a `WAITING` party.

## 10. Screen 3 — Guest status (`/w/[publicId]`)

Polls every 10s. Shows:
- Position in queue (`3rd in line`) — big.
- Estimated wait (`about 20 minutes`) — hedged wording, never a hard promise.
- `Leave the waitlist` button (sets `CANCELLED`).
- When `NOTIFIED`: the whole page flips to a full-bleed panel — `Your table is ready` + `Please come to the host stand within 7 minutes`, with a countdown.

## 11. Screen 4 — QR printable (`/qr`)

Renders the QR for `/join` at print size with the restaurant name and one line of instruction. `window.print()` button. Ten minutes of work, and it's what makes the whole thing usable on day one.

---

## 12. Notifications

Ship the interface today, the telephony later.

```ts
// src/lib/notify/index.ts
export interface Notifier {
  notify(party: Party, message: string): Promise<{ ok: boolean; detail?: string }>;
}

export const notifier: Notifier =
  process.env.NOTIFY_DRIVER === 'whatsapp' ? whatsappNotifier : mockNotifier;
```

`mockNotifier` writes a `Notification` row, logs to console, and returns ok. The manager UI shows a toast: *"Notified Sharma (mock)"*.

**When you wire it up for real, in this order:**
1. **WhatsApp** (Gupshup / Interakt / Meta Cloud API) — primary. Delivers a live link to the status page, and isn't blocked by DND.
2. **Voice** (Exotel / Plivo) — backup. Note that outbound voice to DND-registered numbers is blocked for a large share of Indian mobiles, which is why voice can't be the only channel despite being the original ask.
3. **SMS** — last resort, DLT template registration required.

**Grace timer (build this in v1, it's cheap and prevents leaked tables):** on notify, the chosen unit goes `HELD` and a 7-minute countdown starts on the manager's waitlist row. On expiry the row turns red with `Mark seated` / `No-show`. No-show → requeue at position 3 and notify again; second miss → `NO_SHOW` and the unit auto-releases to `FREE`.

---

## 13. Seed data

`prisma/seed.ts` — a small realistic floor so you're not clicking in tables to test:

```ts
const tables = [
  { code: 'T1', maxCap: 2, x: 60,  y: 60,  rotation: 0,  movable: true,  zone: 'Main' },
  { code: 'T2', maxCap: 2, x: 60,  y: 200, rotation: 0,  movable: true,  zone: 'Main' },
  { code: 'T3', maxCap: 4, x: 240, y: 60,  rotation: 0,  movable: true,  zone: 'Main' },
  { code: 'T4', maxCap: 4, x: 240, y: 220, rotation: 0,  movable: true,  zone: 'Main' },
  { code: 'T5', maxCap: 2, x: 400, y: 220, rotation: 0,  movable: true,  zone: 'Main' },
  { code: 'T6', maxCap: 6, x: 560, y: 60,  rotation: 30, movable: false, zone: 'Main' },
  { code: 'B1', maxCap: 4, x: 560, y: 260, rotation: 90, movable: false, zone: 'Main', shape: 'round' },
  { code: 'P1', maxCap: 4, x: 820, y: 80,  rotation: 45, movable: true,  zone: 'Patio' },
  { code: 'P2', maxCap: 2, x: 820, y: 260, rotation: 45, movable: true,  zone: 'Patio' },
];

const combos = [
  { name: 'T4 + T5', effectiveCap: 5, setupMinutes: 3, members: ['T4', 'T5'] },
  { name: 'T3 + T4', effectiveCap: 8, setupMinutes: 5, members: ['T3', 'T4'] },
  { name: 'P1 + P2', effectiveCap: 6, setupMinutes: 4, members: ['P1', 'P2'] },
];
```

Note `T4 + T5` gives 5, not 6 — the junction seat is lost. This is exactly the case that proves why capacity is declared, not summed. Keep it in the seed as a permanent reminder.

---

## 14. Build order

Ship in this sequence; each step leaves you with something demoable.

1. **Schema + seed + `/api/floor`** — verify with `curl`.
2. **Read-only floor render** — tiles positioned, rotated, coloured by status. No interaction.
3. **Status cycle** — the tap handler + endpoint. *This is the first thing that feels like a product.*
4. **Edit mode: drag + resize + rotate + PATCH persistence.**
5. **Table settings panel + add/delete table.**
6. **Guest `/join` form + `/w/[publicId]` status page + `/qr`.**
7. **Waitlist panel with FIFO + buckets.**
8. **Suggestions + seat + release.**
9. **Combos: builder, activate, break down, combo tile rendering.**
10. **Notify + grace timer.**

If the day runs short, stop after 8 and demo with combos declared in the seed only — the combo *builder* UI is the most droppable piece.

---

## 15. Acceptance checks

Run these by hand before calling v1 done.

- [ ] Tap a free table three times → HELD → OCCUPIED → FREE, and it persists across a page reload.
- [ ] Rotate a table to 45°, reload → still 45°.
- [ ] Drag a table off-canvas → it clamps to the canvas bounds.
- [ ] Activate `T4 + T5` → both tables render locked and are not offered as separate suggestions.
- [ ] Try to activate `T3 + T4` while `T4 + T5` is active → 409 with a readable message.
- [ ] Seat a party of 5 → `T4 + T5` (cap 5) ranks above `T6` (cap 6).
- [ ] Seat a party of 2 → a 2-top ranks above any 4-top.
- [ ] A party of 2 joining behind a party of 8 gets seated first when a 2-top frees up.
- [ ] A party waiting 1.5× its quote jumps to the top of the list and shows amber.
- [ ] Two browser tabs: seat the same table in both → the second gets a 409 and refreshes.
- [ ] Notify a party → unit goes HELD, countdown starts, no-show requeues at position 3.
- [ ] Scan the QR on an actual phone → form submits → status page shows the correct position.

---

## 16. Deferred (v2 backlog)

- `DIRTY`/bussing status and a busser view.
- Server-Sent Events to replace polling.
- Real telephony drivers.
- Table-turn analytics: dwell by size/daypart, walk-away rate, quote accuracy.
- Multi-restaurant tenanting + staff accounts.
- Guest history by phone number (repeat visits, preferred zone).
