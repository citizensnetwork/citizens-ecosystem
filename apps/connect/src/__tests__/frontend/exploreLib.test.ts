/**
 * What Explore shows, and when it shows nothing (`src/frontend/app/explore-lib.tsx`; founder, 2026-12-26: "can it please only be
 * there if we have anything listed for it. Nothing must ever be hard coded or made up").
 */
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { loadExplore, NOW, events, places, contributors, w } from "./support/exploreScreens";

type Row = { id: string; where: string; pinned: boolean; start: number };
type Reason = { id: string };
type Kept = { look: string[]; eye: Record<string, unknown>; off: string[] };
type Lib = {
  rowsOf: (src: unknown, popUps: unknown[], now: number, from: unknown) => Row[]; once: (r: Row[]) => Row[]; areaName: (a: string) => string;
  stat: (r: Row, now: number) => { text: string; day?: number } | null; about: (r: Row, from: unknown, city: string) => string; daysOf: (r: Row[], now: number) => { rows: Row[] }[];
  whereTo: (r: Row[]) => { id: string; rows: Row[] }[]; nearKinds: (r: Row[], now: number, km: number) => { id: string; rows: Row[] }[]; ROOMS: { id: string }[]; reasonOf: (id: string) => { reason: Reason } | null;
  reasonRows: (o: Reason, r: Row[], all: Row[], now: number) => Row[]; meetsAgain: (r: Row[]) => Row[]; newHere: (r: Row[], now: number) => Row[];
  sites: (r: Row[], day: number) => { site: unknown }[]; siteOf: (u: string) => unknown; searchRows: (r: Row[], q: string) => Row[]; NO_EYE: Record<string, unknown>;
  lookOuts: (eye: unknown, r: Row[], now: number) => Row[]; readKept: () => Kept; writeKept: (k: unknown) => void;
};
let L: Lib;
beforeAll(() => { loadExplore(); L = w.ExploreLib as Lib; });
beforeEach(() => window.localStorage.clear());

const FROM = { lat: -25.7479, lng: 28.2293, mine: true };
const DAY = 86400000;
const rows = (popUps: unknown[] = []) => L.rowsOf({ events, places, contributors }, popUps, NOW, FROM);
const ids = (list: Row[]) => list.map((r) => r.id);

describe("the listings", () => {
  it("leaves out a cancelled, private or finished event, and names an area without the city or the street", () => {
    const all = L.rowsOf({ events: [...events, { id: "x", title: "Private", visibility: "private", startsAt: new Date(NOW + DAY).toISOString() }, { id: "y", title: "Last week", startsAt: new Date(NOW - 7 * DAY).toISOString(), endsAt: new Date(NOW - 7 * DAY + 3600000).toISOString() }], places, contributors }, [], NOW, FROM);
    expect(ids(all)).not.toContain("e-off");
    expect(ids(all)).not.toContain("x");
    expect(ids(all)).not.toContain("y");
    expect(all.find((r) => r.id === "p-cafe")!.where).toBe("Hatfield");
    expect(L.areaName("12 Main Rd, Hatfield, Pretoria, 0083")).toBe("Hatfield");
    expect(L.areaName("Pretoria, Gauteng")).toBe("Pretoria");
    expect(L.areaName("")).toBe("");
  });

  it("says one listing once: a Contributor whose place has its name, and a run of dates as its next date", () => {
    const once = ids(L.once(rows()));
    expect(once).toContain("p-cafe");
    expect(once).not.toContain("c-cafe");
    expect(once).toContain("e-run1");
    expect(once).not.toContain("e-run2");
  });

  it("a Contributor who is out right now stands at their spot, until they leave", () => {
    const out = rows([{ contributorId: "c-cafe", lat: -25.76, lng: 28.23, spot: "Church Square, Pretoria", endsAt: new Date(NOW + 3600000).toISOString() }]).find((r) => r.id === "c-cafe")!;
    expect(out.pinned).toBe(true);
    expect(L.stat(out, NOW)).toEqual({ text: "Out until 11:00", now: true, tone: "open" });
    expect(L.once(rows([{ contributorId: "c-cafe", lat: -25.76, lng: 28.23, endsAt: new Date(NOW + 3600000).toISOString() }])).some((r) => r.id === "c-cafe")).toBe(true);
  });
});

describe("one short, true line", () => {
  const of = (id: string) => rows().find((r) => r.id === id)!;
  it("is today, tomorrow or a date for an event, and open until for a place", () => {
    expect(L.stat(of("e-today"), NOW)!.text).toBe("Today, 15:00");
    expect(L.stat(of("e-today"), NOW + 6 * 3600000)!.text).toBe("On now, until 17:00");
    expect(L.stat(of("e-run1"), NOW)!.text).toBe("Mon 28 Dec, 10:00");
    expect(L.stat(of("p-cafe"), NOW)).toMatchObject({ text: "Open until 16:00", now: true });
  });
  it("an event carries its day, and today's while it is on", () => {
    const e = of("e-today");
    expect(L.stat(e, NOW)!.day).toBe(e.start);
    expect(L.stat(e, NOW + 6 * 3600000)!.day).toBe(NOW + 6 * 3600000);
    expect(L.stat(of("p-cafe"), NOW)!.day).toBeUndefined();
  });

  it("is nothing when nothing is known, and a distance says how it was measured", () => {
    expect(L.stat(of("c-church"), NOW)).toBeNull();
    expect(L.about(of("p-cafe"), FROM, "Pretoria")).toMatch(/1 km away$/);
    expect(L.about(of("p-cafe"), { ...FROM, mine: false }, "Pretoria")).toMatch(/1 km from the middle of Pretoria$/);
  });
});

describe("a section, a bubble, a filter or a day is there only with something in it", () => {
  it("knows where to go out: coffee and the other places, only the ones that are there, nearest first (founder, 2026-12-26)", () => {
    expect(L.whereTo(rows()).map((x) => [x.id, ids(x.rows)])).toEqual([["coffee", ["p-cafe"]], ["run", ["e-run1"]]]);
    expect(L.whereTo([])).toEqual([]);
  });

  it("shows only the days something is on", () => {
    const days = L.daysOf(L.once(rows()), NOW);
    expect(days.map((d) => ids(d.rows))).toEqual([["e-today"], ["e-run1"], ["e-far"]]);
    expect(L.daysOf([], NOW)).toEqual([]);
  });

  it("offers only the kinds that are near, at most as far as Settings says", () => {
    const kinds = L.nearKinds(rows(), NOW, 50);
    expect(kinds.map((k) => k.id)).toEqual(["now", "eat", "worship", "meet", "biz", "run"]);
    expect(ids(kinds[4].rows)).toEqual(["p-cafe"]);
    expect(ids(kinds[0].rows)).toEqual(["p-cafe", "e-today"]);   // nearest first
    expect(L.nearKinds(rows(), NOW, 0.5)).toEqual([]);
    expect(L.nearKinds([], NOW, 50)).toEqual([]);
  });

  it("a reason shows what fits it, and nothing when nothing does", () => {
    const hits = (id: string) => ids(L.reasonRows(L.reasonOf(id)!.reason, L.once(rows()), rows(), NOW));
    expect(hits("friends")).toEqual(["e-run1"]);
    expect(hits("serve")).toEqual([]);
    expect(hits("online")).toEqual([]);
    expect(L.ROOMS.map((r) => r.id)).toEqual(["belong", "grow", "express", "rest", "build", "wander"]);
  });

  it("Join in is only for what meets again, New here only for this week's, Worth a visit only for real websites", () => {
    expect(ids(L.meetsAgain(rows()))).toEqual(["e-run1"]);
    expect(ids(L.newHere(rows(), NOW))).toEqual(["c-church"]);
    expect(L.sites(rows(), 1).map((s) => s.site)).toEqual([{ href: "https://olive.test/", host: "olive.test" }]);
    expect(L.siteOf("javascript:alert(1)")).toBeNull();
    expect(L.siteOf("ftp://x.test")).toBeNull();
    expect(L.siteOf("http://www.olive.test/menu")).toEqual({ href: "https://www.olive.test/menu", host: "olive.test" });
  });
});

describe("search and look-outs", () => {
  it("finds what carries the words, the best answer first, whatever the accents", () => {
    expect(ids(L.searchRows(rows(), "café in Hatfield"))[0]).toBe("p-cafe");
    expect(L.searchRows(rows(), "the")).toEqual([]);
    expect(L.searchRows(rows(), "submarine")).toEqual([]);
  });

  it("nothing asked finds nothing; what is asked keeps to its days and its distance", () => {
    const eye = (over: object) => ids(L.lookOuts({ ...L.NO_EYE, ...over }, L.once(rows()), NOW));
    expect(eye({})).toEqual([]);
    expect(eye({ what: "friends" })).toEqual(["e-run1"]);
    expect(eye({ what: "friends", when: "weekend" })).toEqual([]);      // it is on a Monday
    expect(eye({ words: ["cafe"], far: "5" })).toEqual(["p-cafe"]);
    expect(eye({ words: ["course"], far: "50" })).toEqual([]);          // Cape Town is further than that
  });

  it("keeps what was asked on this device, and reads back only what it knows", () => {
    L.writeKept({ look: ["friends"], eye: { what: "quiet", words: ["books"], when: "evening", far: "10" }, off: ["biz"] });
    expect(L.readKept()).toEqual({ look: ["friends"], eye: { what: "quiet", words: ["books"], when: "evening", far: "10" }, off: ["biz"] });
    window.localStorage.setItem("cc_explore", JSON.stringify({ look: ["friends", "made-up"], eye: { what: "nope", words: [1, "x"], when: "never", far: "900" }, off: "all" }));
    expect(L.readKept()).toEqual({ look: ["friends"], eye: { what: "", words: ["x"], when: "any", far: "50" }, off: [] });
    window.localStorage.setItem("cc_explore", "{broken");
    expect(L.readKept()).toEqual({ look: [], eye: L.NO_EYE, off: [] });
  });
});
