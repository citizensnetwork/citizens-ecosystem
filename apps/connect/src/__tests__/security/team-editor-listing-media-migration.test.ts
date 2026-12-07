// @vitest-environment node
/**
 * Static twin of docs/audit/probes/205_team_editor_listing_media.probe.sql
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(process.cwd(), "../..");
const raw = readFileSync(join(ROOT, "supabase/migrations/205_team_editor_listing_media.sql"), "utf8").replace(/\r\n/g, "\n");
const probe = readFileSync(join(ROOT, "docs/audit/probes/205_team_editor_listing_media.probe.sql"), "utf8").replace(/\r\n/g, "\n");
const flat = raw.replace(/--[^\n]*/g, "").replace(/\s+/g, " ").toLowerCase();

describe("205_team_editor_listing_media", () => {
  it("is one begin/commit with ROLLBACK note", () => {
    expect(raw).toMatch(/begin;/);
    expect(raw).toMatch(/commit;/);
    expect(raw).toMatch(/-- ── ROLLBACK/);
  });

  it("adds editor policies for event_photos and place_media via is_active_team_member", () => {
    expect(flat).toContain("active editors can upload contributor event photos");
    expect(flat).toContain("active editors can upload contributor place media");
    expect(flat).toMatch(/is_active_team_member\(e\.created_by, array\['editor'\]/);
    expect(flat).toMatch(/is_active_team_member\(p\.created_by, array\['editor'\]/);
    expect(flat).toContain("auth.uid() = uploaded_by");
  });

  it("has a probe that names the six editor policies", () => {
    expect(probe).toContain("Active editors can upload contributor event photos");
    expect(probe).toContain("Active editors can upload contributor place media");
    expect(probe).toContain("RAISE EXCEPTION");
  });
});
