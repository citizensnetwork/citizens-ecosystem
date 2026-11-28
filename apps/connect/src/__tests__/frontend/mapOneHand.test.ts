/**
 * One-hand mode (INNOV-02, founder 2026-11-28; `src/frontend/app/map-one-hand.jsx`): the pure rules behind the pad. The
 * knob stays inside its ring, a resting thumb (the dead zone) moves nothing, the speed runs from just below moderate to
 * moderate inside the ring and a bit faster at its edge, the pill's circle zooms in when pulled up with the same speeds, recenter finds the nearest city, and the preference is off and right-handed by
 * default and survives bad storage. The pad on the live map is in e2e/map-one-hand.spec.ts.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { loadFrontend } from "./support/loadFrontend";

type Stick = { x: number; y: number; ux: number; uy: number; power: number };
type Api = {
  pace: (d: number, radius?: number, dead?: number) => number;
  PACE_LOW: number;
  PACE_EDGE: number;
  stick: (dx: number, dy: number, radius?: number, dead?: number) => Stick;
  panAim: (s: Stick, ms: number) => [number, number];
  zoomAim: (dy: number, half: number, ms: number) => number;
  nearestCity: (lat: number, lng: number, cities: { name: string; lat: number; lng: number }[]) => { name: string } | null;
  readPref: () => { on: boolean; hand: string };
  setPref: (p: Partial<{ on: boolean; hand: string }>) => { on: boolean; hand: string };
  RADIUS: number;
  DEAD: number;
};

let store: Record<string, string>;
let events: string[];
let O: Api;
beforeEach(() => {
  store = {};
  events = [];
  O = loadFrontend("map-one-hand.jsx", {
    localStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } },
    dispatchEvent: (e: Event) => { events.push(e.type); return true; },
  }).MapOneHand as Api;
});

describe("the pad", () => {
  it("does nothing inside the dead zone, so a resting thumb never drifts the map", () => {
    expect(O.stick(0, 0).power).toBe(0);
    expect(O.stick(O.DEAD - 1, 0).power).toBe(0);
    expect(O.stick(0, -O.DEAD).power).toBe(0);
  });

  it("keeps the knob inside its ring and points along the push", () => {
    const s = O.stick(300, -400);
    expect(Math.hypot(s.x, s.y)).toBeCloseTo(O.RADIUS, 6);
    expect(s.ux).toBeCloseTo(0.6, 6);
    expect(s.uy).toBeCloseTo(-0.8, 6);
  });

  it("inside the ring, runs from just below moderate up to moderate; at the edge, a bit faster (founder, 2026-11-28)", () => {
    const justPast = O.pace(O.DEAD + 0.5);
    expect(justPast).toBeCloseTo(O.PACE_LOW, 1);
    expect(justPast).toBeLessThan(1);
    const mid = O.pace((O.DEAD + O.RADIUS) / 2);
    expect(mid).toBeGreaterThan(justPast);
    expect(mid).toBeLessThan(1);
    expect(O.pace(O.RADIUS - 0.01)).toBeCloseTo(1, 2);
    expect(O.pace(O.RADIUS)).toBe(O.PACE_EDGE);
    expect(O.pace(O.RADIUS * 3)).toBe(O.PACE_EDGE);   // a thumb past the ring is still at the edge
    expect(O.PACE_EDGE).toBeGreaterThan(1);
  });

  it("aims the map along the push, further for a longer frame and a harder push", () => {
    const [x, y] = O.panAim(O.stick(0, -O.RADIUS), 100);
    expect(x).toBeCloseTo(0, 6);
    expect(y).toBeLessThan(0);   // knob up: the map looks further up (north)
    const [, y2] = O.panAim(O.stick(0, -O.RADIUS), 200);
    expect(y2).toBeCloseTo(y * 2, 6);
    const [, ySoft] = O.panAim(O.stick(0, -(O.DEAD + 2)), 100);
    expect(Math.abs(ySoft)).toBeLessThan(Math.abs(y));
    expect(O.panAim(O.stick(0, 0), 100)).toEqual([0, 0]);
  });
});

describe("the zoom pill's circle", () => {
  it("pulled up zooms in, down zooms out, at rest not at all", () => {
    expect(O.zoomAim(-20, O.RADIUS, 100)).toBeGreaterThan(0);
    expect(O.zoomAim(20, O.RADIUS, 100)).toBeLessThan(0);
    expect(Math.abs(O.zoomAim(3, O.RADIUS, 100))).toBe(0);
  });
  it("follows the same speeds as the pad: faster at the edge", () => {
    const inside = Math.abs(O.zoomAim(-(O.DEAD + 2), O.RADIUS, 100));
    const edge = Math.abs(O.zoomAim(-O.RADIUS, O.RADIUS, 100));
    expect(edge / inside).toBeCloseTo(O.PACE_EDGE / O.pace(O.DEAD + 2), 6);
  });
});

describe("recenter", () => {
  const cities = [
    { name: "Pretoria", lat: -25.7479, lng: 28.2293 },
    { name: "Johannesburg", lat: -26.2041, lng: 28.0473 },
  ];
  it("finds the nearest city within about 50 km", () => {
    expect(O.nearestCity(-25.8, 28.2, cities)?.name).toBe("Pretoria");
    expect(O.nearestCity(-26.1, 28.05, cities)?.name).toBe("Johannesburg");
  });
  it("finds none far from every city", () => {
    expect(O.nearestCity(-33.9, 18.4, cities)).toBeNull();
  });
});

describe("the preference (this device)", () => {
  it("is off and right-handed by default", () => {
    expect(O.readPref()).toEqual({ on: false, hand: "right" });
  });
  it("keeps what was chosen and tells the app", () => {
    O.setPref({ on: true });
    O.setPref({ hand: "left" });
    expect(O.readPref()).toEqual({ on: true, hand: "left" });
    expect(events).toEqual(["cc-one-hand", "cc-one-hand"]);
  });
  it("survives bad or foreign storage", () => {
    store.cc_one_hand = "{not json";
    expect(O.readPref()).toEqual({ on: false, hand: "right" });
    store.cc_one_hand = JSON.stringify({ on: "yes", hand: "middle" });
    expect(O.readPref()).toEqual({ on: false, hand: "right" });
  });
});
