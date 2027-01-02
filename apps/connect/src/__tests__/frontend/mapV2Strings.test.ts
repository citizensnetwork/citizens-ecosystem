/**
 * Map v2 strings (tracker P1-10): every piece of NEW user-visible text lives in
 * `src/frontend/app/map-v2-strings.tsx`, in South African English, in short
 * labels. D7 (English only for now) keeps translation as a copy of that one
 * object, which only works if no component carries a string of its own.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadFrontend } from "./support/loadFrontend";

const APP = join(process.cwd(), "src/frontend/app");
let S: Record<string, unknown>;

beforeAll(() => {
  S = loadFrontend("map-v2-strings.tsx").MapV2Strings as Record<string, unknown>;
  loadFrontend("map-v2-strings-later.tsx", { MapV2Strings: S });      // the words that come with the later script
});

/** Every string the file can produce: literals as they are, templates called with sample arguments. */
function collect(node: unknown, path: string, out: { path: string; text: string }[]) {
  if (typeof node === "string") out.push({ path, text: node });
  else if (typeof node === "function") out.push({ path, text: String((node as (...a: unknown[]) => unknown)("Sample name", "09:00", 3)) });
  else if (Array.isArray(node)) node.forEach((v, i) => collect(v, `${path}[${i}]`, out));
  else if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) collect(v, path ? `${path}.${k}` : k, out);
}

describe("the strings file", () => {
  it("has the pin, sheet and time groups, the serving-areas groups, and no empty string", () => {
    expect(Object.keys(S).sort()).toEqual(["arrange", "bubble", "card", "crown", "desk", "details", "door", "ex", "explore", "frame", "later", "lets", "me", "nav", "online", "pageLook", "pin", "popUp", "portal", "quietCorner", "report", "series", "seriesEdit", "serving", "sheet", "studio", "tags", "time", "which", "wizard"]);
    const all: { path: string; text: string }[] = [];
    collect(S, "", all);
    expect(all.length).toBeGreaterThan(60);
    for (const s of all) expect(s.text.trim().length, s.path).toBeGreaterThan(0);
  });

  it("uses South African spelling (colour, organisation, centre), not American", () => {
    const all: { path: string; text: string }[] = [];
    collect(S, "", all);
    for (const s of all) expect(s.text, s.path).not.toMatch(/\b(color|colors|center|organization|neighbor|favorite)\b/i);
    // the "Organisation" label specifically
    expect((S.pin as { kind: Record<string, string> }).kind.organization).toBe("Organisation");
  });

  it("keeps every label to 12 words or fewer, in sentence case", () => {
    const all: { path: string; text: string }[] = [];
    collect(S, "", all);
    for (const s of all) {
      // a verse is quoted as it stands (Let’s and Kingdom Projects, 2026-12-27)
      if (/\.verse$/.test(s.path)) continue;
      expect(s.text.trim().split(/\s+/).length, `${s.path}: ${s.text}`).toBeLessThanOrEqual(12);
      // sentence case: no capitalised word after the first word of a sentence.
      // A capital after . ! ? starts the next sentence (the report copy is two sentences).
      // "Sample name" and "View Full Profile" are the sample argument and one existing label.
      // Kingdom Projects is the existing proper name of that screen (issue #313 keeps it reachable).
      // Connecting the Kingdom is the product slogan (VISION.md; raised pin-peek divider, 2026-11-22).
      // Find it in the Kingdom and Kingdom Needs are the founder's names for the search further down Explore and for what people ask there (2026-12-28).
      // Near and Now…, New on Connect and Where to… are names the founder gave parts of Explore (C40, PR 365).
      // A weekday's full name is a proper noun too (the short ones are let through by the lookbehind below).
      // Facebook and Instagram are the names of the platforms a listing connects (Connected accounts, Phase 2).
      // Citizens Wear, Learn, Impact and Move (and the short names) are Citizens apps' own names: the app hero's tabs
      // name the apps (stage 1, 2026-12-22; the Coming apps, 2026-12-23).
      // Christmas and New Year’s days are proper names too (Do offers them while they are near).
      // Connect, Explore, Citizens, South Africa, and the town in a search hint are names in Explore's words (2026-12-26).
      // Let’s is the founder's own name for a gathering people start together (Me’s share box, 2026-12-26), Connect the app’s.
      // YouTube and Bible are names too (courses and recordings, 2027-01-01).
      const cleaned = s.text.replace(/Sample name|YouTube|Bible|Luke|Romans|(?:Christmas|New Year\u2019s) (?:Eve|Day)|(?:A|Which) Let\u2019s|This week\u2019s Let\u2019s|their own Connect$|^\+ |All of South Africa|South Africa|Hatfield|\b(?:Connect|Explore|Christian|Citizens)\b(?! [A-Z])|View Full Profile|Kingdom Projects|Connecting the Kingdom|Find it in the Kingdom|Kingdom Needs|Citizens Connect|Where Christians|Near and Now|New on Connect|Where to|Facebook|Instagram|Citizens (?:Wear|Learn|Impact|Move)|\b(?:Wear|Learn|Impact|Move)\b|\b(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b/g, "name");
      const rest = cleaned.split(/(?<=[.!?])\s+/).map((sentence) => sentence.split(/\s+/).slice(1).join(" ")).join(" ");
      expect(rest, `${s.path}: ${s.text}`).not.toMatch(/\b[A-Z][a-z]+\b(?<!\bMon|\bTue|\bWed|\bThu|\bFri|\bSat|\bSun)/);
    }
  });
});

describe("no component carries a string of its own", () => {
  // A string literal that starts with a capital letter, has a space and lower-case letters reads like
  // user-visible text. Icon names (Navigation, Share2, ChevronUp) have no space, so they pass.
  const drawing = /^M\d[\d\s.,a-zA-Z-]*$/;   // the path of an icon (explore-kit.tsx)
  const looksLikeText = (lit: string) => !drawing.test(lit) && /^[A-Z][^\n]*\s[^\n]*[a-z]/.test(lit);
  for (const file of ["map-v2-sheet.tsx", "map-v2-gallery.tsx", "map-v2-pins.tsx", "map-v2-time.tsx", "map-v2-nearby.tsx", "map-v2-row.tsx", "map-v2-news.tsx", "map-v2-card.tsx", "map-v2-explore.tsx", "explore-lib.tsx", "explore-kit.tsx", "explore-sheets.tsx", "explore-near.tsx", "explore-kingdom.tsx", "map-v2-switch.tsx", "contributor-profile.tsx", "map-v2-nav.tsx", "me-identity.tsx", "me-person.tsx", "me-settings.tsx", "serving-areas.tsx", "page-hero.tsx", "portal-lib.tsx", "portal-kit.tsx", "portal-items.tsx", "portal.tsx", "studio-lib.tsx", "studio.tsx", "create.tsx", "do-kit.tsx", "crown-block.tsx", "lets-room.tsx", "do.tsx", "lets.tsx", "projects.tsx", "pop-ups-lib.tsx", "pop-ups.tsx", "taps.tsx", "series-lib.tsx", "series-cards.tsx", "series-sound.tsx", "series-pages.tsx", "series-edit.tsx"]) {
    it(`${file} has no hard-coded label`, () => {
      const src = readFileSync(join(APP, file), "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|[^:])\/\/.*$/gm, "$1");
      const lits = [...src.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)].map((m) => m[1] ?? m[2]);
      const text = lits.filter(looksLikeText);
      expect(text).toEqual([]);
    });
  }
});
