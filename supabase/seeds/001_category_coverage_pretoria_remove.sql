-- seeds/001_category_coverage_pretoria_remove.sql
-- Removes exactly what 001_category_coverage_pretoria.sql added (the 5eed0001-… places and 5eed0002-… events).
-- Like the seed, it is not a migration and is run by hand, after the founder's yes.
begin;
delete from public.events where id::text like '5eed0002-%';
delete from public.places where id::text like '5eed0001-%';
commit;
