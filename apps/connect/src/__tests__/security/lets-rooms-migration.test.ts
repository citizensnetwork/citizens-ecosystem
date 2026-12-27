// @vitest-environment node
/**
 * Weekly Let's rooms (supabase/migrations/231_lets_rooms.sql): the static twin of its rollback-only probe. A real database cannot
 * run in CI, so this pins the promises the migration's own comments make. The file and its probe were run on a scratch Postgres
 * before the founder was asked; after the apply the probe runs on the live objects.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(process.cwd(), "../..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8").replace(/\r\n/g, "\n");
const raw = read("supabase/migrations/231_lets_rooms.sql");
const probe = read("docs/audit/probes/231_lets_rooms.probe.sql");
const lines = raw.split("\n");
const start = lines.findIndex((l) => l.trim() === "begin;");
const end = lines.findIndex((l, i) => i > start && l.trim() === "commit;");
const flat = lines
  .slice(start + 1, end)
  .join("\n")
  .replace(/--[^\n]*/g, "")
  .replace(/\s+/g, " ")
  .toLowerCase();
const TABLES = ["lets_activities", "lets_weeks", "lets_answers", "lets_polls", "lets_poll_votes"];
/** One statement, from its first words to its semicolon. */
const statement = (from: string) => {
  const i = flat.indexOf(from);
  expect(i, from).toBeGreaterThan(-1);
  return flat.slice(i, flat.indexOf(";", i));
};

describe("migration 231", () => {
  it("is one transaction with a way back", () => {
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(raw).toContain("ROLLBACK (manual)");
  });

  it("puts RLS on every table and takes every right away before giving any back", () => {
    for (const t of TABLES) expect(flat).toContain(`alter table public.${t} enable row level security`);
    const taken = flat.indexOf("revoke all on table public.lets_activities, public.lets_weeks, public.lets_answers, public.lets_polls, public.lets_poll_votes from public, anon, authenticated");
    expect(taken).toBeGreaterThan(-1);
    expect(taken).toBeLessThan(flat.indexOf("grant select on table public.lets_activities"));
  });

  it("lets a guest read what is public and write nothing", () => {
    const toGuests = flat.match(/grant [^;]+ to [^;]*\banon\b[^;]*/g) || [];
    expect(toGuests).toEqual(["grant select on table public.lets_activities, public.lets_weeks, public.lets_polls to anon, authenticated"]);
  });

  it("gives nobody a right on a total, a room, a source, a name or a vote that isn't theirs", () => {
    for (const grant of flat.match(/grant (insert|update)[^;]+to authenticated/g) || []) {
      expect(grant).not.toMatch(/coming_count|tally|source|author_name|slug|position/);
      expect(grant).not.toContain("lets_weeks");
    }
    for (const t of ["lets_answers", "lets_poll_votes"]) {
      expect(statement(`create policy ${t}_select`)).toContain("using (user_id = (select auth.uid()))");
      expect(statement(`create policy ${t}_insert`)).toContain("user_id = (select auth.uid())");
    }
  });

  it("asks for \"I'm in\", this week, before a comment, a poll or a vote", () => {
    for (const p of ["create policy lets_polls_insert", "create policy lets_poll_votes_insert", "alter policy content_comments_insert"]) {
      expect(statement(p)).toMatch(/n\.user_id = \(select auth\.uid\(\)\) and n\.coming/);
      expect(statement(p)).toContain("w.closes_at > now()");
    }
  });

  it("closes every definer function but lets_people, each with an empty search path", () => {
    const definers = flat.match(/create (or replace )?function public\.[a-z_]+\([^$]*?security definer[^$]*/g) || [];
    expect(definers.length).toBeGreaterThan(7);
    for (const d of definers) expect(d).toContain("set search_path = ''");
    expect(flat.match(/grant execute on function [^;]+ to authenticated[^;]*/g)).toEqual(["grant execute on function public.lets_people(uuid, boolean, integer) to authenticated, service_role"]);
  });

  it("names only people who may be seen, never across a block, to signed-in people", () => {
    const people = flat.slice(flat.indexOf("function public.lets_people"), flat.indexOf("comment on function public.lets_people"));
    for (const rule of ["(select auth.uid()) is not null", "p.discoverable is true", "p.deleted_at is null", "public.user_blocks", "limit 20"]) expect(people).toContain(rule);
    expect(people).not.toMatch(/email|phone|date_of_birth/);
  });

  it("has a probe that leaves nothing behind", () => {
    expect(probe).toContain("raise exception '%', array_to_string(res, E'\\n')");
    expect(probe).not.toMatch(/^commit;/m);
    for (const t of TABLES) expect(probe).toContain(t);
  });
});

describe("migration 232", () => {
  const code = (file: string) => read(file).replace(/--[^\n]*/g, "").replace(/\s+/g, " ").toLowerCase();
  const fix = code("supabase/migrations/232_comment_removal.sql");
  const rule = (sql: string) => { const i = sql.indexOf("alter policy content_comments_delete"); return sql.slice(i, sql.indexOf(";", i)); };

  it("changes one rule and gives no right", () => {
    expect(fix.match(/\b(alter|create|drop|grant|revoke|update|delete|insert)\b/g)).toEqual(["alter"]);
  });

  it("no longer reads who wrote an event update, which signed-in people may not, and keeps the rest of 231's rule", () => {
    expect(rule(fix)).not.toContain("author_id");
    expect(rule(fix)).toBe(rule(flat).replace("public.owns_listing(b.author_id, b.contributor_id)", "public.owns_contributor(b.contributor_id)"));
  });
});
