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
