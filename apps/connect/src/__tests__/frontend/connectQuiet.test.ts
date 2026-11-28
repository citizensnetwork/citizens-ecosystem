/**
 * Quiet discovery cards (INNOV-03/04, founder's yes of 2026-11-28; `src/frontend/app/connect-quiet.jsx`): the pure rules.
 * Johannesburg days and weeks, Explore's fair one-a-day pick (new first, else a place or contributor's turn), the weekly
 * card's counts near the map, and "starting soon" (5 to 30 minutes, reachable at 30 km/h, a trusted pin, published, not
 * dismissed). Settings defaults: weekly ON, soon OFF. The cards on screen are in e2e/connect-quiet.spec.ts.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { loadFrontend } from "./support/loadFrontend";

type Item = { id: string; type: string; title?: string; createdAt?: string; startsAt?: string; status?: string; lat?: number; lng?: number };
type Pt = { lat: number; lng: number };
type Km = (a: Pt, b: Pt) => number;
type Api = {
  slotPick: (items: Item[], now: number, turn: (id: string, day: number) => number) => { item: Item; why: string } | null;
  weekSummary: (items: Item[], now: number, origin: Pt | null, km: Km | null) => { events: number; contributors: number; places: number };
  soonPick: (items: Item[], now: number, origin: Pt | null, km: Km | null, trusted: ((i: Item) => boolean) | null, skip: string[]) => { item: Item; km: number } | null;
  dayKey: (ms: number) => number;
  weekKey: (ms: number) => string;
  weekEnd: (ms: number) => number;
  hhmm: (ms: number) => string;
  readPref: () => { weekly: boolean; soon: boolean };
  setPref: (p: Partial<{ weekly: boolean; soon: boolean }>) => { weekly: boolean; soon: boolean };
};

const MIN = 60_000;
const DAY = 86_400_000;
// Wednesday 2026-11-25 10:00 in Johannesburg (08:00 UTC)
const NOW = Date.UTC(2026, 10, 25, 8, 0, 0);
const iso = (ms: number) => new Date(ms).toISOString();
// a flat-earth km good enough for tests: 1 degree = 111 km
const km: Km = (a, b) => Math.hypot(a.lat - b.lat, a.lng - b.lng) * 111;
const PTA = { lat: -25.75, lng: 28.19 };
const turn = (id: string) => id.charCodeAt(id.length - 1);   // a stand-in for Explore's fair hash

let store: Record<string, string>;
let Q: Api;
beforeEach(() => {
  store = {};
  Q = loadFrontend("connect-quiet.jsx", {
    localStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } },
    dispatchEvent: () => true,
  }).ConnectQuiet as Api;
});

describe("Johannesburg time", () => {
  it("turns the day over at local midnight, not UTC midnight", () => {
    const beforeMidnightJhb = Date.UTC(2026, 10, 25, 21, 59);   // 23:59 local
    const afterMidnightJhb = Date.UTC(2026, 10, 25, 22, 1);     // 00:01 local, still the 25th in UTC
    expect(Q.dayKey(afterMidnightJhb)).toBe(Q.dayKey(beforeMidnightJhb) + 1);
  });
  it("weeks run Monday to Sunday, local", () => {
    const sunNight = Date.UTC(2026, 10, 29, 21, 30);   // Sun 29 Nov 23:30 local
    const monMorning = Date.UTC(2026, 10, 29, 22, 30); // Mon 30 Nov 00:30 local
    expect(Q.weekKey(NOW)).toBe(Q.weekKey(sunNight));
    expect(Q.weekKey(monMorning)).not.toBe(Q.weekKey(sunNight));
    expect(Q.weekKey(NOW)).toMatch(/^2026-W\d\d$/);
  });
  it("ends the week at Monday 00:00 local", () => {
    expect(Q.weekEnd(NOW)).toBe(Date.UTC(2026, 10, 29, 22, 0));
  });
  it("shows times in local hours", () => {
    expect(Q.hhmm(Date.UTC(2026, 10, 25, 16, 30))).toBe("18:30");
  });
});

describe("Explore's slot", () => {
  const old = iso(NOW - 40 * DAY);
  it("puts a new listing first, whatever its size", () => {
    const pick = Q.slotPick([
      { id: "big", type: "contributor", createdAt: old },
      { id: "small", type: "place", createdAt: iso(NOW - 2 * DAY) },
    ], NOW, turn);
    expect(pick).toEqual({ item: expect.objectContaining({ id: "small" }), why: "new" });
  });
  it("never this week's events (the This week view already lists them right below the slot)", () => {
    const pick = Q.slotPick([
      { id: "p", type: "place", createdAt: old },
      { id: "e", type: "event", createdAt: old, startsAt: iso(NOW + 2 * DAY) },
    ], NOW, turn);
    expect(pick).toEqual({ item: expect.objectContaining({ id: "p" }), why: "turn" });
    expect(Q.slotPick([{ id: "e", type: "event", createdAt: old, startsAt: iso(NOW + DAY) }], NOW, turn)).toBeNull();
  });
  it("then anyone's fair turn, and never an idea", () => {
    const pick = Q.slotPick([{ id: "i", type: "idea" }, { id: "p1", type: "place", createdAt: old }, { id: "p2", type: "place", createdAt: old }], NOW, turn);
    expect(pick?.why).toBe("turn");
    expect(pick?.item.id).toBe("p1");   // the stand-in hash puts "1" before "2"
    expect(Q.slotPick([{ id: "i", type: "idea" }], NOW, turn)).toBeNull();
  });
  it("ignores a created date in the future (a bad clock)", () => {
    const pick = Q.slotPick([{ id: "p", type: "place", createdAt: iso(NOW + DAY) }], NOW, turn);
    expect(pick?.why).toBe("turn");
  });
});

describe("the weekly card", () => {
  it("counts this week's events and last week's new listings near the map, nothing far away", () => {
    const n = Q.weekSummary([
      { id: "e1", type: "event", startsAt: iso(NOW + DAY), ...PTA },
      { id: "e2", type: "event", startsAt: iso(NOW + 10 * DAY), ...PTA },               // next week
      { id: "c1", type: "contributor", createdAt: iso(NOW - 3 * DAY), ...PTA },
      { id: "p1", type: "place", createdAt: iso(NOW - 3 * DAY), lat: -33.9, lng: 18.4 }, // Cape Town
      { id: "p2", type: "place", createdAt: iso(NOW - 3 * DAY) },                        // no pin
    ], NOW, PTA, km);
    expect(n).toEqual({ events: 1, contributors: 1, places: 0 });
  });
  it("counts nothing without a place to measure from", () => {
    expect(Q.weekSummary([{ id: "e", type: "event", startsAt: iso(NOW + DAY), ...PTA }], NOW, null, km)).toEqual({ events: 0, contributors: 0, places: 0 });
  });
});

describe("starting soon", () => {
  const trusted = () => true;
  const ev = (over: Partial<Item>): Item => ({ id: "e", type: "event", status: "published", startsAt: iso(NOW + 20 * MIN), lat: PTA.lat + 0.03, lng: PTA.lng, ...over });
  it("picks an event 5 to 30 minutes away that can be reached in time", () => {
    const hit = Q.soonPick([ev({})], NOW, PTA, km, trusted, []);
    expect(hit?.item.id).toBe("e");
    expect(hit?.km).toBeCloseTo(3.33, 1);
  });
  it("not too soon, not too late", () => {
    expect(Q.soonPick([ev({ startsAt: iso(NOW + 3 * MIN) })], NOW, PTA, km, trusted, [])).toBeNull();
    expect(Q.soonPick([ev({ startsAt: iso(NOW + 45 * MIN) })], NOW, PTA, km, trusted, [])).toBeNull();
  });
  it("not when it cannot be reached at 30 km/h in the time left", () => {
    // 0.15 degrees ≈ 16.7 km: 33 minutes at 30 km/h, but it starts in 20
    expect(Q.soonPick([ev({ lat: PTA.lat + 0.15 })], NOW, PTA, km, trusted, [])).toBeNull();
  });
  it("never a cancelled event, a doubtful pin, or one the person dismissed", () => {
    expect(Q.soonPick([ev({ status: "cancelled" })], NOW, PTA, km, trusted, [])).toBeNull();
    expect(Q.soonPick([ev({})], NOW, PTA, km, () => false, [])).toBeNull();
    expect(Q.soonPick([ev({})], NOW, PTA, km, trusted, ["e"])).toBeNull();
  });
  it("the soonest first, and nothing without a place to measure from", () => {
    const hit = Q.soonPick([ev({ id: "later", startsAt: iso(NOW + 25 * MIN) }), ev({ id: "sooner", startsAt: iso(NOW + 10 * MIN) })], NOW, PTA, km, trusted, []);
    expect(hit?.item.id).toBe("sooner");
    expect(Q.soonPick([ev({})], NOW, null, km, trusted, [])).toBeNull();
  });
});

describe("Settings (this device)", () => {
  it("weekly is ON and starting soon is OFF by default", () => {
    expect(Q.readPref()).toEqual({ weekly: true, soon: false });
  });
  it("keeps a choice, and survives bad storage", () => {
    Q.setPref({ weekly: false, soon: true });
    expect(Q.readPref()).toEqual({ weekly: false, soon: true });
    store.cc_quiet = "{nope";
    expect(Q.readPref()).toEqual({ weekly: true, soon: false });
  });
});
