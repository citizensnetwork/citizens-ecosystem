// @vitest-environment node
/**
 * Static twin of migration 235 (no database in CI): who may write how a page or a place looks, and what may be in it. The behaviour itself is
 * proved on a real database by docs/audit/probes/235_page_look.probe.sql.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const flat = readFileSync(join(process.cwd(), "../../supabase/migrations/235_page_look.sql"), "utf8").replace(/--[^\n]*/g, "").replace(/\s+/g, " ").toLowerCase();

describe("migration 235: how a page and a place look", () => {
  it("is one transaction", () => {
    expect(flat.match(/\bbegin;/g)).toHaveLength(1);
    expect(flat.match(/\bcommit;/g)).toHaveLength(1);
  });
  it("lets an organisation's colour be read, and gives nobody a write on contributors", () => {
    expect(flat).toContain("grant select (page_colour, page_plain) on public.contributors to anon, authenticated;");
    expect(flat).not.toMatch(/grant [^;]*(insert|update|delete)[^;]*public\.contributors\b/);
    expect(flat).toContain("check (page_colour ~ '^#[0-9a-f]{6}$')");
  });
  it("switches Row Level Security on for the places' looks and takes every default grant away first", () => {
    expect([...flat.matchAll(/create table (?:if not exists )?public\.(\w+)/g)].map((m) => m[1])).toEqual(["place_looks"]);
    expect(flat).toContain("alter table public.place_looks enable row level security;");
    expect(flat).toContain("revoke all on table public.place_looks from public, anon, authenticated;");
  });
  it("lets only the place's own people write its look, for the place before and after, and a guest nothing", () => {
    const policies = [...flat.matchAll(/create policy place_looks_(\w+) on public\.place_looks for \w+ to ([\w, ]+?) (using|with check) [^;]*;/g)];
    expect(policies.map((p) => p[1]).sort()).toEqual(["delete", "insert", "select", "update"]);
    for (const p of policies.filter((x) => x[1] !== "select")) {
      expect(p[2], p[1]).toBe("authenticated");
      expect(p[0].match(/public\.may_edit_listing\(null, place_id\)/g), p[1]).toHaveLength(p[1] === "update" ? 2 : 1);
    }
    expect(flat).not.toMatch(/grant [^;]*(insert|update|delete)[^;]* to [^;]*anon/);
  });
  it("keeps nothing but colours, https pictures and choices the database offers", () => {
    expect(flat).toContain("colour text check (colour ~ '^#[0-9a-f]{6}$')");
    expect(flat).toContain("logo_url text check (logo_url ~ '^https://");
    expect(flat).toContain("before insert or update on public.place_looks for each row execute function public.check_place_look()");
    expect(flat).toMatch(/create function public\.check_place_look\(\) returns trigger language plpgsql set search_path = ''/);
    expect(flat).toContain("revoke all on function public.check_place_look() from public, anon, authenticated;");
  });
});
