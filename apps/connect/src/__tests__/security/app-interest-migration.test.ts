// @vitest-environment node
/**
 * Explore's app hero counts (supabase/migrations/224_app_interest.sql): the static twin of the post-apply probe. Only the
 * service role writes (through POST /api/app-interest, which rate-limits), only an admin reads, and a row holds no person.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(process.cwd(), "../..");
const raw = readFileSync(join(ROOT, "supabase/migrations/224_app_interest.sql"), "utf8").replace(/\r\n/g, "\n");
const code = raw.replace(/--[^\n]*/g, "");
const table = /create table if not exists public\.app_interest \(([\s\S]*?)\n\);/.exec(code)![1];

describe("224_app_interest", () => {
  it("runs in one transaction and has a post-apply probe", () => {
    expect(code.trim().startsWith("begin;")).toBe(true);
    expect(code.trim().endsWith("commit;")).toBe(true);
    expect(existsSync(join(ROOT, "docs/audit/probes/224_app_interest.probe.sql"))).toBe(true);
  });

  it("keeps the app, the kind and the time only: nothing that points to a person", () => {
    const cols = table.split("\n").map((l) => l.trim().split(/\s+/)[0]).filter(Boolean);
    expect(cols).toEqual(["id", "app", "kind", "created_at"]);
    expect(table).toMatch(/check \(app in \('connect', 'wear', 'learn', 'impact', 'move'\)\)/);
    expect(table).toMatch(/check \(kind in \('tab', 'want'\)\)/);
  });

  it("turns RLS on, gives guests nothing, and lets nobody but the service role write", () => {
    expect(code).toMatch(/alter table public\.app_interest enable row level security;/);
    expect(code).toMatch(/revoke all on table public\.app_interest from public, anon, authenticated;/);
    expect(code).not.toMatch(/grant [^;]*on table public\.app_interest to [^;]*anon/);
    expect(code).not.toMatch(/grant [^;]*(insert|update|delete)[^;]*on table public\.app_interest to [^;]*authenticated/);
    expect(code).toMatch(/grant all on table public\.app_interest to service_role;/);
  });

  it("has one policy: an admin reads", () => {
    const policies = [...code.matchAll(/create policy (\w+) on public\.app_interest\s+for (\w+) to (\w+)\s+using \(([^;]*)\);/g)];
    expect(policies.map((p) => [p[1], p[2], p[3]])).toEqual([["app_interest_select_admin", "select", "authenticated"]]);
    expect(policies[0][4]).toMatch(/public\.is_admin\(\)/);
  });

  it("matches the route's closed lists", () => {
    const route = readFileSync(join(process.cwd(), "src/app/api/app-interest/route.ts"), "utf8");
    expect(route).toMatch(/\["connect", "wear", "learn", "impact", "move"\]/);
    expect(route).toMatch(/\["tab", "want"\]/);
    expect(route).toMatch(/createAdminClient\(\)\.from\("app_interest"\)\.insert\(\{ app, kind \}\)/);
  });
});
