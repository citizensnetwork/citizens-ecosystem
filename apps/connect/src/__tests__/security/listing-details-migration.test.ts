// @vitest-environment node
/**
 * Static twin of migration 227 (no database in CI): who may write what, and that the two functions it restates changed only where
 * they say. The behaviour itself is proved on a real database by docs/audit/probes/227_listing_details.probe.sql.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (f: string) => readFileSync(join(process.cwd(), "../../supabase/migrations", f), "utf8").replace(/--[^\n]*/g, "").replace(/\s+/g, " ");
const flat = read("227_listing_details.sql").toLowerCase();
const body = (sql: string, name: string) => {
  const from = sql.toLowerCase().lastIndexOf(`create or replace function public.${name}(`);
  expect(from, name).toBeGreaterThan(-1);
  return sql.slice(from, sql.indexOf("$$;", from));
};

describe("migration 227: cost, good to know, a guest limit that holds, own row titles", () => {
  it("is one transaction", () => {
    expect(flat.match(/\bbegin;/g)).toHaveLength(1);
    expect(flat.match(/\bcommit;/g)).toHaveLength(1);
  });
  it("switches Row Level Security on for both tables and takes every default grant away first", () => {
    const made = [...flat.matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1]).sort();
    expect(made).toEqual(["listing_detail_options", "listing_details"]);
    for (const t of made) {
      expect(flat, t).toContain(`alter table public.${t} enable row level security`);
      expect(flat, t).toMatch(new RegExp(`revoke all on table [^;]*public\\.${t}\\b[^;]* from public, anon, authenticated`));
    }
  });
  it("lets nobody but the listing's own people write, and never move a row to another listing", () => {
    for (const p of flat.matchAll(/create policy (listing_details_(?:insert|update|delete)) [^;]*;/g)) expect(p[0], p[1]).toContain("public.may_edit_listing(event_id, place_id)");
    expect(flat).toContain("update (cost, cost_words, booking_url, know)");
    expect(flat).not.toMatch(/grant [^;]*(insert|update|delete)[^;]* to [^;]*anon/);
    expect(flat).not.toMatch(/grant (insert|update|delete)[^;]*listing_detail_options/);
  });
  it("gives every function an empty search_path and an explicit revoke", () => {
    const fns = [...flat.matchAll(/create or replace function public\.(\w+)\(.*?as \$\$/g)];
    expect(fns.map((f) => f[1]).sort()).toEqual(["check_contributor_display_titles", "check_listing_details", "display_for", "keep_guest_limit", "may_edit_listing", "safe_rsvp"]);
    for (const f of fns) {
      expect(f[0], f[1]).toContain("set search_path = ''");
      expect(flat, f[1]).toMatch(new RegExp(`revoke all on function public\\.${f[1]}\\([^)]*\\) from public`));
    }
  });
  it("changes one line of safe_rsvp and adds only the titles to display_for", () => {
    const now = read("227_listing_details.sql");
    expect(body(now, "safe_rsvp").replace("event_id = p_event_id and status = 'attending'", "event_id = p_event_id")).toBe(body(read("192_private_events_news_and_public_stats.sql"), "safe_rsvp"));
    expect(body(now, "display_for").replace(", 'titles', coalesce(d.titles, '{}'::jsonb)", "")).toBe(body(read("225_pop_ups_taps_display.sql"), "display_for"));
  });
});
