/**
 * Explore on a computer (founder, 2026-12-28): two sections beside each other and never one beside a hole, a mouse's arrows on the rows,
 * and a listing on the map that is a panel with nothing to pull. How it looks is e2e/pc-layout.spec.ts.
 */
import React from "react";
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { render, cleanup, act, fireEvent } from "@testing-library/react";
import { answers, loadExplore, setApp, setPopUps, setWide, appStub, NOW, places, w } from "./support/exploreScreens";
import type { Any } from "./support/exploreScreens";

const $$ = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const onDesk = (mouse: boolean) => Object.assign(w.MapV2Explore as Any, { useDesk: () => true, useDeskMouse: () => mouse });
const page = async () => { await act(async () => { render(React.createElement((w.ConnectExplore as { Page: React.ComponentType }).Page)); }); };
/** What the browser would measure of a row: 300 px of it show, 900 px are there. */
const measured = (left: { at: number }) => {
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(300);
  vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(900);
  vi.spyOn(Element.prototype, "scrollLeft", "get").mockImplementation(() => left.at);
};

beforeAll(() => loadExplore());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  Object.keys(answers).forEach((k) => delete answers[k]);
  loadExplore();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  setPopUps([]);
  setWide(true);
  setApp(appStub());
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("the page", () => {
  it("stands its sections two beside each other, and gives the odd one the whole width", async () => {
    onDesk(false);
    await page();
    const cells = $$(".ex-cards > .ex-cell");
    expect(cells.length).toBeGreaterThan(4);
    expect(cells[0].querySelector("[data-card='top']")).not.toBeNull();
    expect(cells[0].hasAttribute("data-wide")).toBe(true);
    const runs = cells.map((c) => (c.hasAttribute("data-wide") ? "|" : "x")).join("").split("|");
    expect(runs.filter((r) => r.length % 2)).toEqual([]);
  });

  it("is the one column it was on anything smaller", async () => {
    await page();
    expect($$(".ex-cell")).toEqual([]);
    expect($$(".ex-side")).toEqual([]);
    expect($$(".ex-cards > [data-card]").length).toBeGreaterThan(4);
  });
});

describe("a row that goes on sideways", () => {
  const row = () => {
    const Side = (w.ExploreKit as { Side: React.ComponentType<Any> }).Side;
    return render(React.createElement(Side, { className: "ex-pills", role: "group", "aria-label": "Kinds" }, [1, 2, 3].map((n) => React.createElement("button", { key: n }, String(n)))));
  };
  const ways = () => $$(".ex-side-go").map((b) => b.dataset.way);

  it("has an arrow only on the side it goes on to, and a press turns a page of it", () => {
    onDesk(true);
    const left = { at: 0 };
    measured(left);
    const turned = vi.fn();
    (Element.prototype as unknown as { scrollBy: unknown }).scrollBy = turned;
    row();
    expect(ways()).toEqual(["next"]);
    fireEvent.click($$(".ex-side-go")[0]);
    expect(turned).toHaveBeenCalledWith(expect.objectContaining({ left: 300 }));
    left.at = 200;
    fireEvent.scroll($$(".ex-hs")[0]);
    expect(ways()).toEqual(["prev", "next"]);
    left.at = 600;
    fireEvent.scroll($$(".ex-hs")[0]);
    expect(ways()).toEqual(["prev"]);
  });

  it("keeps the arrows to the mouse: Tab and a screen reader meet only the row", () => {
    onDesk(true);
    measured({ at: 200 });
    row();
    expect($$(".ex-side-go").map((b) => [b.tabIndex, b.getAttribute("aria-hidden")])).toEqual([[-1, "true"], [-1, "true"]]);
    expect($$(".ex-hs")[0].getAttribute("aria-label")).toBe("Kinds");
  });

  it("has none when all of it shows, and is the bare row without a mouse", () => {
    onDesk(true);
    row();
    expect(ways()).toEqual([]);
    cleanup();
    onDesk(false);
    row();
    expect($$(".ex-side")).toEqual([]);
    expect($$(".ex-hs.ex-pills[role='group']").length).toBe(1);
  });
});

describe("a listing on the map", () => {
  const open = async (wide: boolean) => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: wide && q.includes("min-width"), media: q, addEventListener() {}, removeEventListener() {} }));
    const calls = { onIndex: vi.fn(), onRaise: vi.fn(), onBack: vi.fn(), onClose: vi.fn(), returnFocus: vi.fn(), onPick: vi.fn() };
    const p = places[0] as Any;
    const Peek = (w.ExplorePin as { Peek: React.ComponentType<Any> }).Peek;
    await act(async () => { render(React.createElement(Peek, { items: [{ id: p.id, type: "place", title: p.name, lat: p.lat, lng: p.lng }], index: 0, raised: true, hidden: false, focusCard: 0, stacked: false, view: null, ...calls })); });
    return { calls, panel: $$("[data-mv2='pinpeek']")[0] };
  };

  it("is a panel at one height on a computer: it does not rest, and the wheel at its top leaves it open", async () => {
    const { calls, panel } = await open(true);
    expect(panel.hasAttribute("data-rest")).toBe(false);
    fireEvent.wheel(panel, { deltaY: -200 });
    expect(calls.onBack).not.toHaveBeenCalled();
  });

  it("rests at two thirds on anything smaller, and the wheel up at its top steps back", async () => {
    const { calls, panel } = await open(false);
    expect(panel.hasAttribute("data-rest")).toBe(true);
    fireEvent.wheel(panel, { deltaY: -200 });
    expect(calls.onBack).toHaveBeenCalled();
  });
});
