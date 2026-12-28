/**
 * Offer services (migrations 222 and 233, `src/frontend/app/services-lib.tsx`): the category list matches the migration's seed,
 * search words find the right niches, texts are cleaned the way the database checks them, and the finder ranks one row
 * per service, nearest first.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadFrontend } from "./support/loadFrontend";

type Niche = { id: string; name: string };
type Category = { id: string; name: string; review?: boolean; niches: Niche[] };
type Lib = {
  CATEGORIES: Category[];
  matchQuery: (q: string) => string[];
  cleanHeadline: (t: unknown) => string;
  cleanDetails: (t: unknown) => string;
  needsReview: (id: string) => boolean;
  rank: (list: unknown[], near: unknown) => { id: string; metres: number }[];
  rowFor: (form: unknown, providerId?: string) => Record<string, unknown>;
  formReady: (form: unknown) => boolean;
  findLive: (sb: unknown, words: string) => Promise<{ list: { id: string }[]; missing: boolean }>;
  fromRow: (r: unknown) => Record<string, unknown> | null;
};
let S: Lib;

beforeAll(() => {
  S = loadFrontend("services-lib.tsx", { UI: { safeUrl: (u: string) => (/^https:\/\//.test(u) ? u : "") } }).CCServicesLib as Lib;
});

const sql = ["222_offered_services.sql", "233_public_asks.sql"].map((f) => readFileSync(join(process.cwd(), "../../supabase/migrations", f), "utf8")).join("\n");
/** The seeded rows: (id, parent_id, name, icon, sort, needs_review). */
const seed = [...sql.matchAll(/\('([a-z0-9-]+)',\s*(null|'([a-z0-9-]+)'),\s*'((?:[^']|'')+)',\s*'[A-Za-z0-9]+',\s*\d+,\s*(true|false)\)/g)].map((m) => ({
  id: m[1], parent: m[3] || null, name: m[4].replace(/''/g, "'"), review: m[5] === "true",
}));

describe("the category list", () => {
  it("is the migration's seed: 10 categories, the same niches under the same parents, the same names", () => {
    const tops = seed.filter((r) => !r.parent);
    expect(tops.map((r) => r.id)).toEqual(S.CATEGORIES.map((c) => c.id));
    expect(tops.map((r) => r.name)).toEqual(S.CATEGORIES.map((c) => c.name));
    for (const c of S.CATEGORIES) {
      const kids = seed.filter((r) => r.parent === c.id);
      expect(kids.map((r) => r.id), c.id).toEqual(c.niches.map((n) => n.id));
      expect(kids.map((r) => r.name.replace(/'/g, "\u2019")), c.id).toEqual(c.niches.map((n) => n.name));
    }
  });

  it("holds Kids & care, and only it, for a check", () => {
    expect(seed.filter((r) => r.review).map((r) => r.id).sort()).toEqual(["childminding", "face-painting", "first-aid", "kids-care", "kids-programmes", "tutoring"]);
    expect(S.needsReview("face-painting")).toBe(true);
    expect(S.needsReview("pa-hire")).toBe(false);
  });
});

describe("matchQuery: which niches a search is about", () => {
  it("finds sound for \"Sound hire\", PA hire first", () => {
    const ids = S.matchQuery("Sound hire");
    expect(ids[0]).toBe("pa-hire");
    expect(ids).toContain("sound-engineer");
  });
  it("finds catering, buses and photographers by the words people use", () => {
    expect(S.matchQuery("caterers")).toContain("catering");
    expect(S.matchQuery("minibus")[0]).toBe("bus-hire");
    expect(S.matchQuery("photographer")[0]).toBe("photography");
  });
  it("finds nothing for a place name or for words that name no service", () => {
    expect(S.matchQuery("Atteridgeville")).toEqual([]);
    expect(S.matchQuery("hire near me")).toEqual([]);
    expect(S.matchQuery("")).toEqual([]);
  });
});

describe("texts and forms", () => {
  it("keeps a headline to one clean line of at most 80 characters", () => {
    expect(S.cleanHeadline("  PA hire\nfor 300\u202E people  ")).toBe("PA hire for 300 people");
    expect(S.cleanHeadline("x".repeat(90))).toHaveLength(80);
  });
  it("keeps line breaks in details, drops other control characters, at most 500", () => {
    expect(S.cleanDetails(" Line one\nLine two\u0007 ")).toBe("Line one\nLine two");
    expect(S.cleanDetails("y".repeat(600))).toHaveLength(500);
  });
  it("is ready to save with a niche and a headline of 3 characters or more", () => {
    expect(S.formReady({ nicheId: "pa-hire", headline: "PA" })).toBe(false);
    expect(S.formReady({ nicheId: "sound-av", headline: "Whole category" })).toBe(false);
    expect(S.formReady({ nicheId: "pa-hire", headline: "PA for 300" })).toBe(true);
  });
  it("saves a cleared details or area as null, and names the provider only on a new row", () => {
    expect(S.rowFor({ nicheId: "pa-hire", headline: "PA", details: "  ", areaId: "" })).toEqual({ category_id: "pa-hire", headline: "PA", details: null, area_id: null });
    expect(S.rowFor({ nicheId: "pa-hire", headline: "PA" }, "u1").provider_id).toBe("u1");
  });
  it("reads a row with its provider and area, and keeps only a safe photo link", () => {
    const r = S.fromRow({
      id: "s1", provider_id: "p1", category_id: "pa-hire", headline: "PA", status: "live",
      provider: { full_name: " Thabo ", avatar_url: "http://x.test/a.jpg" }, area: { name: "Pretoria", centroid_lat: -25.7, centroid_lng: 28.2 },
    });
    expect(r).toMatchObject({ id: "s1", providerId: "p1", name: "Thabo", photo: "", areaName: "Pretoria", lat: -25.7, lng: 28.2 });
    expect(S.fromRow(null)).toBeNull();
  });
});

describe("rank: the finder's order", () => {
  const near = { lat: -25.75, lng: 28.19 };
  it("puts the nearest first, those with no area last, and each service once", () => {
    const list = [
      { id: "far", name: "B", lat: -26.2, lng: 28.04 },
      { id: "none", name: "A", lat: null, lng: null },
      { id: "close", name: "C", lat: -25.74, lng: 28.2 },
      { id: "close", name: "C", lat: -25.74, lng: 28.2 },
    ];
    const out = S.rank(list, near);
    expect(out.map((s) => s.id)).toEqual(["close", "far", "none"]);
    expect(out[0].metres).toBeLessThan(2000);
  });
  it("orders by name when there is nowhere to measure from", () => {
    expect(S.rank([{ id: "2", name: "Zama" }, { id: "1", name: "Anele" }], null).map((s) => s.id)).toEqual(["1", "2"]);
  });
});

describe("findLive: services for words somebody typed", () => {
  /** A table that answers each question with the next list, and remembers what it was asked. */
  const table = (...answers: { data: unknown; error?: unknown }[]) => {
    const asked: string[] = [];
    const q: Record<string, unknown> = {};
    for (const k of ["select", "eq", "in", "or", "limit", "order"]) q[k] = (...a: unknown[]) => { if (k === "or") asked.push(String(a[0])); return q; };
    q.then = (done: (v: unknown) => unknown) => Promise.resolve(answers.shift() ?? { data: [] }).then(done);
    return { sb: { from: () => q }, asked };
  };
  const row = (id: string) => ({ id, provider_id: "p", category_id: "pa-hire", headline: "Fresh bread", status: "live" });

  it("matches what is written in a service, with only letters and digits in the question", async () => {
    const { sb, asked } = table({ data: [row("a"), row("a")] });
    const got = await S.findLive(sb, "Sourdough, (x),id.eq.1");
    expect(got.list.map((s) => s.id)).toEqual(["a"]);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatch(/^(headline|details)\.ilike\.%[a-z0-9]+%(,(headline|details)\.ilike\.%[a-z0-9]+%)*$/);
  });
  it("asks nothing for words too short to mean anything", async () => {
    const { sb, asked } = table();
    expect(await S.findLive(sb, "a b")).toEqual({ list: [], missing: false });
    expect(asked).toEqual([]);
  });
});
