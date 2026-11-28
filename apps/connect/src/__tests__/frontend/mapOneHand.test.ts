/**
 * One-hand mode (INNOV-02, founder 2026-11-28; `src/frontend/app/map-one-hand.jsx`): the pure rules behind the pad. The
 * knob stays inside its ring, a resting thumb (the dead zone) moves nothing, a harder push moves faster along the push,
 * the pill zooms in when pushed up, recenter finds the nearest city, and the preference is off and right-handed by
 * default and survives bad storage. The pad on the live map is in e2e/map-one-hand.spec.ts.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { loadFrontend } from "./support/loadFrontend";

type Stick = { x: number; y: number; ux: number; uy: number; power: number };
type Api = {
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
    expect(s.power).toBe(1);
  });

  it("pushes harder for a longer push, on a curve that keeps small pushes fine", () => {
    const mid = (O.DEAD + O.RADIUS) / 2;
    const half = O.stick(mid, 0).power;
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(0.5);   // the curve: half the travel is less than half the speed
    expect(O.stick(O.RADIUS - 1, 0).power).toBeGreaterThan(half);
  });

  it("aims the map along the push, further for a longer frame and a harder push", () => {
    const [x, y] = O.panAim(O.stick(0, -O.RADIUS), 100);
    expect(x).toBeCloseTo(0, 6);
    expect(y).toBeLessThan(0);   // knob up: the map looks further up (north)
    const [, y2] = O.panAim(O.stick(0, -O.RADIUS), 200);
    expect(y2).toBeCloseTo(y * 2, 6);
    expect(O.panAim(O.stick(0, 0), 100)).toEqual([0, 0]);
  });
});

describe("the zoom pill", () => {
  it("zooms in when pushed up, out when pushed down, and not at all at rest", () => {
    expect(O.zoomAim(-40, 52, 100)).toBeGreaterThan(0);
    expect(O.zoomAim(40, 52, 100)).toBeLessThan(0);
    expect(Math.abs(O.zoomAim(3, 52, 100))).toBe(0);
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
