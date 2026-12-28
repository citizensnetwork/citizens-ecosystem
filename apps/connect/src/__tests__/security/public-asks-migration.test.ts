// @vitest-environment node
/**
 * Public asks (supabase/migrations/233_public_asks.sql): the static twin of its rollback-only probe. A real database cannot run in CI,
 * so this pins the promises the migration's own comments make. The file and its probe were run on a scratch Postgres before the
 * founder was asked; after the apply the probe runs on the live objects.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(process.cwd(), "../..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8").replace(/\r\n/g, "\n");
const raw = read("supabase/migrations/233_public_asks.sql");
const probe = read("docs/audit/probes/233_public_asks.probe.sql");
const lines = raw.split("\n");
const start = lines.findIndex((l) => l.trim() === "begin;");
const end = lines.findIndex((l, i) => i > start && l.trim() === "commit;");
const flat = lines.slice(start + 1, end).join("\n").replace(/--[^\n]*/g, "").replace(/\s+/g, " ").toLowerCase();
/** One statement, from its first words to its semicolon. */
const statement = (from: string) => {
  const i = flat.indexOf(from);
  expect(i, from).toBeGreaterThan(-1);
  return flat.slice(i, flat.indexOf(";", i));
};

describe("migration 233", () => {
  it("is one transaction with a way back", () => {
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(raw).toContain("ROLLBACK (manual)");
  });

  it("puts RLS on both tables and takes every right away before giving any back", () => {
    for (const t of ["search_words", "asks"]) {
      expect(flat).toContain(`alter table public.${t} enable row level security`);
      const taken = flat.indexOf(`revoke all on table public.${t} from public, anon, authenticated`);
      expect(taken).toBeGreaterThan(-1);
      expect(taken).toBeLessThan(flat.search(new RegExp(`grant [^;]+ on table public\\.${t} to`)));
    }
  });

  it("never tells a guest who posted an ask, and lets a guest write nothing", () => {
    const toGuests = flat.match(/grant [^;]+ to [^;]*\banon\b[^;]*/g) || [];
    expect(toGuests).toHaveLength(2);
    expect(toGuests.join(" ")).not.toMatch(/created_by|insert|update|delete/);
    expect(statement("create policy asks_select_public")).toContain("status = 'open' and closes_at > now()");
  });

  it("a person posts only as themself or as an organisation they own, and sets no name, date or state", () => {
    const insert = statement("create policy asks_insert");
    expect(insert).toContain("created_by = (select auth.uid())");
    expect(insert).toContain("contributor_id is null or public.owns_contributor(contributor_id)");
    expect(statement("grant insert")).toBe("grant insert (created_by, contributor_id, what, more, area_id) on table public.asks to authenticated");
  });

  it("afterwards only the state changes, to answered or closed, by its owner or an admin", () => {
    expect(statement("grant update")).toBe("grant update (status) on table public.asks to authenticated");
    expect(statement("create policy asks_update")).toMatch(/with check \(.*status in \('answered', 'closed'\)\)/);
    expect(flat).not.toMatch(/grant [^;]*delete[^;]* to (anon|authenticated)/);
  });

  it("closes its one definer function, with an empty search path", () => {
    expect(flat.match(/security definer/g)).toHaveLength(1);
    expect(flat).toContain("security definer set search_path = ''");
    expect(flat).toContain("revoke all on function public.asks_before_insert() from public, anon, authenticated");
  });

  it("holds the same lengths as the form, and its probe leaves nothing behind", () => {
    const form = read("apps/connect/src/frontend/app/explore-kingdom.tsx");
    expect(form).toContain("const WHAT = [3, 60];");
    expect(form).toContain("const MORE = 200;");
    expect(flat).toContain("char_length(what) between 3 and 60");
    expect(flat).toContain("char_length(more) between 1 and 200");
    expect(probe).toMatch(/raise exception '%', array_to_string\(res, E'\\n'\);\s*end;/);   // it always ends in an error, so the database keeps none of it
  });
});
