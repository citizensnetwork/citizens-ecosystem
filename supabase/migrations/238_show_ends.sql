-- ════════════════════════════════════════════════════════════════════
--  238_show_ends
--
--  Applied only on the founder's yes in chat (database change); the pull request and the journal say when. Without it a show can already be
--  on several days of the week, and no end is asked for. After applying, run docs/audit/probes/238_show_ends.probe.sql and the security
--  advisor (0 ERROR, 0 new kinds of finding).
--
--  Founder, 2026-12-30, after filling in a radio station's list: "allow shows to have start AND end times. Also please allow show days to be
--  checks ... be able to select multiple days of the week, not just one".
--
--  WHAT IT CHANGES
--    listing_line_kinds.ends   whether the weekly times of a line can say when they end. On for shows and service times
--    check_listing_lines()     a weekly time may carry "e", its end, on a line that has ends. One before its start runs past midnight
--                              (22:00 to 02:00). A show on five days is five rows of the list, so a line holds 280 of them and not 20
--
--  What is saved already stays exactly as it is: a time without an end is as right as it was, and no row is touched.
--
--  SECURITY: no new table, policy or grant. The column is public to read like the rest of its table and changed by a migration only. The
--  trigger stays SECURITY INVOKER with an empty search_path, and nobody may call it.
-- ════════════════════════════════════════════════════════════════════

begin;

alter table public.listing_line_kinds
  add column ends boolean not null default false,
  add constraint listing_line_kinds_ends check (not ends or how = 'times');
comment on column public.listing_line_kinds.ends is 'Mig 238: its weekly times can say when they end.';
update public.listing_line_kinds set ends = true where key in ('shows', 'services');

comment on table public.listing_lines is
  'Mig 236, 238: one answered line of one place or organisation. words for a link or a line, picks for a pick, times for weekly times, one for each day: [{ "n": name, "d": 0 (Monday) to 6, "t": "09:00", "e": "10:30" }]. e, the end, may be left out; before t it is the next morning.';

create or replace function public.check_listing_lines()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_how text;
  v_ends boolean;
  v_bad constant text := '[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069<>]';
  v_clock constant text := '^([01][0-9]|2[0-3]):[0-5][0-9]$';
  v_pick text;
  v_time jsonb;
begin
  select k.how, k.ends into v_how, v_ends from public.listing_line_kinds k
   where k.key = new.line and (case when new.place_id is not null then 'place' else 'contributor' end) = any (k.kinds);
  if v_how is null then raise exception 'unknown line' using errcode = 'check_violation'; end if;
  new.words := btrim(new.words);
  if (v_how in ('link', 'line')) <> (new.words <> '') or (v_how = 'pick') <> (cardinality(new.picks) > 0)
     or jsonb_typeof(new.times) <> 'array' or (v_how = 'times') <> (new.times <> '[]'::jsonb) then
    raise exception 'wrong shape' using errcode = 'check_violation';
  end if;
  if v_how = 'link' and (char_length(new.words) > 500 or new.words !~ '^https://[A-Za-z0-9.-]+\.[A-Za-z0-9-]+(:[0-9]+)?([/?#][^[:space:]<>"\\]*)?$') then
    raise exception 'not a web address' using errcode = 'check_violation';
  end if;
  if v_how = 'line' and (char_length(new.words) > 80 or new.words ~ v_bad) then
    raise exception 'not plain words' using errcode = 'check_violation';
  end if;
  if v_how = 'pick' then
    if cardinality(new.picks) > 12 or cardinality(new.picks) <> (select count(distinct lower(p)) from unnest(new.picks) p) then
      raise exception 'too many, or one of them twice' using errcode = 'check_violation';
    end if;
    foreach v_pick in array new.picks loop
      if v_pick is null or char_length(v_pick) not between 2 and 40 or v_pick <> btrim(v_pick) or v_pick ~ v_bad or v_pick !~ '[[:alnum:]]' then
        raise exception 'not plain words' using errcode = 'check_violation';
      end if;
    end loop;
  end if;
  if v_how = 'times' then
    if jsonb_array_length(new.times) > 280 then raise exception 'too many times' using errcode = 'check_violation'; end if;
    for v_time in select * from jsonb_array_elements(new.times) loop
      if jsonb_typeof(v_time) <> 'object' or (v_time - array['n', 'd', 't', 'e']) <> '{}'::jsonb
         or coalesce(jsonb_typeof(v_time -> 'n'), '') <> 'string' or char_length(v_time ->> 'n') not between 1 and 60 or (v_time ->> 'n') ~ v_bad
         or coalesce(jsonb_typeof(v_time -> 'd'), '') <> 'number' or (v_time ->> 'd') !~ '^[0-6]$'
         or coalesce(jsonb_typeof(v_time -> 't'), '') <> 'string' or (v_time ->> 't') !~ v_clock then
        raise exception 'not a time' using errcode = 'check_violation';
      end if;
      if v_time ? 'e' and (not v_ends or jsonb_typeof(v_time -> 'e') <> 'string' or (v_time ->> 'e') !~ v_clock or (v_time ->> 'e') = (v_time ->> 't')) then
        raise exception 'not an end' using errcode = 'check_violation';
      end if;
    end loop;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.check_listing_lines() from public, anon, authenticated;

commit;
