-- Probe 220_moment_about_listing — run after applying 220_moment_about_listing.sql.
-- Expect: all assertions PASS; advisor 0 ERROR / 0 unexpected new findings.

do $$
declare
  v_place_col boolean;
  v_event_col boolean;
  v_check boolean;
  v_fn boolean;
  v_trg boolean;
begin
  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'moments' and column_name = 'about_place_id'
  ) into v_place_col;
  if not v_place_col then raise exception 'FAIL: moments.about_place_id missing'; end if;
  raise notice 'PASS: moments.about_place_id';

  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'moments' and column_name = 'about_event_id'
  ) into v_event_col;
  if not v_event_col then raise exception 'FAIL: moments.about_event_id missing'; end if;
  raise notice 'PASS: moments.about_event_id';

  select exists (
    select 1 from pg_constraint
    where conname = 'moments_about_one' and conrelid = 'public.moments'::regclass
  ) into v_check;
  if not v_check then raise exception 'FAIL: moments_about_one check missing'; end if;
  raise notice 'PASS: moments_about_one';

  select exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'moments_about_owner_check'
  ) into v_fn;
  if not v_fn then raise exception 'FAIL: moments_about_owner_check missing'; end if;
  raise notice 'PASS: moments_about_owner_check';

  select exists (
    select 1 from pg_trigger
    where tgname = 'moments_about_owner_trg' and tgrelid = 'public.moments'::regclass
  ) into v_trg;
  if not v_trg then raise exception 'FAIL: moments_about_owner_trg missing'; end if;
  raise notice 'PASS: moments_about_owner_trg';

  raise notice 'PROBE 220 OK';
exception
  when others then
    raise notice 'PROBE 220 FAIL: %', sqlerrm;
    raise;
end;
$$;
