// @vitest-environment node
/**
 * Static twin of docs/audit/probes/204_people_attending_offset.probe.sql for
 * supabase/migrations/204_people_attending_offset.sql. CI has no live database.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(process.cwd(), "../..");
const raw = readFileSync(join(ROOT, "supabase/migrations/204_people_attending_offset.sql"), "utf8").replace(/\r\n/g, "\n");
const probe = readFileSync(join(ROOT, "docs/audit/probes/204_people_attending_offset.probe.sql"), "utf8").replace(/\r\n/g, "\n");

const lines = raw.split("\n");
const start = lines.findIndex((l) => l.trim() === "begin;");
const end = lines.findIndex((l, i) => i > start && l.trim() === "commit;");
const body = lines.slice(start + 1, end).join("\n");
const code = body.replace(/--[^\n]*/g, "");
const flat = code.replace(/\s+/g, " ").toLowerCase();

function fn(name: string): { header: string; text: string } {
  const m = new RegExp(`create(?:\\s+or\\s+replace)?\\s+function public\\.${name}\\s*\\(`, "i").exec(code);
  expect(m, `${name} not defined`).not.toBeNull();
  const from = m!.index;
  const open = /\$([A-Za-z_]*)\$/.exec(code.slice(from))!;
  const bodyStart = from + open.index + open[0].length;
  const bodyEnd = code.indexOf(open[0], bodyStart);
  const header = code.slice(from, from + open.index).replace(/\s+/g, " ").toLowerCase();
  return { header, text: code.slice(bodyStart, bodyEnd).replace(/\s+/g, " ").toLowerCase() };
}

describe("204_people_attending_offset migration shape", () => {
  it("is one begin/commit transaction with a ROLLBACK note", () => {
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    expect(raw).toMatch(/-- ── ROLLBACK/);
    expect(raw).toMatch(/204_people_attending_offset/);
  });

  it("drops the old uuid-only signature before recreating", () => {
    expect(flat).toMatch(/drop function if exists public\.people_attending_event\(uuid\);/);
  });

  it("has a post-apply probe that exercises offset pages", () => {
    expect(probe).toContain("people_attending_event");
    expect(probe).toContain("people_attending_event(ev, 1)");
    expect(probe).toContain("negative offset clamps");
    expect(probe).toContain("RAISE EXCEPTION");
  });
});

describe("people_attending_event offset", () => {
  const f = fn("people_attending_event");

  it("is SECURITY DEFINER, STABLE, empty search_path, with p_offset default 0", () => {
    expect(f.header).toMatch(/security definer/);
    expect(f.header).toMatch(/set search_path = ''/);
    expect(f.header).toMatch(/\bstable\b/);
    expect(f.header).toMatch(/p_offset integer default 0/);
  });

  it("pages with limit 20 and clamped offset", () => {
    expect(f.text).toMatch(/limit 20/);
    expect(f.text).toMatch(/offset greatest\(coalesce\(p_offset, 0\), 0\)/);
    expect(f.text).toMatch(/p\.discoverable is true/);
    expect(f.text).toMatch(/e\.attendees_visible = 'public'/);
    expect(f.text).not.toMatch(/\braise\b/);
  });

  it("is executable by anon, authenticated and service_role on (uuid, integer)", () => {
    expect(flat).toMatch(/revoke all on function public\.people_attending_event\(uuid, integer\) from public;/);
    expect(flat).toMatch(
      /grant execute on function public\.people_attending_event\(uuid, integer\) to anon, authenticated, service_role;/,
    );
  });
});
