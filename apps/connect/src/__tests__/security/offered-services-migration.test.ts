// @vitest-environment node
/**
 * Offer services (supabase/migrations/222_offered_services.sql): the static twin of the post-apply probe. RLS is the only
 * wall, so this pins who reads and writes what, and that a service can never move to another person.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(process.cwd(), "../..");
const raw = readFileSync(join(ROOT, "supabase/migrations/222_offered_services.sql"), "utf8").replace(/\r\n/g, "\n");
const code = raw.replace(/--[^\n]*/g, "");

describe("222_offered_services", () => {
  it("says it is not applied, runs in one transaction and has a post-apply probe", () => {
    expect(raw).toMatch(/NOT APPLIED/);
    expect(code.trim().startsWith("begin;")).toBe(true);
    expect(code.trim().endsWith("commit;")).toBe(true);
    expect(existsSync(join(ROOT, "docs/audit/probes/222_offered_services.probe.sql"))).toBe(true);
  });

  it("turns RLS on for both tables and starts from no rights", () => {
    expect(code).toMatch(/alter table public\.service_categories enable row level security;/);
    expect(code).toMatch(/alter table public\.offered_services enable row level security;/);
    expect(code).toMatch(/revoke all on table public\.service_categories from public, anon, authenticated;/);
    expect(code).toMatch(/revoke all on table public\.offered_services from public, anon, authenticated;/);
  });

  it("keeps the categories read-only to the app", () => {
    expect(code).toMatch(/grant select on table public\.service_categories to anon, authenticated;/);
    expect(code).not.toMatch(/grant (insert|update|delete)[^;]*public\.service_categories to (anon|authenticated)/);
  });

  it("lets a person insert only their own rows, and never change who a row belongs to", () => {
    expect(code).toMatch(/grant insert \(provider_id, category_id, headline, details, area_id, status\) on table public\.offered_services to authenticated;/);
    const update = /grant update \(([^)]*)\) on table public\.offered_services to authenticated;/.exec(code);
    expect(update).not.toBeNull();
    expect(update![1]).not.toMatch(/provider_id|created_at|updated_at|\bid\b/);
    expect(code).toMatch(/create policy offered_services_insert[\s\S]*?with check \(\s*provider_id = \(select auth\.uid\(\)\)/);
    expect(code).toMatch(/new\.provider_id := old\.provider_id;/);
  });

  it("shows everyone only live services of people who are not deleted", () => {
    const select = /create policy offered_services_select[\s\S]*?;\n/.exec(code)![0];
    expect(select).toMatch(/status = 'live'/);
    expect(select).toMatch(/p\.deleted_at is null/);
    expect(select).toMatch(/provider_id = \(select auth\.uid\(\)\)/);
  });

  it("lets only an admin approve, and keeps a review category waiting until then", () => {
    expect(code).toMatch(/if not v_admin then\s*new\.approved_at := case when tg_op = 'INSERT' then null else old\.approved_at end;/);
    expect(code).toMatch(/if v_review and new\.approved_at is null and new\.status <> 'paused' then\s*new\.status := 'review';/);
  });

  it("runs its trigger function as the caller, closed to anon and authenticated", () => {
    expect(code).toMatch(/create or replace function public\.offered_services_normalise\(\)[\s\S]*?set search_path = pg_catalog, public/);
    expect(code).not.toMatch(/offered_services_normalise\(\)[\s\S]{0,80}security definer/);
    expect(code).toMatch(/revoke all on function public\.offered_services_normalise\(\) from public, anon, authenticated;/);
  });
});
