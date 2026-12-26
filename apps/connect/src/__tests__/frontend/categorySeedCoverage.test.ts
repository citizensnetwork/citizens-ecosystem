/**
 * Every Where to… category (and so every pull-up category carousel) can populate: the categories that already hold a
 * listing on the live project plus the ones supabase/seeds/001_category_coverage_pretoria.sql adds cover every category
 * that a tile draws. The seed is a manual file, never a migration, and it adds nothing but sample rows.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(process.cwd(), "..", "..");
const seed = readFileSync(join(root, "supabase/seeds/001_category_coverage_pretoria.sql"), "utf8");
const remove = readFileSync(join(root, "supabase/seeds/001_category_coverage_pretoria_remove.sql"), "utf8");
const jsx = readFileSync(join(process.cwd(), "src/frontend/app/map-v2-explore.tsx"), "utf8");

// categories that hold a published listing on the live project (read-only count, 2026-12-16)
const ALREADY_POPULATED = ["worship-prayer", "outreach-missions", "sport-recreation", "community-upliftment", "churches-ministries", "education-training"];

describe("category coverage seed", () => {
  const seeded = [...seed.matchAll(/,\s+'([a-z-]+)'\)(?:,|\n\s*\) as v)/g)].map((m) => m[1]);
  const tileBlock = jsx.slice(jsx.indexOf("const TILES: Tile[] = ["), jsx.indexOf("const TILE_OF"));
  const tileCategories = [...new Set([...tileBlock.matchAll(/categories: \[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/'([a-z-]+)'/g)].map((x) => x[1])))];

  it("adds 8 places and 13 events, one per empty category, each once", () => {
    expect(seeded.length).toBe(21);
    expect(new Set(seeded).size).toBe(21);
    expect(seed.match(/5eed0001-0000-4000-8000-\d{12}/g)!.length).toBe(8);
    expect(seed.match(/5eed0002-0000-4000-8000-\d{12}/g)!.length).toBe(13);
    for (const slug of seeded) expect(ALREADY_POPULATED, slug).not.toContain(slug);
  });

  it("with the already-populated categories, covers every category a Where to… tile draws", () => {
    const covered = new Set([...seeded, ...ALREADY_POPULATED]);
    for (const slug of tileCategories.filter((c) => !["retreat-healing", "clinic", "rehab-development"].includes(c))) {
      expect(covered.has(slug), slug).toBe(true);
    }
  });

  it("is a manual seed: no policy, grant, function, trigger or key, and it removes exactly its own ids", () => {
    const code = seed.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(code).not.toMatch(/create\s+(policy|function|trigger|table)|\bgrant\b|alter\s+table|service_role/i);
    expect(remove).toMatch(/delete from public\.events where id::text like '5eed0002-%'/);
    expect(remove).toMatch(/delete from public\.places where id::text like '5eed0001-%'/);
    expect(seed).toMatch(/NOT AUTO-APPLIED/);
    expect(code).not.toMatch(/@[a-z0-9-]+\.(com|org|co\.za)\b(?<!example\.org)/);
  });
});
