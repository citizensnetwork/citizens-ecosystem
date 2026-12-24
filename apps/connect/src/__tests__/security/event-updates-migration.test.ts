// @vitest-environment node
/**
 * An event's Updates (supabase/migrations/226_event_updates.sql): the static twin of the post-apply probe. An update is read with
 * its event, written only by those who look after it, and never comes back once removed.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(process.cwd(), "../..");
const read = (f: string) => readFileSync(join(ROOT, "supabase/migrations", f), "utf8").replace(/\r\n/g, "\n").replace(/--[^\n]*/g, "");
const code = read("226_event_updates.sql");
const policy = (name: string, sql = code) => new RegExp(`create policy ${name} [\\s\\S]*?\\n  \\);\\n`).exec(sql)![0];

describe("226_event_updates", () => {
  it("runs in one transaction and has a post-apply probe", () => {
    expect(code.trim().startsWith("begin;")).toBe(true);
    expect(code.trim().endsWith("commit;")).toBe(true);
    expect(existsSync(join(ROOT, "docs/audit/probes/226_event_updates.probe.sql"))).toBe(true);
  });

  it("starts from no rights: a client writes the post once, then only the switch and the removal", () => {
    expect(code).toMatch(/revoke all on table public\.broadcast_messages from public, anon, authenticated;/);
    const grants = [...code.matchAll(/grant ([^;]*?)\s+on table public\.broadcast_messages to ([^;]*);/g)].map((m) => [m[1].replace(/\s+/g, " "), m[2]]);
    expect(grants).toEqual([
      ["select (id, contributor_id, entity_type, entity_id, body, image_url, image_alt, comments_open, created_at, deleted_at)", "anon, authenticated"],
      ["insert (contributor_id, entity_type, entity_id, body, image_url, image_alt)", "authenticated"],
      ["update (comments_open, deleted_at)", "authenticated"],
      ["all", "service_role"],
    ]);
  });

  it("lets the listing's own row security decide who reads, and keeps the signed-in-only team function out of the guests' policy", () => {
    const guest = policy("broadcasts_select_guest");
    expect(guest).toMatch(/deleted_at is null/);
    expect(guest).toMatch(/from public\.events e where e\.id = broadcast_messages\.entity_id/);
    expect(guest).not.toMatch(/is_active_team_member|using \(true\)/);
    expect(code).toMatch(/drop policy if exists broadcasts_select on public\.broadcast_messages;/);
  });

  it("accepts a post only for a listing of the Contributor it is signed as, with a photo of the writer's own", () => {
    const p = policy("broadcasts_insert");
    expect(p).toMatch(/e\.created_by = broadcast_messages\.contributor_id/);
    expect(p).toMatch(/p\.created_by = broadcast_messages\.contributor_id/);
    expect(p).toMatch(/= \(select auth\.uid\(\)\)::text/);
  });

  it("never brings a removed update back, and takes its reactions, comments and bubble along", () => {
    expect(policy("broadcasts_update")).toMatch(/using \(\s*deleted_at is null/);
    const retire = /function public\.broadcast_messages_retire\(\)[\s\S]*?\$\$;/.exec(code)![0];
    for (const t of ["content_comments", "content_reactions", "content_reaction_counts", "map_bubbles"]) expect(retire).toContain(`delete from public.${t} `);
  });

  it("closes a post for comments when the organiser says so", () => {
    expect(policy("content_comments_insert")).toMatch(/b\.deleted_at is null and b\.comments_open/);
  });

  it("changes nothing for posts and what to bring (migration 214)", () => {
    const before = read("214_content_reactions_comments.sql");
    for (const name of ["content_reactions_insert", "content_reaction_counts_select", "content_comments_select", "content_comments_insert", "content_comments_delete"]) {
      const kept = policy(name).replace(/\n {6}when 'event_update' then [^\n]*(\n {8}and [^\n]*)?/, "");
      expect(kept, name).toBe(policy(name, before));
    }
  });

  it("closes every new function, and keeps the counting functions as closed as they were", () => {
    for (const name of ["broadcast_messages_clean()", "broadcast_messages_retire()", "events_delete_updates()"]) {
      expect(code).toContain(`revoke all on function public.${name} from public, anon, authenticated;`);
    }
    expect(code).toContain("revoke all on function public.aggregate_contributor_analytics_daily(date) from public, anon, authenticated;");
    expect(code).toContain("revoke all on function vision.broadcast_effectiveness(uuid, integer) from public, anon;");
    const definers = code.split("create or replace function").slice(1).filter((f) => /security definer/i.test(f));
    for (const f of definers) expect(f).toMatch(/set search_path/i);
  });

  it("keeps every report kind and tap kind that existed", () => {
    const kinds = (sql: string, re: RegExp) => [...re.exec(sql)![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
    const reports = /add constraint reports_target_type_check check \(([\s\S]*?)\);/;
    expect(kinds(code, reports)).toEqual([...kinds(read("223_place_posts.sql"), reports), "event_update"]);
    expect(kinds(code, /listing_taps_kind_check check \(kind in \(([^)]*)\)/)).toEqual([...kinds(read("225_pop_ups_taps_display.sql"), /kind in \(([^)]*)\)/), "updates"]);
  });
});
