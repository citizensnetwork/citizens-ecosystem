/**
 * A city's scope (QA 2026-11-25, CCQA-0002). Explore "Pretoria" returned 27 results, 15 in another city. The founder chose a 35 km radius
 * (Pretoria takes in Centurion and Midrand; Johannesburg, about 55 km away, stays out).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { loadFrontend } from "./support/loadFrontend";

type Pt = { lat: number; lng: number };
type Loc = { CITY_RADIUS_KM: number; CITIES: (Pt & { name: string })[]; cityScope: (i: unknown, c: unknown, r?: number) => string };
let L: Loc;
beforeAll(() => {
  L = loadFrontend("location-lib.tsx").CCLocation as Loc;
});

const PRETORIA = () => L.CITIES.find((c) => c.name === "Pretoria")!;
const CENTURION: Pt = { lat: -25.8601, lng: 28.1891 };
const MIDRAND: Pt = { lat: -25.9992, lng: 28.1263 };
const JOBURG: Pt = { lat: -26.2041, lng: 28.0473 };

describe("cityScope", () => {
  it("uses the founder's 35 km", () => expect(L.CITY_RADIUS_KM).toBe(35));
  it("keeps Centurion and Midrand in Pretoria, and leaves Johannesburg out", () => {
    expect(L.cityScope(CENTURION, PRETORIA())).toBe("in");
    expect(L.cityScope(MIDRAND, PRETORIA())).toBe("in");
    expect(L.cityScope(JOBURG, PRETORIA())).toBe("out");
  });
  it("never drops a listing with no pin: it is 'nopin', shown in its own group", () => {
    expect(L.cityScope({ location: "Online" }, PRETORIA())).toBe("nopin");
  });
  it("with no city chosen, every pinned listing is in", () => {
    expect(L.cityScope(JOBURG, null)).toBe("in");
  });
});
