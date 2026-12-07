// @vitest-environment node
/**
 * Static twin of docs/audit/probes/203_people_attending.probe.sql for
 * supabase/migrations/203_people_attending.sql. CI has no live database.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(process.cwd(), "../..");
const raw = readFileSync(join(ROOT, "supabase/migrations/203_people_attending.sql"), "utf8").replace(/\r\n/g, "\n");
const probe = readFileSync(join(ROOT, "docs/audit/probes/203_people_attending.probe.sql"), "utf8").replace(/\r\n/g, "\n");

const lines = raw.split("\n");
const start = lines.findIndex((l) => l.trim() === "begin;");
const end = lines.findIndex((l, i) => i > start && l.trim() === "commit;");
const body = lines.slice(start + 1, end).join("\n");
const code = body.replace(/--[^\n]*/g, "");
const flat = code.replace(/\s+/g, " ").toLowerCase();

function fn(name: string): { header: string; text: string } {
  const m = new RegExp(`create or replace function public\\.${name}\\s*\\(`, "i").exec(code);
  expect(m, `${name} not defined`).not.toBeNull();
  const from = m!.index;
  const open = /\$([A-Za-z_]*)\$/.exec(code.slice(from))!;
  const bodyStart = from + open.index + open[0].length;
  const bodyEnd = code.indexOf(open[0], bodyStart);
  const header = code.slice(from, from + open.index).replace(/\s+/g, " ").toLowerCase();
  return { header, text: code.slice(bodyStart, bodyEnd).replace(/\s+/g, " ").toLowerCase() };
}

describe("203_people_attending migration shape", () => {
  it("is one begin/commit transaction with a ROLLBACK note", () => {
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    expect(raw).toMatch(/-- ── ROLLBACK/);
    expect(raw).toMatch(/203_people_attending/);
  });

  it("has a post-apply probe that names the function", () => {
    expect(probe).toContain("people_attending_event");
    expect(probe).toContain("RAISE EXCEPTION");
  });
});

describe("people_attending_event", () => {
  const f = fn("people_attending_event");

  it("is SECURITY DEFINER, STABLE, empty search_path", () => {
    expect(f.header).toMatch(/security definer/);
    expect(f.header).toMatch(/set search_path = ''/);
    expect(f.header).toMatch(/\bstable\b/);
  });

  it("returns only id, display_name, avatar_url, handle", () => {
    expect(f.header).toMatch(
      /returns table \(\s*id uuid,\s*display_name text,\s*avatar_url text,\s*handle text\s*\)/,
    );
  });

  it("lists discoverable attending only and honours attendees_visible", () => {
    expect(f.text).toMatch(/r\.status = 'attending'/);
    expect(f.text).toMatch(/p\.discoverable is true/);
    expect(f.text).toMatch(/e\.attendees_visible = 'public'/);
    expect(f.text).toMatch(/e\.attendees_visible = 'authenticated'/);
    expect(f.text).toMatch(/user_blocks/);
    expect(f.text).toMatch(/limit 20/);
    expect(f.text).not.toMatch(/\braise\b/);
  });

  it("is executable by anon, authenticated and service_role", () => {
    expect(flat).toMatch(/revoke all on function public\.people_attending_event\(uuid\) from public;/);
    expect(flat).toMatch(
      /grant execute on function public\.people_attending_event\(uuid\) to anon, authenticated, service_role;/,
    );
  });
});
