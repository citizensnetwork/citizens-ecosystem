/**
 * The map's search (`map-search.tsx`; founder, 2026-12-31): Explore's own answers over everything on the map, tags that never lead
 * nowhere, what the map is told to show, and what other people ask for. The screens themselves: e2e/map-search.spec.ts.
 */
import React from "react";
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, act, within } from "@testing-library/react";
import { loadExplore, setApp, appStub, NOW, w } from "./support/exploreScreens";
import type { Any } from "./support/exploreScreens";

const NEED = { id: "a1", what: "A keyboard player", more: "Sundays", contributor_id: null, author_name: "Lerato", created_by: "other", closes_at: new Date(NOW + 864e6).toISOString(), area: null };
const tables: Record<string, Any[]> = { asks: [NEED], search_words: [{ id: "church", icon: "church", words: ["fellowship", "church"] }] };
const table = (name: string) => {
  const chain: Record<string, unknown> = {};
  for (const step of ["select", "eq", "neq", "gt", "in", "order", "limit", "or", "is", "not", "range"]) chain[step] = () => chain;
  chain.then = (done: (v: unknown) => unknown) => Promise.resolve({ data: tables[name] || [], error: null }).then(done);
  return chain;
};
const seen = { found: undefined as string[] | null | undefined, tag: "", opened: "" };
const settle = async () => { for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve(); }); };
const show = async (q: string, tag = "", folded = false) => {
  const Search = w.MapSearch as React.ComponentType<Any>;
  cleanup();
  await act(async () => {
    render(React.createElement(Search, { q, tag, folded, pick: (id: string) => { seen.tag = id; }, unfold: () => {}, clear: () => {}, apiRef: { current: null },
      onFound: (keys: string[] | null) => { seen.found = keys; }, onOpen: (id: string) => { seen.opened = id; } }));
  });
  await settle();
};
const tray = () => within(screen.getByRole("region", { name: "What we found" }));

beforeAll(() => loadExplore());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  setApp(appStub());
  w.CC_SUPABASE = { from: table };
  Object.assign(seen, { found: undefined, tag: "", opened: "" });
});
afterEach(() => { cleanup(); vi.useRealTimers(); delete w.CC_SUPABASE; });

describe("the map's search", () => {
  it("shows tags while nothing is typed, only of what is there, and leaves the map alone", async () => {
    await show("");
    const tags = within(screen.getByRole("group", { name: "What kind" })).getAllByRole("button");
    expect(tags.length).toBeGreaterThan(2);
    expect(screen.queryByRole("button", { name: "Serve" })).toBeNull();
    expect(screen.queryByRole("region")).toBeNull();
    expect(seen.found).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Worship" }));
    expect(seen.tag).toBe("worship");
  });

  it("looks over the whole map, not one city, and shows the map what it found", async () => {
    await show("cape");
    expect(tray().getByRole("button", { name: /Cape Town course/ })).toBeTruthy();
    expect(seen.found).toEqual(["event:e-far"]);
    fireEvent.click(tray().getByRole("button", { name: /Cape Town course/ }));
    expect(seen.opened).toBe("e-far");
  });

  it("a tag narrows the answers, and folding keeps them on the map", async () => {
    await show("pretoria", "eat");
    expect(seen.found).toEqual(["place:p-cafe"]);
    await show("pretoria", "", true);
    expect(tray().getByRole("status").textContent).toMatch(/^\d+ found$/);
    expect(seen.found!.length).toBeGreaterThan(1);
  });

  it("nothing found: the map is empty, and it can be asked for", async () => {
    await show("submarine");
    expect(seen.found).toEqual([]);
    fireEvent.click(tray().getByRole("button", { name: "Ask for it" }));
    expect((tray().getByRole("textbox", { name: "What are you looking for?" }) as HTMLInputElement).value).toBe("submarine");
  });

  it("a need of somebody else that says the words opens where it stands, one press from helping", async () => {
    await show("keyboard");
    fireEvent.click(tray().getByRole("button", { name: /A keyboard player/ }));
    expect(tray().getByRole("button", { name: "I can help" })).toBeTruthy();
    expect(tray().getByText("Sundays")).toBeTruthy();
  });

  it("put away, it gives the map back", async () => {
    await show("cape");
    cleanup();
    expect(seen.found).toBeNull();
  });
});
