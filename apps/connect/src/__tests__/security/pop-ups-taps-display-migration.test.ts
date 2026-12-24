// @vitest-environment node
/**
 * Static twin of migration 225 (no database in CI): who may write what. The behaviour itself is proved on a real database by
 * docs/audit/probes/225_pop_ups_taps_display.probe.sql.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const sql = readFileSync(join(process.cwd(), "../../supabase/migrations/225_pop_ups_taps_display.sql"), "utf8");
const flat = sql.replace(/--[^\n]*/g, "").replace(/\s+/g, " ").toLowerCase();
const TABLES = ["contributor_pop_ups", "pop_up_reports", "listing_taps", "display_groups", "display_options", "contributor_display"];

describe("migration 225: pop-ups, taps and what a Contributor shows", () => {
  it("is one transaction", () => {
    expect(flat.match(/\bbegin;/g)).toHaveLength(1);
    expect(flat.match(/\bcommit;/g)).toHaveLength(1);
  });
  it("switches Row Level Security on for every table it makes, and takes every default grant away first", () => {
    const made = [...flat.matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1]);
    expect(made.sort()).toEqual([...TABLES].sort());
    for (const t of TABLES) {
      expect(flat, t).toContain(`alter table public.${t} enable row level security`);
      expect(flat, t).toMatch(new RegExp(`revoke all on table [^;]*public\\.${t}\\b[^;]* from public, anon, authenticated`));
    }
  });
  it("lets people write only a Contributor's own choice, column by column; the rest goes through functions", () => {
    const grants = [...flat.matchAll(/grant ([^;]*?) on table ([^;]*?) to ([^;]*?);/g)].filter((m) => !m[3].includes("service_role"));
    const writes = grants.filter((m) => /insert|update|delete|all/.test(m[1]));
    expect(writes).toHaveLength(1);
    expect(writes[0][2].trim()).toBe("public.contributor_display");
    expect(writes[0][3].trim()).toBe("authenticated");
    expect(writes[0][1]).toContain("insert (contributor_id, surface, part, keys)");
    for (const p of flat.matchAll(/create policy (contributor_display_(?:insert|update|delete)) [^;]*;/g)) {
      expect(p[0], p[1]).toContain("contributor_id = (select auth.uid()) or public.is_active_team_member(contributor_id, array['editor'])");
    }
  });
  it("gives every function an empty search_path and an explicit revoke", () => {
    const fns = [...flat.matchAll(/create or replace function public\.(\w+)\(.*?as \$\$/g)];
    expect(fns.length).toBeGreaterThan(6);
    for (const f of fns) {
      expect(f[0], f[1]).toContain("set search_path = ''");
      expect(flat, f[1]).toMatch(new RegExp(`revoke all on function public\\.${f[1]}\\([^)]*\\) from public`));
    }
  });
  it("counts a tap through the server only, and stores nobody", () => {
    expect(flat).toContain("grant execute on function public.count_listing_tap(text, uuid, text, text) to service_role;");
    const table = /create table if not exists public\.listing_taps \((.*?)\);/.exec(flat)![1];
    expect(table).not.toMatch(/user_id|\bip\b|agent|session|reporter/);
  });
  it("starts places with every section, and events with only the gallery (founder, 2026-12-23)", () => {
    const rows = [...flat.matchAll(/\('(place|event)', 'section', '(\w+)', \d+, (true|false)\)/g)].map((m) => [m[1], m[2], m[3] === "true"]);
    expect(rows.filter((r) => r[0] === "place").every((r) => r[2])).toBe(true);
    expect(rows.filter((r) => r[0] === "event" && r[2]).map((r) => r[1])).toEqual(["gallery"]);
  });
});
