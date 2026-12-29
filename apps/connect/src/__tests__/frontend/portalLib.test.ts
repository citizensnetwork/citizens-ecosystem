/**
 * The Contributor portal's rules (`src/frontend/app/portal-lib.tsx`): where each address leads, what a listing chose to show, how
 * events split into coming, past and cancelled, the month, and the numbers. Pure functions, no React.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadFrontend } from "./support/loadFrontend";

type Group = { surface: string; part: string; most: number | null; chosen: boolean; options: string[]; show: string[] };
type Row = { id: string; metric: string; value: number | null };
type Api = {
  SECTIONS: string[];
  resolve: (tab: string | undefined) => { section: string; pull: string | null };
  shows: (d: unknown, surface: string, part: string, key: string) => boolean;
  pick: (d: unknown, surface: string, part: string, available: string[]) => string[];
  buttons: (d: unknown, surface: string, available: string[]) => { first: string[]; rest: string[] };
  shownSocials: (social: unknown, d: unknown, surface: string) => Record<string, unknown> | null;
  toggled: (list: string[], value: string, limit?: number | null) => string[];
  displayGroups: (g: unknown[], o: unknown[], c: unknown[]) => Group[];
  displayOf: (g: Group[]) => Record<string, Record<string, { show: string[]; most: number | null }>>;
  splitEvents: (e: unknown[], now: number) => { upcoming: { id: string }[]; past: { id: string }[]; cancelled: { id: string }[] };
  shiftMonth: (m: string, by: number) => string;
  monthCells: (m: string) => { key?: string; day?: number }[];
  backdrops: (x: unknown) => { id: string; src: string }[];
  rowsFor: (split: string, x: unknown) => Row[];
  socialRows: (taps: unknown) => { platform: string; value: number }[] | null;
  bars: (s: unknown, period: number, now: number, max: number) => { from: string; to: string; value: number }[];
};
const NOW = Date.parse("2026-12-23T18:00:00Z");
const P = loadFrontend("portal-lib.tsx", {
  DATA: { isPastEvent: (e: { startsAt: string }, now: number) => Date.parse(e.startsAt) < now },
}).CCPortal as Api;

describe("addresses", () => {
  it("opens the section itself, the old dashboard's tabs, and Today for anything unknown", () => {
    for (const id of P.SECTIONS) expect(P.resolve(id)).toEqual({ section: id, pull: null });
    expect(P.resolve("messages")).toEqual({ section: "people", pull: "inbox" });
    expect(P.resolve("preferences")).toEqual({ section: "page", pull: "look" });
    for (const odd of [undefined, "", "constructor", "__proto__", "nope"]) expect(P.resolve(odd)).toEqual({ section: "today", pull: null });
  });
});

describe("what a listing shows", () => {
  const display = {
    event: { section: { show: ["gallery"], most: null, chosen: false }, button: { show: ["consider", "directions", "website"], most: 2, chosen: false } },
    pull_up: { social: { show: ["facebook", "youtube"], most: 2, chosen: true } },
  };
  it("shows everything until the database has an answer", () => {
    expect(P.shows(null, "event", "section", "posts")).toBe(true);
    expect(P.pick(null, "event", "button", ["a", "b", "c"])).toEqual(["a", "b", "c"]);
    expect(P.buttons(undefined, "event", ["b", "a", "c"])).toEqual({ first: ["b", "a"], rest: ["c"] });
  });
  it("follows the answer, in its order and up to its limit, among the keys that have something behind them", () => {
    expect(P.shows(display, "event", "section", "gallery")).toBe(true);
    expect(P.shows(display, "event", "section", "posts")).toBe(false);
    expect(P.pick(display, "event", "button", ["website", "directions"])).toEqual(["directions", "website"]);
    expect(P.pick(display, "event", "button", ["website", "directions", "consider"])).toEqual(["consider", "directions"]);
    expect(P.buttons(display, "event", ["message", "website", "consider", "share"])).toEqual({ first: ["consider", "website"], rest: ["message", "share"] });
    expect(Object.keys(P.shownSocials({ youtube: {}, instagram: {}, facebook: {} }, display, "pull_up") ?? {})).toEqual(["facebook", "youtube"]);
    expect(P.shownSocials(null, display, "pull_up")).toBeNull();
  });
  it("adds and takes away a choice, and refuses one over the limit without changing the list", () => {
    const two = ["a", "b"];
    expect(P.toggled(two, "a", 2)).toEqual(["b"]);
    expect(P.toggled(two, "c", 2)).toBe(two);
    expect(P.toggled(two, "c", null)).toEqual(["a", "b", "c"]);
  });
  it("builds the portal's groups from the three tables: options in order, defaults until there is a choice", () => {
    const groups = [{ surface: "event", part: "section", most: null }, { surface: "pull_up", part: "social", most: 2 }];
    const options = [
      { surface: "event", part: "section", key: "posts", sort: 2, is_default: false }, { surface: "event", part: "section", key: "gallery", sort: 1, is_default: true },
      { surface: "pull_up", part: "social", key: "c", sort: 3, is_default: true }, { surface: "pull_up", part: "social", key: "a", sort: 1, is_default: true }, { surface: "pull_up", part: "social", key: "b", sort: 2, is_default: true },
    ];
    const before = P.displayGroups(groups, options, []);
    expect(before[0]).toMatchObject({ options: ["gallery", "posts"], show: ["gallery"], chosen: false });
    expect(before[1]).toMatchObject({ show: ["a", "b"], most: 2 });
    const after = P.displayGroups(groups, options, [{ surface: "event", part: "section", keys: [] }]);
    expect(after[0]).toMatchObject({ show: [], chosen: true });
    expect(P.displayOf(after).event.section.show).toEqual([]);
  });
  it("names no option, limit or default in the app's code: they are rows of migration 225", () => {
    const lib = readFileSync(join(process.cwd(), "src/frontend/app/portal-lib.tsx"), "utf8");
    expect(lib).not.toMatch(/PULL_UP_MAX|const BUTTONS/);
    const sql = readFileSync(join(process.cwd(), "../../supabase/migrations/225_pop_ups_taps_display.sql"), "utf8");
    const rows = [...sql.matchAll(/\('(\w+)', '(\w+)', '(\w+)', \d+, (true|false)\)/g)].map((m) => ({ surface: m[1], part: m[2], key: m[3], on: m[4] === "true" }));
    const on = (surface: string) => rows.filter((r) => r.surface === surface && r.part === "section" && r.on).map((r) => r.key);
    const all = (surface: string) => rows.filter((r) => r.surface === surface && r.part === "section").map((r) => r.key);
    expect(on("place")).toEqual(all("place"));          // founder, 2026-12-23: places show everything
    expect(on("event")).toEqual(["gallery"]);           // ...events only their gallery
    // every key the database offers has a word in the app
    const words = loadFrontend("map-v2-strings.tsx").MapV2Strings;
    loadFrontend("map-v2-strings-later.tsx", { MapV2Strings: words });
    const S = (words as { portal: { look: Record<string, Record<string, string>> } }).portal.look;
    for (const r of rows.filter((x) => x.part !== "social")) expect(S[r.part][r.key], `${r.part}.${r.key}`).toBeTruthy();
  });
});

describe("events and the calendar", () => {
  const ev = (id: string, startsAt: string, status = "published") => ({ id, startsAt, status });
  it("puts the next one first, the latest past one first, and cancelled ones on their own", () => {
    const s = P.splitEvents([ev("late", "2027-02-01T10:00:00Z"), ev("next", "2026-12-24T10:00:00Z"), ev("old", "2026-01-01T10:00:00Z"), ev("recent", "2026-12-01T10:00:00Z"), ev("off", "2026-12-30T10:00:00Z", "cancelled")], NOW);
    expect(s.upcoming.map((e) => e.id)).toEqual(["next", "late"]);
    expect(s.past.map((e) => e.id)).toEqual(["recent", "old"]);
    expect(s.cancelled.map((e) => e.id)).toEqual(["off"]);
  });
  it("walks over a year's end both ways, and lays a month out from Monday", () => {
    expect(P.shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(P.shiftMonth("2026-01", -1)).toBe("2025-12");
    const feb = P.monthCells("2028-02");
    expect(feb.filter((c) => c.key)).toHaveLength(29);
    expect(P.monthCells("2026-12").findIndex((c) => c.key === "2026-12-01")).toBe(1);   // a Tuesday
  });
});

describe("pictures and numbers", () => {
  it("gives each section one of the Contributor's own pictures, and never an invented one", () => {
    const b = P.backdrops({ contributor: { coverPhotos: [{ url: "cover" }], gallery: ["g1"] }, events: [{ coverPhoto: "e1" }], places: [{ coverPhoto: "p1" }], posts: [] });
    expect(b.map((x) => x.id)).toEqual(P.SECTIONS);
    expect(new Set(b.map((x) => x.src)).size).toBe(4);
    expect(P.backdrops({ contributor: {}, events: [], places: [], posts: [] }).every((x) => x.src === "")).toBe(true);
  });
  it("says null, not 0, for what nothing has counted yet", () => {
    const rows = P.rowsFor("event", { daily: { event: { totals: { rsvps: 4 } } }, taps: null, events: [{ considerCount: 3 }] });
    const v = (m: string) => rows.find((r) => r.metric === m)?.value;
    expect([v("rsvps"), v("considering"), v("comments"), v("open")]).toEqual([4, 3, 0, null]);
    expect(rows[rows.length - 1].value).toBeNull();
    expect(P.rowsFor("event", { daily: {}, taps: null, events: [{ considerCount: 3 }, { considerCount: null }] }).find((r) => r.metric === "considering")?.value).toBeNull();
    expect(P.rowsFor("place", { daily: {}, taps: [], events: [] }).find((r) => r.metric === "follows")?.value).toBeNull();
    expect(P.socialRows(null)).toBeNull();
    expect(P.socialRows([{ kind: "social", platform: "x", taps: 2 }, { kind: "social", platform: "y", taps: 5 }, { kind: "open", platform: "", taps: 9 }])).toMatchObject([{ platform: "y", value: 5 }, { platform: "x", value: 2 }]);
  });
  it("cuts a period into bars that lose no day", () => {
    for (const period of [7, 30, 90]) {
      const series = Array.from({ length: period }, (_, i) => ({ date: new Date(NOW - i * 86_400_000).toISOString().slice(0, 10), value: 1 }));
      const bars = P.bars(series, period, NOW, 7);
      expect(bars).toHaveLength(7);
      expect(bars.reduce((n, b) => n + b.value, 0)).toBe(period);
    }
  });
});
