# Slice A — Citizen presence foundation

> **Status:** LOCKED by founder (2026-12-05) — recommended package + friend model = two concepts.
> **Date:** 2026-12-05
> **Pipeline:** C48 (citizen profile customisation)
> **Vision:** Personal profile customisation + engagement for every user, with privacy rails
>   ("Connecting the Kingdom" — mutual discovery, the small honoured, safe connection).

**Founder lock (chat):** recommended package; friend model = Follow (orgs, one-way) + Friend
(mutual people). Visibility = People attending + `@handle` (no map pins). Catalogs deferred
to Wear/Learn. Profile video later. Steps 1–6 shipping in PR #427. Migration 203
`people_attending_event` applied 2026-12-05 after founder yes in chat; probe 13/13 PASS;
security advisor 0 ERROR (+1 expected anon SECURITY DEFINER WARN).

---

## Why this slice first

Audit of messaging, friends, visibility, media uploads, catalogs, and profile carousels
(2026-12-05) found:

| Function | Reality |
|---|---|
| Message Contributors / orgs | Works |
| Message friends / citizens | Partial — no public citizen profile / people discovery |
| Check messages | Partial — inbox works; DM notifications / floating panel incomplete |
| Make friends | Partial — mutual-follow graph exists; Friends UI lists Contributors |
| Be seen / visible | Missing for citizens — `discoverable` orphaned from real People UI |
| Profile photo | Partial — `/api/avatar` works; Me hub cannot upload |
| Profile video / citizen status | Absent / sessionStorage stub |
| Books / music / clothing / courses | Not Connect entities (Wear / Learn) |
| Profile ↔ carousel parity | Contributor strongest; Event/Place galleries not wired in SPA |

Org messaging already works. Without a person who can be seen and safely messaged, the
communication heart of engagement cannot complete. Catalogs and profile video wait.

---

## Locked package (founder, 2026-12-05)

1. **Start:** Slice A — Citizen presence (not messaging polish, media parity, or Wear/Learn bridges)
2. **Friend model:** Follow (Contributors, one-way) + Friend (mutual citizen follows). No friend-request table in Slice A. Fix language that promises "friend requests".
3. **Visibility:** Opt-in People attending on events + public `/u/<handle>` (display `@handle`). No map people pins in Slice A.
4. **Catalogs:** Defer to Wear / Learn; no fourth Connect entity type.
5. **Profile video:** Later — photo + presence first.

---

## What ships in Slice A

### 1. Photo that works (no migration)
Wire Me hub editor to existing `MediaPicker` `scope:'avatar'` → `POST /api/avatar`
(already persists `profiles.avatar_url`). Pattern exists on orphaned SettingsPage in
`pages.jsx`.

### 2. Honest privacy copy (no migration)
- Retitle Settings that claim "Show me on the map" for `discoverable` to match People
  attending / public profile semantics.
- Align Editor "Who sees your profile" with real `discoverable`.
- Fix default mismatch: DB `discoverable DEFAULT false`; stop treating missing as true.
- Remove or retarget "friend requests" copy that has no backend.

### 3. Public citizen profile + @handle
- `profiles.handle` already exists (migration 107); granted in 176; in profileColumns allowlist.
- Route: `/u/<handle>` (no `@` in the path; display as `@handle`). Chosen to match
  `/e` `/p` `/c` short segments in `routes.jsx` + `next.config.ts` rewrite.
- API: `GET /api/citizens/[handle]` — discoverable or self; strangers get 404.
- Other-person citizen profile: name, avatar, bio, Message, Report.
- Handle claim in Me editor (`^[a-z0-9_]{3,30}$`); unique index rejects collisions.

### 4. Opt-in People attending
- Event surface lists discoverable attending RSVPers (first name + avatar + link to profile).
- Respect `events.attendees_visible` (`public` | `authenticated` | `count_only`).
- **Shipped:** migration `203_people_attending.sql` → `people_attending_event(uuid)`;
  UI `PeopleAttending` on event profile + map sheet; probe
  `docs/audit/probes/203_people_attending.probe.sql`.
- **Optional polish (2026-12-07):** migration `204_people_attending_offset.sql` adds
  `p_offset` (default 0) for paginated "See more"; organiser create/edit exposes
  `attendees_visible` (`public` | `authenticated` | `count_only`). Probe
  `docs/audit/probes/204_people_attending_offset.probe.sql`.

### 5. Friends list truth (no migration)
- Me → Friends: mutual citizen friends in one section; Followed Contributors in another —
  never conflated.
- Message CTA on citizen rows that resolve to a profile.

### 6. Safety held
- Block + Report on person surfaces.
- Existing conversation permission model unchanged (citizen↔citizen active;
  contributor→citizen pending when RSVP/follow linked).
- No map people pins; no stranger cold-DM beyond the existing model.

---

## Out of Slice A

- Profile video
- Citizen Moments / server-backed status (beyond today's Moments notes)
- ~~DM notification writes on send / floating message panel~~ → **Slice B** (in #427)
- ~~Event/Place gallery persist + carousel parity~~ → **Slice C** (in #427)
- Books / music / clothing / courses search or onboard in Connect
- Friend-request table
- Map pins for people

### Slices in this PR

- **Slice A** — citizen presence (shipped)
- **Slice A polish** — People attending offset + organiser `attendees_visible`
- **Slice C** — Event/Place gallery parity (`gallery_urls` on v1; create/edit sync to
  `event_photos` / `place_media`; map sheet Gallery tab; mig 205 team-editor media RLS)
- **Slice B** — messaging polish (DM `notifications` row on send; floating
  `MessagesPanelHost`; Message CTAs + sidebar open the panel; `/messages` deep link kept)

### Still queued / locked for the engagement-rest PR

1. ~~Profile video~~ → **locked 2026-12-07**: ~60s intro on Me + `/u` (mig 208 + `/api/profile-video`)
2. ~~Citizen Moments~~ → **locked 2026-12-07**: same Moments model for citizens (mig 207; Me + `/u`)
3. ~~Books / music / clothing / courses~~ → **locked 2026-12-07**: Explore Wear/Learn search bridges (no Connect entities)
4. Friend-request table — **skipped**: contradicts two-concepts lock (mutual follow only)
5. Map pins for people — **deferred** (People attending + `/u` only)
6. ~~Push/FCM delivery for DMs~~ → **shipped** in #427 (`notify-dm` + CapPush → `/api/push-token`)
7. ~~Contributor unified inbox filters~~ → **locked 2026-12-07**: Inbox tab = cards + optional ops DM; interacted-only outbound

Also shipped with #427 (decision-free substitute for 4): Me → Friends fills from
`list_my_friends` (mig 206) under follows own-rows RLS.

---

## Implementation order after lock

1. Steps 1, 2, 5 (no migration) → one PR or tight sequence
2. Step 3 (route + profile; migration only if needed)
3. Step 4 (migration yes from founder → RPC → sheet UI → probe)

Design constraint: one composition — Me → public profile → People attending → Message —
using existing Me hub, profile pages, and map sheet language (white / black / gold). No
new product island.

---

## Approval

- [x] Founder locked in chat (2026-12-05): recommended package + two-concepts friend model
- [ ] Merge product PR #427 (Slice A steps 1–6)
- [x] Step 3 `@handle` profile (`/u/<handle>` + claim + API) — in #427
- [x] Step 4 People attending — migration 203 applied 2026-12-05; UI in #427
- [x] Optional polish — pagination offset (204) + organiser `attendees_visible` editor in #427
