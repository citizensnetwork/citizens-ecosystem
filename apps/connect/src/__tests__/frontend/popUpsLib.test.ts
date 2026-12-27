/** "Catch us here" (`src/frontend/app/pop-ups-lib.tsx`, migration 225): what is running, where it stands, and until when. */
import { describe, it, expect } from "vitest";
import { loadFrontend } from "./support/loadFrontend";

type PopUp = { id: string; contributorId: string; spot: string; lat: number; lng: number; endsAt: string; hidden?: boolean };
type Api = {
  MAX_HOURS: number;
  live: (l: unknown, now: number) => PopUp[];
  forContributor: (l: unknown, id: string, now: number) => PopUp | null;
  withSpot: (c: unknown, p: unknown) => Record<string, unknown>;
  marker: (c: unknown, p: unknown) => Record<string, unknown>;
  choices: (now: number) => { at: number; isDefault: boolean }[];
  endFrom: (t: string, now: number) => number | null;
  missingTable: (e: unknown) => boolean;
  readMine: (sb: unknown, id: string) => Promise<{ status: string; popUp: PopUp | null }>;
};
const L = loadFrontend("pop-ups-lib.tsx").CCPopUps as Api;
const NOW = Date.parse("2026-12-23T10:10:00Z");
const pop = (over: Partial<PopUp> = {}): PopUp => ({ id: "p1", contributorId: "c1", spot: "North gate", lat: -25.7, lng: 28.2, endsAt: "2026-12-23T12:00:00Z", ...over });

describe("Catch us here: the rules", () => {
  it("shows only what is running, on the map and not hidden by reports", () => {
    expect(L.live([pop()], NOW)).toHaveLength(1);
    expect(L.live([pop({ endsAt: "2026-12-23T10:09:59Z" }), pop({ hidden: true }), pop({ lat: NaN })], NOW)).toEqual([]);
    expect(L.live(null, NOW)).toEqual([]);
    expect(L.forContributor([pop()], "c2", NOW)).toBeNull();
  });
  it("puts the Contributor at their spot without touching the stored listing", () => {
    const stored = { id: "c1", name: "Copper Kettle", lat: 1, lng: 2, noFixedLocation: true, address: "Home" };
    expect(L.withSpot(stored, pop())).toMatchObject({ lat: -25.7, lng: 28.2, noFixedLocation: false, address: "", location: "North gate" });
    expect(stored).toMatchObject({ lat: 1, address: "Home" });
    expect(L.withSpot(stored, null)).toBe(stored);
    expect(L.marker(stored, pop())).toMatchObject({ id: "c1", type: "contributor", ownerId: "c1", lat: -25.7, title: "Copper Kettle", hasMoment: false });
    expect(L.marker({ ...stored, hasMoment: true }, pop())).toMatchObject({ hasMoment: true });
  });
  it("offers finishing times on the half hour, all within the limit, one of them suggested", () => {
    const c = L.choices(NOW);
    expect(c.filter((x) => x.isDefault)).toHaveLength(1);
    for (const x of c) {
      expect(x.at % 1_800_000).toBe(0);
      expect(x.at).toBeGreaterThan(NOW);
      expect(x.at - NOW).toBeLessThanOrEqual(L.MAX_HOURS * 3_600_000);
    }
    expect(L.endFrom("", NOW)).toBeNull();
    expect(L.endFrom("soon", NOW)).toBeNull();
  });
  it("says 'not live yet' when the table is missing, and passes any other failure on", async () => {
    const sb = (error: unknown) => {
      const q: Record<string, unknown> = {};
      for (const k of ["from", "select", "eq", "is", "gt"]) q[k] = () => q;
      q.limit = () => Promise.resolve({ data: null, error });
      return q;
    };
    await expect(L.readMine(sb({ code: "PGRST205" }), "c1")).resolves.toEqual({ status: "missing", popUp: null });
    await expect(L.readMine(sb({ code: "57014" }), "c1")).rejects.toBeTruthy();
    expect(L.missingTable(null)).toBeFalsy();
  });
});
