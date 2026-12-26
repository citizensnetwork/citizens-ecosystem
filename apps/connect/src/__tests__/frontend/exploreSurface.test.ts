/**
 * Explore's fair daily order, and the swipes between the map and the screens beside it (`src/frontend/app/connect-explore.tsx`).
 * What the page shows is exploreLib.test.ts; how it is drawn, explorePage.test.tsx.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { loadFrontend } from "./support/loadFrontend";

type Api = {
  fairTurn: (id: string, day: number) => number;
  swipeOf: (a: Pt3 | null, b: Pt3 | null, distance?: number) => string;
  edgeArrowsOn: () => boolean;
  navNext: (current: string, dir: string) => string;
};
type Pt3 = { x: number; y: number; t: number };
let X: Api;
let W: { CC_EDGE_ARROWS?: boolean };
beforeAll(() => {
  const w = loadFrontend("connect-explore.tsx");
  W = w as typeof W;
  X = w.ConnectExplore as Api;
});

describe("fair turns", () => {
  it("draws a stable order per day that changes from day to day", () => {
    expect(X.fairTurn("a", 1)).toBe(X.fairTurn("a", 1));
    const ids = Array.from({ length: 20 }, (_, i) => "id-" + i);
    const order = (d: number) => ids.slice().sort((a, b) => X.fairTurn(a, d) - X.fairTurn(b, d)).join();
    expect(order(1)).not.toBe(order(2));
  });
});

describe("swipes between the map, Explore and Me (founder, 2026-11-26)", () => {
  const at = (x: number, y: number, t: number) => ({ x, y, t });
  it("a long enough sideways drag is a swipe, either way", () => {
    expect(X.swipeOf(at(300, 400, 0), at(240, 405, 600), 52)).toBe("left");
    expect(X.swipeOf(at(10, 400, 0), at(80, 400, 600), 52)).toBe("right");
  });
  it("a short drag counts only when it is fast (a flick)", () => {
    expect(X.swipeOf(at(300, 400, 0), at(270, 400, 50), 52)).toBe("left"); // 30 px in 50 ms
    expect(X.swipeOf(at(300, 400, 0), at(270, 400, 400), 52)).toBe(""); // 30 px, slowly
    expect(X.swipeOf(at(300, 400, 0), at(285, 400, 10), 52)).toBe(""); // too short even when fast
  });
  it("a mostly vertical move (a scroll) is never a swipe", () => {
    expect(X.swipeOf(at(300, 400, 0), at(220, 300, 100), 52)).toBe("");
    expect(X.swipeOf(null, at(0, 0, 0), 52)).toBe("");
  });
});

describe("the nav as a second way round the screens (founder, 2026-12-22)", () => {
  it("hides the map's side arrows unless the one switch is on", () => {
    expect(X.edgeArrowsOn()).toBe(false);
    W.CC_EDGE_ARROWS = true;
    expect(X.edgeArrowsOn()).toBe(true);
    delete W.CC_EDGE_ARROWS;
  });
  it("a swipe left turns to the screen on the right, round a ring of Me, the map and Explore", () => {
    expect(X.navNext("map", "left")).toBe("explore");
    expect(X.navNext("map", "right")).toBe("me");
    expect(X.navNext("explore", "left")).toBe("me");
    expect(X.navNext("me", "right")).toBe("explore");
    expect(X.navNext("do", "left")).toBe("");
    expect(X.navNext("map", "")).toBe("");
  });
});
