-- seeds/002_realistic_demo_pretoria_remove.sql
-- Removes exactly what 002_realistic_demo_pretoria.sql added (the 5eed0003-… places and 5eed0004-… events).
-- Like the seed, it is not a migration and is run by hand, after the founder's yes. The six-month place delete guard
-- (089) and the follower/billing triggers are switched off for these statements only, as in the seed.
begin;
alter table public.places disable trigger user;
alter table public.events disable trigger user;
delete from public.content_labels where entity_id::text like '5eed0003-%' or entity_id::text like '5eed0004-%';
delete from public.events where id::text like '5eed0004-%';
delete from public.places where id::text like '5eed0003-%';
alter table public.places enable trigger user;
alter table public.events enable trigger user;
commit;
