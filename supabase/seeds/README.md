# Manual seeds (not migrations, never auto-applied)

Files here are **not** part of the `supabase/migrations/` lineage and the Supabase CLI does not run them
(`config.toml` only auto-seeds `./seed.sql`). Each one is applied by hand, **after the founder says yes in chat**.

## 001_category_coverage_pretoria.sql

One placeholder listing for each of the 21 categories that hold nothing on the live project, so every Where to… tile
and every pull-up category carousel in Connect can populate (the map now hides an empty category). 13 events and 8
places near Pretoria, all named "(sample)", no personal data, only `example.org` links.

| | |
|---|---|
| Adds | 8 places (`5eed0001-…`), 13 events (`5eed0002-…`), nothing else |
| Touches | `public.places`, `public.events` rows only. No policy, function, grant, trigger, or key |
| Owner | first `admin` profile, or the profile in `select set_config('seed.owner_id', '<uuid>', false);` |
| Re-run | safe: places stay, events' dates move to 1-13 days ahead |
| Remove | `001_category_coverage_pretoria_remove.sql` (deletes those ids only) |

### How to apply (founder's yes first)

1. Dry run on a throwaway copy: Supabase dashboard > Branches > create a preview branch (or `supabase db reset` locally),
   then run the file there. It prints `8 sample places, 13 sample events` and stops with an error if the counts differ.
2. Live, in the dashboard SQL editor (runs as the database owner, so RLS is not involved) or
   `psql "$DATABASE_URL" -f supabase/seeds/001_category_coverage_pretoria.sql`:
   - optional: `select set_config('seed.owner_id', '<profile uuid>', false);` first (same session)
   - paste / run the file (it opens and commits its own transaction)
3. Check: `select count(*) from public.places where id::text like '5eed0001-%';` = 8 and
   `... events where id::text like '5eed0002-%'` = 13; open the map: each Where to… tile appears once its category has a listing.
4. Run the security advisor afterwards (0 ERROR / 0 new findings; nothing here should change it).

"We'll post these to the map when merging": apply after the pull-up PR is merged and deployed, so the tiles and
carousels appear together. To take the samples off later, run the remove file.

## 002_realistic_demo_pretoria.sql

Replaces every place and event owned by the no-login **Citizens Builder** Contributor (migration 215) with a smaller,
realistic demo set: 10 places (one per place category) and 22 events (one per event category plus five), all in
Pretoria. On 21 Dec 2026 that removes 48 places (40 invented organisations from migration 054 and the 8 seed 001
samples) and 14 events (the 13 seed 001 samples and "Community Run").

| | |
|---|---|
| Removes | every place and event owned by Citizens Builder that is not `5eed0003-…` / `5eed0004-…`, and their content labels |
| Adds | 10 places (`5eed0003-…`), 22 events (`5eed0004-…`), owned by Citizens Builder; rewrites its bio |
| Demo rules | invented names (no Pretoria match in a web search, 21 Dec 2026); no phone, e-mail, website or socials; suburb-only addresses; `verified = false` |
| In the app | Place and Event pages of anything Citizens Builder owns show a "Demo listing" / "Demo event" line and no Message button (`listing-pages.jsx`) |
| Triggers | user triggers on `places` and `events` are off for the file's own statements (no follower notifications, no billing tally, no six-month delete guard), as in migration 215 |
| Cover photos | one free Unsplash photo per listing, hot-linked from `images.unsplash.com` (Connect's CSP allows it); no people, brand names or logos; photographers named beside each id in the file (added 23 Dec 2026) |
| Re-run | safe: places stay, every event moves to its next weekday slot, 1 to 4 weeks ahead. Re-run every week or two |
| Remove | `002_realistic_demo_pretoria_remove.sql` (deletes the new ids only). The 62 old rows come back only from a Supabase backup |

Apply after the founder's yes, in the dashboard SQL editor: first wrapped in a transaction you roll back (it prints
`removed 48 old places and 14 old events` and `10 places and 22 events`), then for real. Deploy the Connect change
that carries the demo line first, so the new listings never show without it. Seed 001 is replaced by this file; do not
re-run 001 afterwards.
