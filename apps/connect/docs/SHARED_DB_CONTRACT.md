# Citizens Ecosystem — Shared-DB Contract (LOCKED)

> **Status: LOCKED & CURRENT.** Created 2026-06-17. This is the normative agreement every
> Citizens app, migration, and API route MUST obey. It is the keystone that **Citizens Vision**
> and **Citizens Wear** depend on.
>
> **Authority:** This contract *implements* the decisions in
> [`docs/strategy/ECOSYSTEM_DECISION_BRIEF.md`](./strategy/ECOSYSTEM_DECISION_BRIEF.md) (D1, §3)
> and [`docs/PHASE_4_5_ADDENDUM.md`](./PHASE_4_5_ADDENDUM.md) §A3. Where this doc and the
> *prose* of older docs disagree, the decision brief wins on **intent** and this doc wins on the
> **operational rule**. The API surface is documented in [`docs/api-v1.md`](./api-v1.md) — that
> file is the wire-level companion to Rule 2 below.
>
> **Verified against live** Supabase project `xyiajtrvhlxaeplsiajj` (`Citizens-Connect`,
> eu-central, migration head **134**) on 2026-06-17. See §9 for the verification snapshot.
>
> **Scope (added 2026-11-11, founder-approved, no rule changed):** engine tenants are outside this
> contract; they are not ecosystem apps (see [`docs/engine/ADR-001-engine-architecture.md`](../../../docs/engine/ADR-001-engine-architecture.md)).

---

## 0. The model in one sentence

**One Supabase project, one `auth.users`, per-app Postgres schemas, and sibling apps talk to
each other through the versioned `/api/v1/*` API — never each other's raw tables — except for
user-scoped/realtime needs, which share the DB directly under RLS.**

This is *not* multi-region or multi-project. "Global databases" (founder's term) means **one
shared data plane** consumed by every Citizens channel, with schema boundaries keeping a future
split cheap. (See memory `global-databases-means-ecosystem-shared`.)

---

## 1. Schema boundaries (the map)

| Schema | Owner | Contains | Who may write |
|---|---|---|---|
| `public` | **Connect (commons)** | The shared Kingdom data every app surfaces: `profiles` (people only), `contributors` (organisations, with ids of their own; who owns one is a `team_memberships` row, mig 229), `events` and `places` (`contributor_id` = whose it is, `created_by` = who made it; `/api/v1` keeps answering `created_by` with the owner), `categories`, social graph, plus Connect's own app tables. | Connect (via RLS + service_role). Other apps **read via `/api/v1`**, never write here. |
| `vision` | **Vision (back-office)** | **Two classes** (mig 133–134, 137–139): (a) **Connect-published aggregates** — `category_space_map`, `vision_period_snapshots`, views `reach_per_event`, `engagement_per_event`, `ratings_per_event`, `ratings_per_place`; (b) **Vision's own operational schema** — 24 tables (orgs, departments, activities, goals, projects, advisories, boundaries, partnerships, claims, …) + 5 MVs + ~28 fns. | (a) **`service_role` only** (Connect→Vision publishing; invisible to anon/auth). (b) **`authenticated` + RLS** (Vision org admins/members under per-org RLS) + `service_role` for backend jobs. **MVs are `service_role`-only** (they bypass RLS; users read via SECURITY DEFINER reader fns). Schema is **not** PostgREST-exposed until the Vision app repoint. |
| `wear` *(APPLIED — mig 143, 2026-07-01)* | **Wear** | Wear-owned social/commerce tables (display-safe users-mirror, profiles, brands, follows, posts, stories, DMs, moderation) — **22 tables, all RLS-enabled**. Applied as [`supabase/migrations/143_wear_schema.sql`](../supabase/migrations/143_wear_schema.sql) per Step 3 Direction A ([`strategy/STEP3_WEAR_INTEGRATION_SCOPE.md`](strategy/STEP3_WEAR_INTEGRATION_SCOPE.md)). The `wear.users` mirror is **display-safe only (no email/PII)** since it is public-SELECT. Optional Connect link = `brands.connect_contributor_id` (value-ref to `public.profiles.id`, **no cross-schema FK**, ownership-verified — mirrors `vision.organisations.connect_contributor_id`). Reads via `supabase-js` `db:{schema:'wear'}` under RLS, not Prisma. **PostgREST-exposed** (`wear` added to Exposed schemas, 2026-07-01). | `authenticated` + Wear RLS (per-user), `service_role` for backend; by analogy to `vision`. |

**Rules:**
- **R1.1** A new ecosystem app gets a **new Postgres schema**, not a new Supabase project, until
  its load justifies physical isolation (revisit before ~6 apps with real traffic — brief §3).
- **R1.2** An app **MUST NOT** read or write another app's schema directly. The commons
  (`public`) is read by siblings **only through `/api/v1`** (Rule 2). The one exception is
  user-scoped/realtime data under RLS (Rule 3).
- **R1.3** Schema-per-app is what makes a later *split* cheap: lifting `vision.*` or `wear.*` to
  its own project is a schema move, not a table-by-table untangle. Preserve this property.

---

## 2. The cross-app contract is `/api/v1/*`, not the tables

Sibling apps (Vision, Wear, Impact, Equip, Play, Citizens Central) consume Connect's commons
through the **versioned, rate-limited, API-key-capable** HTTP API — never PostgREST against
`public.*`.

- **R2.1** `/api/v1/*` is the **stable contract**. Connect's `public` schema may evolve freely as
  long as the v1 responses keep their guarantees. Schema changes are **not** a contract break;
  v1 response changes are.
- **R2.2** **Additive** changes (new fields, new endpoints) are non-breaking; consumers MUST
  tolerate unknown fields. **Removals/type changes** bump the prefix to `/api/v2`. (Mirrors the
  stability policy in `docs/api-v1.md`.)
- **R2.3** Every new ecosystem-facing read of commons data is added to `/api/v1` **and documented
  in `docs/api-v1.md` in the same change**. An undocumented endpoint is not part of the contract.
- **R2.4** Auth tiers: anonymous (IP rate-limited) or API key (`cck_live_…`, minted via
  `create_api_key`, scoped, revocable). The gate is `v1Gate` / `api_keys`.
- **R2.5** *(mig 178)* One deliberate, narrow exception to "never read a sibling's tables":
  `admin_remove_contributor_listing()` (SECDEF, admin only) reads **ownership only**
  (`wear.brands.owner_user_id`, `vision.organisations.created_by`, and the Vision `created_by` /
  `claimed_by` / partnership columns whose FKs into `auth.users` are NO ACTION) so Admin → Listings
  can refuse to delete or demote an account that Wear or Vision depend on. It is a deletion-safety
  check, not a data feature: the only thing it returns is a blocker name. Don't copy the pattern for
  anything that moves data.

Current v1 surface (see `docs/api-v1.md` for full shapes): `contributors`,
`contributors/{slug}`, `contributors/{slug}/stats`, `events`, `events/{id}`, `categories`,
`places`, `analytics/community`.

---

## 3. RLS is the only isolation wall

With **separate** databases, isolation was physical. In **one shared** project, a single RLS
mistake = cross-app/cross-tenant exposure. Therefore:

- **R3.1** Every table with PII or user writes **MUST** have RLS enabled with tight, tested
  policies. Public reads of the **commons** (events/places/contributors directory data) may be
  open; everything user-scoped is per-`auth.uid()`.
- **R3.2** Sensitive/aggregate tables that no end-user should read are **`service_role`-only** —
  RLS on, no anon/authenticated policy (the pattern already used for
  `vision.vision_period_snapshots`). The owning app's backend uses `service_role` (BYPASSRLS).
- **R3.3** `SECURITY DEFINER` functions follow the project standard: hardened
  `search_path = pg_catalog, public`, `EXECUTE` revoked from `public`, granted only to the roles
  that need it (see migrations 051, 076). Never grant a definer write-function to `anon`.
- **R3.4** A user-scoped or realtime feature **MAY** read the shared DB directly under RLS
  (same `auth.users`, RLS enforces per-user access regardless of which app calls) — this is the
  sanctioned exception to Rule 2 for that data class (addendum §A1/§A3).
- **R3.5** *(migs 174–177)* RLS filters **rows**, not **columns**. A table whose rows are
  world-readable (`public.profiles`: "Profiles are viewable by everyone") protects its private
  columns with **column-level grants**: anon + authenticated hold **no table-level SELECT**, only
  `GRANT SELECT (<allowlist>)`. A column-level `REVOKE` under a table-level `GRANT` is a
  **silent no-op** (mig 082 tried exactly that and billing stayed readable for months) — the only
  working shape is revoke-the-table-then-grant-the-allowlist. Consequences for every migration:
  a **new `profiles` column is PRIVATE by default** and must be added to the grant list (and to
  `apps/connect/src/__tests__/security/profileColumns.ts`) in the same migration if it is meant to
  be public; never `grant select on public.profiles` (table-wide) to anon/authenticated. A user's
  own private columns are read through `public.get_my_profile_private()` (SECDEF, `auth.uid()`
  row only); writes that must *read* a private column in the same statement go through a
  caller-row SECDEF function (`update_notification_prefs`, `mark_my_terms_accepted`).
  `apps/connect/src/__tests__/security/profiles-column-privacy.test.ts` replays the lineage and
  scans Connect's source to enforce this in CI.
- **R3.6** *(mig 175)* Server-owned `profiles` columns (billing, moderation, claim, reauth,
  score, email, kind, created/deleted timestamps) are guarded by
  `trg_guard_profile_server_columns`: a raw anon/authenticated non-admin UPDATE that changes one
  is rejected (42501). service_role, SECURITY DEFINER bodies and admins pass. Handle
  (`contributor_slug`) changes get a DB-enforced format check + 30-day cooldown and a server-stamped
  `handle_changed_at`. Adding a server-owned column means adding it to that function's list.

---

## 4. `app_id` / source attribution (rule locked now; column lands on first sibling write)

When more than one app **writes** analytics into the shared plane, every analytics row must carry
which app produced it, so metrics don't silently blend.

- **R4.1** **Rule (locked now):** any analytics/event-tracking table that may be written by more
  than one app **MUST** carry an `app_id` (or equivalent `source`) attribution column.
- **R4.2** **Column timing (deferred, per brief §3):** the column is **not** added today. Connect
  is currently the **only** writer (Vision reads; Wear has no prod data). Adding a column that is
  always `'connect'` is premature. **The first sibling app to write analytics adds `app_id`**
  (default/backfill `'connect'`, nullable-safe so existing writers are untouched) in the same
  change that introduces its writes.
- **R4.3** Tables in scope when that day comes: `analytics_daily`, `contributor_analytics`,
  `contributor_analytics_snapshots`, `event_impressions`, `event_views`, `search_term_stats`,
  and any new shared analytics table. New shared-analytics tables created **after** that point
  are born with `app_id` from migration 1.
- **R4.4** Vision MUST read its own `vision.*` aggregates/snapshots, **not** run analytical
  queries against Connect's live OLTP tables (brief §3). Consider a read replica before scale.

---

## 5. Cross-app bridges — Unified Profile + Content Labels

These are the two sanctioned mechanisms for an app to "see into" the ecosystem without coupling
to another app's tables. **Both already exist** (Batch 6, migrations 072–077).

### 5.1 Unified Profile columns (`public.profiles`)
Forward-looking, **nullable**, populated only when the user engages that app. No app is required
to fill another app's columns.

| Column | App | Note |
|---|---|---|
| `wear_style_preferences jsonb` | Wear | free-form style bag |
| `wear_wardrobe_visibility text` | Wear | `public`\|`private`\|`friends`, default `private` |
| `learn_enrolled_listings uuid[]` | Learn | enrolled listing ids (no FK; cross-schema) |
| `connect_home_province text` | Connect | user-declared home province |
| `notification_radius_km integer` | Connect | (pre-existing) the canonical radius |
| `timezone text` | Vision | org timezone for snapshot jobs (mig 133) |

**R5.1** New per-app profile fields follow this pattern: nullable, app-prefixed, documented here.
A migration MUST NOT make another app's profile column `NOT NULL` or required for Connect users.
Since mig 176 they are also **private by default** (R3.5): of the columns above only
`wear_wardrobe_visibility` is granted to anon/authenticated; the rest are read by their owner via
`get_my_profile_private()` or by the owning app's service_role backend.

### 5.2 Content labels (`public.content_labels`)
Cross-app tagging substrate. Connect itself does not read these; siblings consume them.

- `(entity_type ∈ event|place|profile, entity_id, label)`, unique per triple, RLS public-read /
  admin+trigger-write.
- Auto-label trigger `trg_apply_event_content_labels` maps event categories → labels
  (`markets-expos`→`market` for Wear; `education-equipping`/`education`/`equip`→`education` for
  Learn). Lifecycle cleanup via `trg_cleanup_content_labels_event`.
- **R5.2** New auto-label rules are added to the trigger (or a sibling Edge Function) and listed
  here + in `MASTER_DIRECTION.md` Part 7. Apparel/NLP labels remain **deferred** (no clean signal).

---

## 6. One identity

- **R6.1** One `auth.users` across the ecosystem (one Supabase project). A Citizen is the same
  identity in Connect, Vision (if ever surfaced to them), Wear, etc.
- **R6.2** Vision is **back-office only** (contributors + organisations, e.g. Wear's clothing
  brands) — **not** citizens (brief D2). Per-eco-app Vision UIs are deferred.
- **R6.3** *(added 2026-07-02, Step 4b)* **Capability tiers on that one identity are governed by
  [`ECOSYSTEM_PROFILE_LEVELS.md`](./ECOSYSTEM_PROFILE_LEVELS.md)** (Citizen → per-app creating
  tier → per-app Admin). Its P-rules are part of this contract; the two files change together
  (§10). Non-negotiables restated: levels are granted **per app** and **never inherited across
  apps** (P1.2); admin is per-app with **no ecosystem super-role** (P2.1); self-escalation must
  be blocked **at the DB layer** (P2.2).
- **R6.4** *(added 2026-07-02)* Per-app identity **mirrors** of `auth.users` (e.g. `wear.users`)
  MUST be display-safe when public-SELECT — no email/PII (P0.3; the mig-143 no-email precedent).

---

## 7. Migration discipline

- **R7.1** All schema changes ship as numbered SQL migrations in `supabase/migrations/` and are
  applied to the **single shared** project. Cross-app tables live in the owning app's schema.
- **R7.2** A migration that touches the **commons** (`public.*`) must consider every consuming
  app: it may not break a `/api/v1` guarantee (Rule 2) and must keep RLS intact (Rule 3).
- **R7.3** Run `get_advisors` (security) after any DDL. Target: **0 ERROR**. New `SECURITY DEFINER`
  functions are expected WARNs only when grants are correctly tightened (R3.3).
- **R7.4** *(founder, 2026-11-01)* Apply a migration to the live database only after the founder
  says yes in chat. Database, auth and security changes still need that yes. The founder does
  not name the file, and there is no pre-apply git tag. After applying, run that migration's
  probe and the security advisor (0 ERROR, no unexpected new finding). Section 9 records tags
  that were used before this rule. Those lines are history, not the current step.

---

## 8. Exit ramp (why the boundaries are worth the discipline)

One project = one outage domain + one quota ceiling. That is acceptable at 3 apps pre-scale.
The schema boundaries above are precisely what keep the **exit cheap**: when one app outgrows the
shared project, lifting its `<app>.*` schema (and the `/api/v1` it already consumes) to a
dedicated project is a contained move, not a re-architecture. **Do not** introduce cross-schema
FKs or direct cross-app table reads that would weld the schemas together (Rules R1.2, R4.4).

---

## 9. Verification snapshot (updated 2026-10-03, project `xyiajtrvhlxaeplsiajj`, head = **mig 178**)

> The pre-apply tags named in this section were the old step. R7.4 (2026-11-01) replaced it.
> Do not create one. This section is a record of what was applied.

> **2026-10-03: mig 178 (`admin_remove_contributor_listing`) APPLIED to prod** (version
> `20261002231716`; pre-apply tag `connect-pre-mig178-admin-remove-listing` → `82e4dff`;
> founder-approved in chat). ONE new SECURITY DEFINER function behind Admin → Listings → **Delete**:
> admin-only (`auth.uid() is null or not is_admin()` guard, `search_path=''`, anon/public revoked,
> authenticated granted), runs on the admin's own session. A never-signed-in placeholder is
> hard-deleted; a real account keeps the person and loses only the listing; the audit row commits in
> the same transaction. Refuses an admin, the caller, a non-listing, a Wear brand owner and Vision
> data (ownership reads only: **R2.5**). Verified: a rollback-only probe of the exact SQL against the
> live schema (18 scenarios, zero residue; it caught a `text[] || 'literal'` bug before apply), then
> the post-apply catalog check and a smoke call (no login → `not_admin`, admin + unknown id →
> `not_found`). **Advisors: 0 ERROR / 119 WARN / 3 INFO**: the previous baseline plus exactly the one
> expected WARN (authenticated SECURITY DEFINER EXECUTE 105 → 106). **Next migration # = 179.**

> **2026-09-27: mig 177 (`profiles_column_privacy_finalize`) APPLIED — the lockdown is complete.**
> Applied only after PR #67 (merge `6836180`) was deployed to production (`dpl_CY4ZnD47…`, READY on
> `www.citizenscentral.co.za`, bundle hash matching the PR build, 0 runtime errors, `/api/v1/
> contributors[/{slug}]` 200). Verified live: anon = authenticated = **exactly the 33 PUBLIC
> columns**, all **28 private** denied (the 5 former transitional flags included), service_role
> keeps all 61; the new-code paths (middleware / location / Settings via
> `get_my_profile_private()`, `mark_my_terms_accepted()`, `update_notification_prefs()`) OK; the
> old direct-read / `IS NULL`-WHERE shapes now 42501. **Advisors: 0 ERROR / 118 WARN / 3 INFO —
> identical to post-176.** `TRANSITIONAL_UNTIL_177` in the live probe is now empty.
> **Next migration # = 178.**

> **2026-09-27: migs 174 / 175 / 176 APPLIED to prod — `public.profiles` PII lockdown.** (177 was
> then applied after the deploy — entry above.) Pre-apply snapshot:
> `origin/main` @ `dca4411` (tag `connect-pre-mig174-profiles-privacy`; the applying session's git
> proxy refused the tag push, so it was re-created and pushed on 2026-09-27).
>
> **The finding.** "Profiles are viewable by everyone" (`FOR SELECT USING (true)`) + Supabase's
> default table-level SELECT meant the public anon key could `GET
> /rest/v1/profiles?select=email,notification_email,contributor_claim_email` and harvest every
> user's email, home coordinates, demographics, billing tier and preferences (15 live profiles,
> POPIA). Mig 082's column-level revoke of the billing columns had been a no-op all along (R3.5).
> Companion finding: authenticated users could self-UPDATE server-owned columns on their own row
> (billing_tier, contributor_hidden, force_reauth_at, score, claim columns, kind, slug with no
> cooldown) because `protect_role_column()` only guards role/status (R3.6).
>
> **What shipped (expand / contract):**
> 1. **174** (additive): `get_my_profile_private()` (SECDEF, `search_path=''`, `auth.uid()` row,
>    EXECUTE authenticated only), `update_notification_prefs` → SECDEF, new
>    `mark_my_terms_accepted()`.
> 2. **175**: `trg_guard_profile_server_columns` (SECURITY INVOKER — it needs the caller's
>    `current_user`; sorts after `protect_role_on_update`, before the side-effect/stamp triggers);
>    INSERT revoked from anon + authenticated (rows come from `handle_new_user()` only), UPDATE /
>    DELETE revoked from anon, dead "Users can insert own profile" policy dropped.
> 3. **176**: table-level SELECT revoked from anon + authenticated; `GRANT SELECT` on the
>    **33 PUBLIC** columns + **5 TRANSITIONAL** private flags (`force_reauth_at`,
>    `bio_setup_required`, `terms_accepted_at`, `location_sharing`, `notification_prefs`) that the
>    pre-174 production code reads on critical paths (middleware, setup, terms, location).
> 4. **177**: revokes the 5 transitional columns — applied after the app code deployed (entry
>    above); applying it earlier would have made middleware fail closed and sign every
>    cookie-session user out.
>
> **Verified live** (role-switched probes inside DO blocks that always raise, so nothing
> persisted; row counts re-checked after):
> - anon: `email`, `notification_email`, `contributor_claim_email`, `home_latitude`,
>   `billing_tier`, `gender`, `select *`, and `WHERE email ILIKE …` → **42501**; the `/api/v1`
>   contributor column set, `directory_contributors` and `search_contributors()` → OK.
> - authenticated: other users' `email` → 42501, own `email` direct → 42501 (via RPC only);
>   `get_my_profile_private()` → exactly 1 row (own); pre-174 code paths (loadSession,
>   middleware, settings meta, terms `IS NULL` update, location) → OK; PostgREST PATCH shape and
>   literal own-row updates of private columns → OK.
> - 175: citizen → billing / hidden / force_reauth / handle_changed_at / slug / INSERT all 42501,
>   own `bio` OK, other row 0 rows; contributor → bad slug 22023, valid slug OK with
>   `handle_changed_at = now()`, second change P0001 (cooldown), `contributor_kind` 42501;
>   admin + service_role OK; anon UPDATE 42501; SECDEF body OK; self-serve citizen→contributor
>   flip OK and the later triggers still stamp `force_reauth_at` / `bio_setup_required` / trial.
> - Column grants: anon = authenticated = 38 readable (33 + 5 transitional), 23 private revoked;
>   service_role keeps all 61.
>
> **Advisors: 0 ERROR / 118 WARN / 3 INFO.** The only new findings vs the 0/115/3 baseline are the
> three intentional `authenticated_security_definer_function_executable` WARNs for the caller-row
> RPCs (`get_my_profile_private`, `mark_my_terms_accepted`, `update_notification_prefs`).

> **2026-09-26: mig 173 (`contributor_form_intake`) APPLIED to prod** (version `20260926182924`)
> with the founder's go-ahead. Pre-apply tag: `connect-pre-mig173-form-intake`. Verified live after
> apply:
> - All four functions are SECDEF with `search_path=""`.
> - `intake_create_contributor_profile` is EXECUTE for service_role only.
> - `mark_own_listing_claimed` is EXECUTE for authenticated only, not anon.
> - Only `protect_role_on_update` remains on profiles.
> - The three kind CHECKs include `individual`.
>
> **Advisors: 0 ERROR / 115 WARN / 3 INFO.** The only new finding vs the 0/114/3 baseline is the
> intentional authenticated EXECUTE on `mark_own_listing_claimed`. **Next migration # = 174.** What it
> does:
>
> 1. Adds `'individual'` to the three kind CHECKs (profiles, contributor_applications,
>    contributor_type_change_requests).
> 2. Adds a `protect_role_column()` carve-out for `auth.role() = 'service_role'`, and drops the
>    duplicate `protect_role_trigger` (025) that re-ran the same check alongside 036's
>    `protect_role_on_update`.
> 3. Adds `intake_create_contributor_profile(...)`: SECDEF, `search_path=''`, EXECUTE for
>    **service_role only**, and a fresh-target guard (citizen / not_applied / no slug).
> 4. Extends `claim_admin_created_contributor()` to copy contact email, X, LinkedIn, WhatsApp and
>    cover photos.
> 5. Adds `mark_own_listing_claimed()`: SECDEF, own row only, EXECUTE for authenticated.

> **2026-08-26: mig 172 (`entity_social_links_parity`) APPLIED to prod.** Makes the set of
> social channels IDENTICAL across the three entity types and widens it to seven. Before
> it, `public.places` had **no social columns at all** even though Connect's create-Place
> form had collected handles since v1 — every one was silently discarded on insert/update
> (a real data-loss bug, not a gap). `places` gains `instagram_url` / `facebook_url` /
> `tiktok_url` / `youtube_url` / `x_url` / `linkedin_url` / `whatsapp_url`; `events` gains
> the last three (098 shipped the first four); `profiles` gains `x_handle` /
> `linkedin_url` / `whatsapp_number`. **13 additive nullable text columns + one
> `char_length <= 500` check each — no backfill, no rewrite, no RLS change** (grants on all
> three tables are table-wide, so the new columns inherit the same policies). Column naming
> follows each table's OWN existing convention rather than inventing a third: events/places
> are `<platform>_url` (098), profiles keeps handle-vs-link per platform (021/036); the
> client tolerates either shape for every platform, so the name describes the usual value,
> not a constraint. `contributor_applications` deliberately stays on its original four —
> the v1 apply wizard does not ask for socials (they are captured at onboarding, on the
> profile itself), so widening the audit table would store nothing. **Advisors: 0 ERROR /
> 114 WARN / 3 INFO — byte-identical to the head-171 baseline, 0 new findings.**

> **2026-08-26: mig 171 (`contributor_contact_email`) APPLIED to prod.** Adds
> `profiles.contributor_contact_email text` (nullable, `char_length <= 254`) — a genuinely
> PUBLIC contact address a Contributor chooses to display on their listing, distinct from
> the pre-existing private `notification_email` (platform-only, `/api/contributor/setup`)
> and from the auth account email. Additive column only — no RLS change (`profiles`'
> existing public-SELECT / self-UPDATE policies already cover it); no new table, no new
> function. Self-service via `/api/contributor/profile` (bounded-regex email validation,
> same length-checked-before-regex recipe as the mig-169/170 ReDoS fix), surfaced on
> `/api/v1/contributors` + `/api/v1/contributors/{slug}` (aliased `contact_email`) and the
> public `ContributorProfilePage`. **Advisors: 0 ERROR / 114 WARN / 3 INFO — byte-identical
> to the head-170 baseline, 0 new findings** (a plain nullable column + check constraint
> introduces no new advisory-flagged surface).
>
> **2026-08-25: mig 169+170 (admin-created, claimable Contributor listings) APPLIED to prod.**
> Lets an admin manually create a Contributor listing that goes live on the map/Kingdom
> Discovery immediately, tied to an email the real owner later claims. `profiles` gains
> `contributor_claim_email` / `contributor_claimed_at` / `contributor_created_by_admin`. Two new
> SECDEF RPCs: **`claim_admin_created_contributor()`** (mig 169 — caller-side, matches the
> signed-in user's own verified email against an unclaimed placeholder, copies the listing's
> fields onto the caller's own profile, hides the placeholder — never touches
> `protect_role_column`'s restricted transitions on the placeholder since only non-role/status
> columns change there) and **`admin_create_contributor_profile()`** (mig 170 — the create side,
> must be called through the admin's OWN session, not `service_role`, since
> `protect_role_column`'s only non-self-row bypass is `is_admin()`, itself keyed on `auth.uid()`,
> which `service_role` doesn't have). The placeholder is a real `auth.users` row created via the
> Admin Auth API from the API route (`service_role` — the only way to create one; `profiles.id`
> has a hard FK to `auth.users`) — claiming does not depend on Supabase's cross-provider
> account-linking behaviour, since the claim RPC copies data onto whichever profile the caller is
> actually signed in as. **Advisors: 0 ERROR / 114 WARN / 3 INFO — +2 expected (the two new
> `authenticated`-executable SECDEF RPCs, same accepted pattern as the ~19 sibling RPCs from
> migration 140), 0 unexpected findings.**
>
> **2026-08-25: mig 168 (`contributor_no_fixed_location`) APPLIED to prod.** Adds
> `profiles.contributor_no_fixed_location` + `contributor_applications.no_fixed_location`
> (both `boolean not null default false`) so a Contributor who operates online, mobile, or
> without a permanent office can skip the address/pin requirement in the apply wizard —
> `physical_address`/`physical_latitude`/`physical_longitude` stay null for them by design,
> which already, correctly, excludes them from map markers (`home.tsx` filters on
> `lat/lng != null`) with no map-layer change needed. `directory_contributors` view and
> `self_approve_contributor_application()` updated to carry the flag through (both re-specify
> their existing hardening — `security_invoker=on` / `search_path=''` — since `CREATE OR
> REPLACE` silently drops those unless restated, a repeat gotcha from migrations 165/166).
> **Advisors: 0 ERROR / 112 WARN / 3 INFO — byte-identical to the head-167 baseline, 0 new
> findings.**
>
> **2026-08-24: mig 167 (contributor self-service portal: place status/open_hours + news_posts)
> APPLIED directly to prod in a separate session** (the migration file was applied via
> `apply_migration` but never committed to `supabase/migrations/` at the time — backfilled into
> the repo this session so the lineage matches prod; no new SQL run, no schema change made by
> the backfill itself). **Advisor re-verified this session: 0 ERROR / 112 WARN / 3 INFO —
> byte-identical to the head-166 baseline, 0 new findings** (confirmed via `list_migrations` +
> direct column/table checks, not just the migration's own header comment). Adds `places.status`
> (mirrors `events.status` — cancel/restore, reversible, no RLS change needed since SELECT was
> already unconditional `true`), `places.open_hours` (fixes a pre-existing bug: Create Place
> always captured this field in the UI but `createPlace()` never persisted it), and
> `public.news_posts` (contributor-authored update/story feed on their own listing, public
> SELECT + owner-or-admin write RLS, mirrors the places/events/broadcast_messages commons
> pattern). **Next migration # = 168.**
>
> **2026-08-24: mig 164–166 (Connect v1 self-serve Contributor go-live) APPLIED** (pre-apply
> tag `connect-v1-pre-mig164`). **Advisor: 0 ERROR / 112 WARN / 3 INFO — the +2 WARNs vs the
> head-163 baseline are EXACTLY the intentional SECDEF EXECUTE grants to `authenticated` on
> the two new functions (`self_approve_contributor_application`, `set_contributor_hidden`),
> same accepted pattern as the ~19 sibling admin/self-gated RPCs from migration 140.** 164
> adds `profiles.contributor_category` (the map/pin category — distinct from
> `contributor_kind`) + `profiles.contributor_hidden` (admin-only moderation flag),
> `self_approve_contributor_application(_application_id)` (own-row-only — a citizen may
> approve ONLY their own pending application, mirrors the admin RPC's field-copy exactly),
> `set_contributor_hidden(_user_id, _hidden)` (admin-only), and the matching
> `protect_role_column()` trigger carve-out for the narrow citizen→contributor /
> pending→approved self-transition. `directory_contributors` gains `category`, filters
> `contributor_hidden`. 165+166 are same-session corrective fixes caught via the advisor
> before merge: `CREATE OR REPLACE VIEW` silently drops reloptions (the view briefly lost
> migration 065's `security_invoker=on`, surfacing as a real ERROR — fixed via `ALTER VIEW
> ... SET (security_invoker = on)`), and `CREATE OR REPLACE FUNCTION` on
> `protect_role_column`/`approve_contributor_application` dropped their existing
> `search_path=''` hardening (restored). Design: V1_SCOPE.md + RESUME §3AD/§3AE.
> **Next migration # = 167.**
>
> **2026-07-17: mig 163 (`wear` impersonation Phase 1 — admin read-only sign-in-as) APPLIED**
> (pre-apply tag `wear-pre-mig163` @8cd6314). **Advisor: 0 ERROR / 110 WARN / 3 INFO — the +8
> WARNs vs the head-162 baseline are EXACTLY the intentional SECDEF EXECUTE grants to
> `authenticated` on `impersonation_start`/`impersonation_end` + the six `impersonation_view_*`
> readers (verified by name; the R3.2/R3.3-sanctioned privileged-read pattern — every fn
> self-guards on `wear.is_admin()` + session ownership and writes its own audit row before
> returning data, so an unaudited privileged read is structurally impossible). The four internal
> helpers + three trigger fns hold no role grants → no WARN surface. 0 unexpected findings.**
> Rolled-back prod smokes **18/18 PASS** (non-admin/self/short-reason/double-start/second-admin
> denials; foreign-session probe; blank DM reason; 7 reads = 7 audit rows w/ DM reason;
> authenticated CAN run the granted path; direct INSERT denied; open-session start facts frozen;
> actions append-only; closed sessions immutable even for the owner; end → `admin_exit` + exactly
> one `account_accessed_by_admin` notification with NULL actor + sessionId payload; expired
> session refuses reads then closes as `expired` + notifies). Adds `wear.impersonation_sessions`
> (reason REQUIRED 5–500; 30-min box; **two partial unique indexes** = one ACTIVE session per
> admin AND per target — §7.6b ratified "both"; SELECT-only grants, RLS `is_admin()`, writes only
> inside the SECDEF fns) + `wear.impersonation_actions` (per-read log; `view_dm_thread` rows MUST
> carry a `dm_reason` — CHECK-enforced), **+1 `wear.notification_type` value**
> (`account_accessed_by_admin`, institutional NULL actor, fired by the close trigger — mig-159
> invariant) and the pg_cron `impersonation-expiry-sweep` (*/5 min — guarantees the after-session
> notification for abandoned sessions). Phase 1 is READ-ONLY by construction: no write-as-user
> mechanism exists anywhere (Phase 2 = its own ratified design). wear tables 38→**40**, policies
> 86→**88**, fns 34→**49**, enums 23→**25**. Design: roles MD §7 + RESUME §3AB.
> **Next migration # = 164.**
>
> **2026-07-16: mig 162 (`wear` Become-a-Brand applications) APPLIED** (pre-apply tag
> `wear-pre-mig162` @b0a84a9). **Advisor: 0 ERROR / 102 WARN / 3 INFO — the single new WARN
> is the INTENTIONAL `wear.brand_eligibility` SECDEF EXECUTE grant to `authenticated` (the
> mig-157 pattern, which added 9 such documented WARNs): the fn IS the eligibility read API
> and the INSERT `WITH CHECK` requires the caller to hold EXECUTE; it self-guards to
> self-or-moderator and reads nothing but counts. Every other finding is baseline-identical.**
> Rolled-back prod smokes 6/6 PASS (ineligible INSERT 42501; eligibility(other) 42501;
> eligibility(self) live counts; decided-row UPDATE 0 rows; column-grant brand_name rewrite
> 42501; decision UPDATE + trigger notification w/ institutional null actor + brandSlug).
> Adds
> `wear.brand_applications` (immutable once submitted — no owner UPDATE/DELETE; **one open
> application per user** via a partial unique index; re-apply after rejection = a NEW row;
> decided rows immutable for everyone — the admin UPDATE policy's USING requires
> `status='pending'`; **column-scoped UPDATE grant** = only the decision stamp is ever
> writable), the **SECDEF `wear.brand_eligibility(p_user)`** derivation (self-or-moderator
> guard; posted ≥20 / own-concepts-claimed ≥10 / zero ACTIONED user-reports — also called
> inside the INSERT `WITH CHECK`, so eligibility is RLS-hard), **+2 `wear.notification_type`
> values** (`brand_application_approved` / `_rejected`) and the decision-notify trigger
> (institutional: actor null; payload carries the minted brand's slug for the inbox deep
> link). **Approve = mint**: the admin route reuses the mig-160 `brands_admin_insert` path
> with `verified=true` (the mig-157 column guard admits admins). Grill decisions ratified
> 2026-07-16 (locked-once-submitted · immediate re-apply · 20/10/0 RLS-hard · admin direct
> mint stays the below-threshold valve). wear tables 37→**38**, policies 83→**86**,
> fns 32→**34**, enums 22→**23**. Design: roles MD §6.1 + RESUME §3X.
> **Next migration # = 163.**
>
> **2026-07-16: mig 161 (`wear` concept engagement — the community Concepts surface) APPLIED**
> (pre-apply tag `wear-pre-mig161` @de042fa). **Advisor: 0 ERROR / 101 WARN / 3 INFO — signature
> byte-identical to the head-160 baseline (sha 658f66c4), 0 new findings.** Adds 4 tables
> (`wear.concept_comments` — the wear.comments mirror incl. moderator takedown;
> `wear.concept_shares` — distinct-sharer pk (concept,user), INSERT-only social proof;
> `wear.concept_statuses` — the concept-stories bar, **no client write path at all** (rows enter
> only via the SECDEF promotion trigger: Creator badge >10 concepts, else first-100
> bootstrap-grace, self-terminating partial-index counter); `wear.concept_status_views` —
> story_views mirror), 2 enums, **+3 `wear.notification_type` values** (`concept_comment` /
> `concept_upvote` / `concept_share`) and 4 trigger fns (`promote_concept_status` + 3 notify
> triggers — all `revoke … from public`, run-as-owner, so 0 new SECDEF-EXECUTE WARNs). Every new
> FK is indexed. wear policies 75→**83**, tables 33→**37**, fns 28→**32**, enums 20→**22**.
> Rolled-back prod smokes 10/10 PASS (spoofed comment-author denied; duplicate share 23505;
> client status-INSERT denied; grace promotion fires; status-view privacy holds; comment/upvote/
> share each notify the creator). Design ratified in
> [`Citizens_Wear_Roles_and_Concepts_MD §6`](../../../docs/Citizens_Wear_Roles_and_Concepts_MD.md)
> §6.1/§6.2 + RESUME §3W. **Next migration # = 162.**
>
> **2026-07-15: mig 160 (`wear` content-permission model) APPLIED** (pre-apply tag
> `wear-pre-mig160`). **Advisor: 0 ERROR / 101 WARN / 3 INFO — 0 new findings vs head-159.**
> Tighten-only; no functions/tables/grants added. `wear.posts` insert now requires an owned
> **verified** brand + mandatory `brand_id` (base-Citizen self-posts retired — the Home feed is
> brand apparel by construction); `wear.brands` insert is **admin-only** (self-serve creation
> removed at the RLS layer, not just the UI). Owner UPDATE/DELETE preserved; mig-157 verified-column
> guard intact. Net **+2 policies** (the mig-143 `brands_owner_write` FOR-ALL policy split into
> `brands_owner_update` + `brands_owner_delete` + `brands_admin_insert`). Rolled-back prod smokes all
> PASS: verified-brand post OK; null-brand / unverified-brand / non-admin-brand-insert all `42501`;
> admin brand-mint OK; owner tagline update OK; owner self-verify `42501` (guard). Ratified in
> [`ECOSYSTEM_PROFILE_LEVELS §3.2`](./ECOSYSTEM_PROFILE_LEVELS.md) +
> [`Citizens_Wear_Roles_and_Concepts_MD §6`](../../../docs/Citizens_Wear_Roles_and_Concepts_MD.md).
> **Next migration # = 161.**
>
> **2026-07-15: migs 158 + 159 (`wear` media pipeline + notifications) APPLIED**
> (pre-apply tag `connect-pre-mig158`). **Advisor: 0 ERROR / 101 WARN / 3 INFO — byte-for-byte
> the head-157 baseline, 0 new findings.** Neither adds a SECDEF EXECUTE grant: mig-158 is a
> Storage bucket + 3 owner-folder `storage.objects` policies (no functions); mig-159's `wear.notify`
> + 6 lifecycle trigger functions are all `revoke all … from public` (trigger-only, run as owner —
> not granted to `authenticated`/`anon`), so they add 0 `*_security_definer_function_executable`
> WARNs. **`wear.notifications`** is RLS-enabled with 3 recipient-scoped policies (no INSERT policy —
> rows enter only via the SECDEF triggers). Prod smokes PASS: all 4 notification triggers fire with
> correct recipient/actor/payload (concept→propose→award→advance→royalty-proof) with zero residue;
> the `wear-media` storage wall enforces at runtime (own-folder write permitted, foreign-folder
> denied by RLS) with zero residue. **Next migration # = 160.**
>
> **2026-07-14: mig 157 (`wear` Concepts marketplace) APPLIED** (`20260714… /
> 157_wear_concepts_marketplace`; pre-apply tag `connect-pre-mig157`). **Advisor baseline at
> head 157: 0 ERROR / 101 WARN / 3 INFO.** WARN 92→101 = exactly the **9 intentional SECDEF
> EXECUTE grants mig 157 itself makes** (8× `authenticated` on the new marketplace RPCs + 1×
> `anon` on `get_concept_proposal_tags`, the deliberately public tag reader) — the same
> retained-by-design category as Connect's kept fns and Vision's +20. Zero unexpected findings.
> **Correction:** the linter DOES now surface `wear.*` SECDEF fns (the 92 baseline already
> contained 6 pre-existing ones from migs 143–145) — the older "not surfaced" note below is
> obsolete. Rolled-back prod smokes all PASS (verified-column guard 42501; unverified-brand
> proposal denied; full happy path concept→propose→award→advance→released-auto-post→conversion;
> non-creator award 42501; backwards/repeat stage rejected; direct status-log insert denied).
>
> **2026-07-13 lineage reconciliation:** `list_migrations` shows migrations **147–156 (Vision
> DDL)** were applied 2026-07-03/04 from the **standalone `citizens-connect` checkout** while the
> monorepo ran parallel Wear sessions; the ten files were reconciled into this monorepo lineage
> (EOL-only diffs) on 2026-07-13. (WARN 72→92 = +20 `authenticated_security_definer` from
> Vision's intentional SECDEF pattern; `auth_leaked_password_protection` = the known HIBP
> Pro-gate, RESUME §3P). The `vision.*` counts below predate migs 147–156 — re-count when
> convenient.

Confirmed live:
- **Schemas:** `public`, `vision`, **`wear`** present.
- **`wear.*` (migs 143–146 + 157 + 159 + 160):** **75 RLS policies** (live-counted post-160:
  `wear.posts`=3, `wear.brands`=4 after the mig-160 split; **0 tables without RLS**). Table/function/
  enum/trigger counts below are **post-157** (**32 base tables**, **21 functions**, **19 enums**,
  **18 triggers**) — migs 158–160 add the `wear-media` bucket, the `wear.notifications` table + its
  lifecycle triggers, and the brands-policy split; recount when convenient. **Mig-160
  content-permission model:** `wear.posts` insert requires an owned **verified** brand (brand_id
  mandatory); `wear.brands` insert is `wear.is_admin()`-only (self-serve retired), owner keeps
  UPDATE/DELETE. **Mig-157 Concepts marketplace tier:** 9 tables (`concepts`, `concept_media`,
  `concept_upvotes`, `concept_proposals` — party-scoped details, `concept_claims` — one ACTIVE
  claim per concept via partial unique index, `concept_status_log` — append-only by construction
  (no write policy AND no write grant), `royalty_obligations`, `catalogue_conversions`,
  `brand_verifications`), 7 enums (`concept_stage` in lifecycle order → forward-only = native
  enum `<`), 8 SECDEF RPCs (`award_concept_claim`, `advance_concept_status`,
  `propose/respond/cancel_catalogue_conversion`, `submit_royalty_proof`,
  `close_royalty_obligation` — EXECUTE `authenticated`+`service_role`;
  `get_concept_proposal_tags` — the ONLY anon-executable one, returns (brand_id, created_at)
  only), 4 SECDEF/guard trigger fns (verified-column guard, brand-verified sync,
  auto-Completed-Concepts post on `released`, concept re-open on claim revoke),
  `posts.concept_id` (relational attribution), explicit least-priv grants (146 lesson). Also
  closed 3 pre-existing holes: `brands.verified`/`profiles.verified` now admin-managed
  (column-guard trigger); `posts`/`stories` `brand_id` writes now ownership-checked.
  Pre-157 detail: `set_updated_at`; the two READ-path SECURITY DEFINER helpers
  `is_conversation_member` + `is_blocked_either`; the four **mig-144 write-path** helpers
  (`create_direct_conversation`, `create_group_conversation` — SECDEF RPCs, EXECUTE
  `authenticated`+`service_role` only, internal `auth.uid()` actor-guard; `bump_conversation_updated_at`,
  `unfollow_on_block` — SECDEF trigger fns, `postgres`-only, fired by `trg_bump_conversation_updated_at`
  on `messages` insert and `trg_unfollow_on_block` on `blocks` insert); and the two **mig-145 capability
  helpers** `is_moderator()`/`is_admin()` (SECDEF, EXECUTE `authenticated`+`service_role`) — all
  `search_path=''`. **12 enums** (mig 145 adds `platform_role`, `report_status`).
  **Mig-145 admin/moderation tier** (R6.3 assigned-authority): `wear.user_roles` (service_role-managed;
  self-SELECT only; **no write policy AND no write grant for `authenticated` — mig 146 grants are
  deliberately narrower than 143's blanket pattern**: `authenticated` SELECT-only, `anon` nothing),
  `reports` triage lifecycle (`status/handled_by/handled_at`), moderator SELECT/UPDATE on `reports`,
  moderator DELETE on `posts`/`comments`/`stories` — **DMs excluded** (privacy). Smoke-verified
  2026-07-02 (rolled-back transactions against prod): plain user sees 0 reports/0 roles + role
  self-insert denied; moderator sees the queue, triages, `is_admin()` stays false. `wear.users` mirror
  carries **no email column** (display-safe, public-SELECT). **Security advisors: 0 ERROR** and **0 new
  findings** vs the mig-142 baseline (72 WARN / 3 INFO unchanged; all pre-existing `public.*`;
  the "linter does not surface `wear.*` SECDEF fns" observation made then is now OBSOLETE — see
  the 2026-07-14 correction in the blockquote above).
  **PostgREST-exposed** (`wear` added to Exposed schemas, 2026-07-01). Mig 144 rationale: 143's RLS
  cannot express DM/group creation (inserting the *other* member's row), the `conversations.updated_at`
  bump, or block→symmetric-unfollow — the `SupabaseWearStore` port delegates those to these helpers,
  mirroring Connect's `find_or_create_conversation` SECDEF precedent.
- **Unified Profile cols:** `wear_style_preferences`, `wear_wardrobe_visibility`,
  `learn_enrolled_listings`, `connect_home_province`, `notification_radius_km`, `timezone` — all present.
- **content_labels:** table present; triggers `trg_apply_event_content_labels` +
  `trg_cleanup_content_labels_event` present; RLS on.
- **vision.\* (post-consolidation, mig 137–139):** **26 base tables** (all RLS-enabled, 0 without),
  **5 materialized views** (`service_role`-only), **6 views** (`reach_/engagement_/ratings_per_event`,
  `ratings_per_place` + the snapshot helpers), **96 RLS policies**, **28 functions**, **20 triggers**.
  No `cc_*_mirror`/sync tables (obsoleted). Founder bootstrapped as `vision` platform_admin; 2 `vision_*`
  cron refresh jobs registered. **Security advisors: 0 ERROR** (all SECURITY-DEFINER WARNs are pre-existing
  `public.*` Connect functions; the `vision` port added zero new findings).
- **`app_id` attribution:** **not yet present** on any analytics table — correct per R4.2
  (no sibling writes analytics yet).
- **`/api/v1` routes on disk:** contributors, contributors/[slug], contributors/[slug]/stats,
  events, events/[id], categories, places, analytics/community.

---

## 10. How to change this contract

This file is **LOCKED**: changes are deliberate, not incidental.
1. Propose the change against the decision brief's intent (D1–D5).
2. Update the relevant Rule **and** the affected doc (`api-v1.md` for wire changes,
   `MASTER_DIRECTION.md` Part 7 for profile/label changes) in the **same** commit.
3. Re-run the §9 verification and stamp the new date.
4. If a rule is relaxed (e.g. allowing a new direct cross-schema read), record **why** and the
   blast-radius/exit-ramp impact (§8).

*Author: Claude (Opus 4.8) per founder strategy session, 2026-06-17. Grounded in verified
on-disk + live-DB state, not assumptions.*
