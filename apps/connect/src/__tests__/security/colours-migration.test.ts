// @vitest-environment node
/**
 * Static twin of migration 241 (no database in CI): who may write the colours of a page, a place and an event, and what may be in them. The behaviour
 * itself is proved on a real database by docs/audit/probes/241_colours_that_go_together.probe.sql.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const flat = readFileSync(join(process.cwd(), "../../supabase/migrations/241_colours_that_go_together.sql"), "utf8").replace(/--[^\n]*/g, "").replace(/\s+/g, " ").toLowerCase();

describe("migration 241: colours that go together", () => {
  it("is one transaction that only adds columns: no table, policy or function of its own", () => {
    expect(flat.match(/\bbegin;/g)).toHaveLength(1);
    expect(flat.match(/\bcommit;/g)).toHaveLength(1);
    expect(flat).not.toMatch(/create (or replace )?(table|policy|function|trigger|view)|drop |security definer|disable row level security/);
  });
  it("lets an organisation's colours be read, and gives nobody a write on contributors", () => {
    expect(flat).toContain("grant select (page_accent, page_ground) on public.contributors to anon, authenticated;");
    expect(flat).not.toMatch(/grant [^;]*(insert|update|delete)[^;]*public\.contributors\b/);
  });
  it("gives a guest nothing to write, and people who are signed in only the new columns", () => {
    const grants = [...flat.matchAll(/grant ((?:insert|update|delete)[^;]*);/g)].map((m) => m[1]);
    expect(grants).toEqual([
      "insert (accent, ground), update (accent, ground) on table public.place_looks to authenticated",
      "insert (colour, accent, ground), update (colour, accent, ground) on table public.listing_details to authenticated",
    ]);
  });
  it("keeps nothing but colours, and an event's only on an event", () => {
    expect(flat.match(/add column \w+ text/g)).toHaveLength(7);
    expect(flat.match(/check \(\w+ ~ '\^#\[0-9a-f\]\{6\}\$'\)/g)).toHaveLength(7);
    expect(flat).toContain("check (event_id is not null or num_nonnulls(colour, accent, ground) = 0)");
  });
});
