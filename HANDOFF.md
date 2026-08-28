# Handoff

Working notes for picking this up in a fresh session. For what the app *is* and
how to run it, read [`README.md`](./README.md) first — this file only covers
current state and what's next.

**Repo:** https://github.com/hanumavamsi/restaurant-manager (public)
**Branch:** `master`, clean, pushed through `7c06b20`
**Last verified:** typecheck clean, 4/4 vitest passing

---

## Where things stand

```
  SPEC ──▶ MVP ──▶ v1 additions ──▶ [ YOU ARE HERE ] ──▶ real service
                                            │
                                            ├── app: done, verified
                                            └── notifications: blocked on
                                                a sender phone number
```

The app is feature-complete and runs. The only thing standing between it and
real guests is a WhatsApp sender number (see below).

### Built and verified

| Area | State |
|---|---|
| Floor plan, waitlist, seating, combos, layouts | Done (spec §15 checks pass) |
| Service history `/history` | Done — covers, median wait, no-show rate |
| Opening checklist `/checklist` | Done — checks live state, printable |
| Guest link recovery `/find` | Done — deliberately opaque, rate-limited |
| Notify drivers | 5 written; **none active** (running `mock`) |

### Notification drivers

All five live in [`src/lib/notify/index.ts`](./src/lib/notify/index.ts), all
verified against stub servers (success, provider-error, and unconfigured paths):

```
  mock      ── active now. Logs to console. Guests are NOT texted.
  meta      ── WhatsApp direct from Meta   ◀── chosen path
  gupshup   ── WhatsApp via reseller
  interakt  ── WhatsApp via reseller
  msg91     ── SMS
```

Switching is `NOTIFY_DRIVER` in `.env` plus a restart. No code change.

---

## The one blocker

WhatsApp identity **is** a phone number — there's no "send as an app."

```
  ┌──────────────┐                      ┌──────────────┐
  │  Your server │ ──── FROM: ??? ────▶ │ Guest's phone│
  └──────────────┘      TO:   98xxx     └──────────────┘
                             ▲    ▲
                             │    └── have it (collected at /join)
                             └── missing: a number the app can send FROM
```

Can't be a personal number: registering one for the API evicts WhatsApp from
that phone. Needs a spare SIM (~₹200 prepaid) or the restaurant's landline
(WhatsApp verifies landlines by voice call).

### Why this path was chosen

Rejected, in order, with reasons — don't re-litigate without new information:

- **Gupshup** — onboarding demanded heavy KYC; user rejected it.
- **MSG91 / SMS** — India requires DLT registration (TRAI): Entity ID, ₹5,000
  deposit, PAN + KYC upload, multi-day review. User rejected as disproportionate.
- **Automated voice calls** — same DLT regime, *and* worse as a primary channel
  (no record, demands immediate attention, guests decline unknown numbers).
- **Resellers (AiSensy/Wati/Twilio)** — monthly fees for a dashboard over the
  same Meta API.

**Meta Cloud API direct won** because: no DLT (that's SMS/voice only), no
monthly fee, no per-message markup, no lock-in, and Meta lends a free test
number so development needs no SIM at all.

---

## Next step: get a real message onto your phone

No SIM, no business verification, ~20 minutes. Meta provisions a free test
number that reaches up to 5 allow-listed phones.

```
  Meta dashboard
  ┌──────────────────────────────────────┐
  │ Test number: +1 555 xxxx  (free)     │
  │ Allow-list (max 5): your phone  ◀────┼── add yourself
  └──────────────────────────────────────┘
            │
            ├─▶ your phone      ✓ works today
            └─▶ real guests     ✗ needs verification + real number
```

1. [developers.facebook.com](https://developers.facebook.com) → create a
   **Business** app → add the **WhatsApp** product.
2. **WhatsApp → API Setup**: copy the **Phone number ID** of the test number
   (numeric id, *not* a phone number). Add your own phone to the recipient
   allow-list.
3. Grab the temporary access token on that page — expires in 24h, fine for now.
4. `.env`, then restart:

   ```bash
   NOTIFY_DRIVER="meta"
   META_ACCESS_TOKEN="..."
   META_PHONE_NUMBER_ID="..."
   # leave META_TEMPLATE_NAME unset — allow-listed numbers accept plain text
   ```

5. Verify: the "Demo notify" badge on `/floor` disappears, `/checklist` turns
   green. Join at `/join` **using your allow-listed number**, then hit Notify.

### Then, for real guests

- **System User token** (Business Settings) with `whatsapp_business_messaging` —
  the API Setup token expires in 24h and will silently break service.
- **Business verification** — PAN/incorporation docs. Meta accepts a sole
  proprietorship; lighter than DLT.
- **Approved Utility template**, two body placeholders in this order (driver
  sends guest name, then message):

  ```
  Hi {{1}}, {{2}}
  ```

  If Meta rejects a fully-variable body, use a fixed body with one placeholder —
  that needs a small driver change.
- A **real phone number** to replace the test one.
- `PUBLIC_BASE_URL` — recovery links otherwise point at localhost.
- `STAFF_PIN` off the `1234` default. `/checklist` flags it.

---

## Known open items

- **One template serves every message.** Template text is fixed at approval, so
  "table ready" and the `/find` recovery link currently read identically.
  Per-message template IDs are a small, deliberate change — not yet done.
- **Voice escalation** (message → call if no-show partway through the 7-min
  grace window) was discussed and deferred. Right shape, but needs one channel
  working end-to-end first, and voice would drag DLT back in.
- **`vitest` flake:** the integration suite intermittently fails on
  `prisma db push` with a hook timeout — DB lock contention with a running dev
  server. Re-run; it passes. Not a code fault.

## Gotchas worth keeping

- `.env` is read at boot — **always restart after changing it.**
- `.gitignore` un-ignores `.env.example` deliberately (no secrets; it's the
  setup reference). `.env` and `prisma/dev.db` stay ignored — verified against
  the remote tree, not just locally.
- MSG91 returns **HTTP 200 even on rejection**; its driver parses the body so a
  refused send isn't recorded as SENT.
- Meta returns errors as structured JSON; the driver surfaces
  `error_data.details`, which is what actually names the cause (unapproved
  template, number not allow-listed, expired token) in `/history`.
- `gh` is installed but **not on PATH** — use
  `C:\Program Files\GitHub CLI\gh.exe`.
