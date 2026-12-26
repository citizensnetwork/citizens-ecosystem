// @vitest-environment node
/**
 * Static twin of migration 228 (no database in CI): the organisation's table is read-only through the API, its private columns stay
 * private, and the mirror copies every column. The behaviour is proved on a real database by
 * docs/audit/probes/228_contributors_table.probe.sql.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PRIVATE_PROFILE_COLUMNS, PUBLIC_PROFILE_COLUMNS } from "./profileColumns";

const flat = readFileSync(join(process.cwd(), "../../supabase/migrations/228_contributors_table.sql"), "utf8")
  .replace(/--[^\n]*/g, "")
  .replace(/\s+/g, " ")
  .toLowerCase();

const list = (text: string) => text.split(",").map((c) => c.trim()).filter(Boolean);
const between = (from: string, to: string) => {
  const start = flat.indexOf(from);
  expect(start, from).toBeGreaterThan(-1);
  return flat.slice(start + from.length, flat.indexOf(to, start + from.length));
};

const table = between("create table if not exists public.contributors (", "constraint contributors_status_check");
const columns = [...table.matchAll(/(?:^|, )\s*([a-z_]+) (?:uuid|text|boolean|jsonb|double precision|timestamptz)\b/g)].map((m) => m[1]);
const granted = list(between("grant select (", ") on public.contributors to anon, authenticated"));

describe("migration 228: organisations get their own table", () => {
  it("is one transaction", () => {
    expect(flat.match(/\bbegin;/g)).toHaveLength(1);
    expect(flat.match(/\bcommit;/g)).toHaveLength(1);
  });

  it("is read-only through the API, behind Row Level Security", () => {
    expect(flat).toContain("alter table public.contributors enable row level security");
    expect(flat).toContain("revoke all on table public.contributors from public, anon, authenticated");
    expect(flat).not.toMatch(/grant [^;]*\b(insert|update|delete|all)\b[^;]* on public\.contributors to [^;]*(anon|authenticated)/);
    expect([...flat.matchAll(/create policy \w+ on public\.contributors for (\w+)/g)].map((m) => m[1])).toEqual(["select", "select"]);
  });

  it("holds the person's private details nowhere, and grants no column that is private on profiles", () => {
    expect(columns.length).toBeGreaterThan(35);
    for (const c of ["email", "gender", "age_range", "relationship_status", "home_latitude", "home_longitude", "preferences"]) expect(columns, c).not.toContain(c);
    for (const c of granted) {
      expect(columns, c).toContain(c);
      expect(PUBLIC_PROFILE_COLUMNS as readonly string[], c).toContain(c);
    }
    const hidden = columns.filter((c) => !granted.includes(c));
    for (const c of hidden) expect(PRIVATE_PROFILE_COLUMNS as readonly string[], c).toContain(c);
  });

  it("mirrors every column, on the first copy and on every later one", () => {
    const insert = list(between("insert into public.contributors as c (", ") values ("));
    const values = list(between(") values (", ") on conflict (id) do update set"));
    const update = list(between("on conflict (id) do update set", "; return null"));
    expect([...insert].sort()).toEqual([...columns].sort());
    expect(values).toEqual(insert.map((c) => `new.${c}`));
    expect(update).toEqual(insert.filter((c) => c !== "id").map((c) => `${c} = excluded.${c}`));
  });

  it("works out a listing's organisation itself, whatever the caller sends", () => {
    for (const t of ["events", "places"]) expect(flat).toContain(`before insert or update of created_by, contributor_id on public.${t}`);
    expect(flat).toContain("select c.id into new.contributor_id from public.contributors c where c.id = new.created_by");
  });

  it("gives both trigger functions an empty search_path and no caller", () => {
    for (const f of ["mirror_contributor_from_profile", "stamp_listing_contributor"]) {
      expect(flat).toMatch(new RegExp(`function public\\.${f}\\(\\) returns trigger language plpgsql security definer set search_path = ''`));
      expect(flat).toContain(`revoke all on function public.${f}() from public, anon, authenticated`);
    }
  });
});
