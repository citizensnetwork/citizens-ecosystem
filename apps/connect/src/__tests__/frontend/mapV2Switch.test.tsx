/**
 * The kind switch inside the pulled-up Explore panel (`src/frontend/app/map-v2-switch.tsx`): All / Events / Places / Contributors,
 * the round Filter button, and the vertical lists.
 *
 * Pinned here: what each Contributor owns (ownerIndex), the Contributors order (nearest first from the profile's own position,
 * else its nearest place, else A to Z; listed with no places and with only past events), the pieces' roles and labels, the
 * moment ring (quiet, static), and that the switch is wired into the panel and its stylesheet uses tokens only.
 */
import React from "react";
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserJs } from "./support/browserJs";

type Owner = { places: number; placeIds: string[]; placePts: { lat: number; lng: number }[]; upcoming: number; upcomingIds: string[]; past: number };
type Row = { c: { id: string; name: string; hasMoment?: boolean; followerCount?: number; kind?: string; category?: string; noFixedLocation?: boolean }; o: Owner; meters: number; pins: string[] };
type Api = {
  KINDS: string[];
  ownerIndex: (events: unknown[], places: unknown[], now: number, isPast: (e: unknown, n: number) => boolean) => Map<string, Owner>;
  contributorRows: (cs: unknown[], owners: Map<string, Owner>, origin: { lat: number; lng: number } | null, near: unknown) => { rows: Row[]; measured: boolean };
  Ring: React.ComponentType<{ on: boolean; children?: React.ReactNode }>;
  KindSwitch: React.ComponentType<{ value: string; onChange: (k: string) => void }>;
  FilterButton: React.ComponentType<{ open: boolean; on?: boolean; onClick: () => void }>;
  FilterRow: React.ComponentType<{ value: string; onPick: (id: string) => void }>;
  ContributorRow: React.ComponentType<{ row: Row; words: unknown; expanded: boolean; onTap: (id: string) => void }>;
};

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");
const load = (file: string) => new Function("window", "React", "document", browserJs(read("src/frontend/app/" + file)))(window, React, document);
const w = window as unknown as Record<string, unknown>;
let X: Api;
let near: { metersBetween: (a: unknown, b: unknown) => number };

beforeAll(() => {
  w.Icon = function Icon({ name }: { name: string }) {
    return React.createElement("svg", { "data-icon": name });
  };
  w.UI = {
    safeUrl: (u: unknown) => String(u || ""), logoFit: () => "contain",
    Avatar: ({ name }: { name: string }) => React.createElement("span", { "data-avatar": name }),
  };
  load("data.tsx");
  load("map-v2-strings.tsx");
  load("map-v2-lib.tsx");
  load("map-v2-nearby.tsx");
  load("map-v2-switch.tsx");
  load("map-v2-explore.tsx");
  X = w.MapV2Switch as Api;
  near = w.MapV2Nearby as typeof near;
});
afterEach(() => cleanup());

// about 111 km per degree of latitude
const at = (km: number) => ({ lat: -25.75 + km / 111.2, lng: 28.19 });
const ORIGIN = at(0);
const past = (e: unknown) => (e as { past?: boolean }).past === true;

describe("ownerIndex: what each Contributor owns", () => {
  it("counts places, upcoming and past events by owner, keeping only the pins that have a position", () => {
    const o = X.ownerIndex(
      [{ id: "e1", organizerId: "a", ...at(1) }, { id: "e2", organizerId: "a", past: true, ...at(1) }, { id: "e3", organizerId: "b", past: true }, { id: "e4", organizerId: "a" }],
      [{ id: "p1", organizerId: "a", ...at(2) }, { id: "p2", organizerId: "a" }, { id: "p3", organizerId: null }],
      Date.now(), past,
    );
    const a = o.get("a")!;
    expect(a).toMatchObject({ places: 2, upcoming: 2, past: 1 });
    expect(a.placeIds).toEqual(["p1"]);
    expect(a.upcomingIds).toEqual(["e1"]);
    expect(o.get("b")).toMatchObject({ places: 0, upcoming: 0, past: 1 });
    expect(o.has("null")).toBe(false);
  });

  it("copes with missing feeds", () => {
    expect(X.ownerIndex(undefined as never, undefined as never, 0, past).size).toBe(0);
  });
});

describe("contributorRows: nearest first, everyone listed", () => {
  const idx = () => X.ownerIndex(
    [{ id: "e1", organizerId: "past-only", past: true }, { id: "e2", organizerId: "far", ...at(30) }],
    [{ id: "p1", organizerId: "from-place", ...at(3) }, { id: "p2", organizerId: "has-fixed", ...at(40) }],
    Date.now(), past,
  );
  const people = [
    { id: "far", name: "Far Fellowship", ...at(30) },
    { id: "near", name: "Near Ministry", ...at(1) },
    { id: "from-place", name: "Place Only Org", lat: null, lng: null },
    { id: "past-only", name: "Past Only", lat: null, lng: null },
    { id: "empty", name: "Alpha Empty", lat: null, lng: null },
    { id: "online", name: "Online Org", noFixedLocation: true, lat: -25, lng: 28 },
    { id: "has-fixed", name: "Fixed", ...at(2) },
  ];

  it("orders by the profile's own position, else its nearest place, then those with no position A to Z", () => {
    const { rows, measured } = X.contributorRows(people, idx(), ORIGIN, near);
    expect(measured).toBe(true);
    expect(rows.map((r) => r.c.id)).toEqual(["near", "has-fixed", "from-place", "far", "empty", "online", "past-only"]);
    expect(rows[0].meters).toBeLessThan(rows[1].meters);
  });

  it("lists a Contributor with no places and no events, and one with only past events", () => {
    const { rows } = X.contributorRows(people, idx(), ORIGIN, near);
    const by = (id: string) => rows.find((r) => r.c.id === id)!;
    expect(by("empty").o).toMatchObject({ places: 0, upcoming: 0, past: 0 });
    expect(by("past-only").o).toMatchObject({ places: 0, upcoming: 0, past: 1 });
    expect(by("past-only").pins).toEqual([]);
  });

  it("an online Contributor with no fixed place is not placed by its stored coordinates", () => {
    const { rows } = X.contributorRows(people, idx(), ORIGIN, near);
    expect(Number.isFinite(rows.find((r) => r.c.id === "online")!.meters)).toBe(false);
  });

  it("falls back to A to Z, and says so, when we do not know where the map or the person is", () => {
    const { rows, measured } = X.contributorRows(people, idx(), null, near);
    expect(measured).toBe(false);
    expect(rows.map((r) => r.c.name)).toEqual([...rows.map((r) => r.c.name)].sort((a, b) => a.localeCompare(b)));
  });

  it("drops rows with no id or no name, and copes with a missing list", () => {
    expect(X.contributorRows([{ id: "", name: "x" }, { id: "y", name: "" }, null] as never, new Map(), ORIGIN, near).rows).toEqual([]);
    expect(X.contributorRows(undefined as never, new Map(), ORIGIN, near).rows).toEqual([]);
  });

  it("the pins of a row are its places and its upcoming events that have a position", () => {
    const { rows } = X.contributorRows(people, idx(), ORIGIN, near);
    expect(rows.find((r) => r.c.id === "far")!.pins).toEqual(["e2"]);
    expect(rows.find((r) => r.c.id === "from-place")!.pins).toEqual(["p1"]);
  });
});

describe("the pieces", () => {
  it("the switch is a tablist of the four kinds with arrow-key movement", () => {
    const onChange = vi.fn();
    const { container, getAllByRole } = render(React.createElement(X.KindSwitch, { value: "all", onChange }));
    expect(container.querySelector("[role='tablist']")).not.toBeNull();
    expect(getAllByRole("tab").map((t) => t.getAttribute("data-kind"))).toEqual(["all", "events", "places", "contributors"]);
    expect(getAllByRole("tab").map((t) => t.getAttribute("aria-selected"))).toEqual(["true", "false", "false", "false"]);
    fireEvent.keyDown(container.querySelector("[role='tablist']")!, { key: "ArrowLeft" });
    expect(onChange).toHaveBeenCalledWith("contributors");
    fireEvent.keyDown(container.querySelector("[role='tablist']")!, { key: "End" });
    expect(onChange).toHaveBeenLastCalledWith("contributors");
  });

  it("the Filter button says what it does, and turns into the X while the choice is open", () => {
    const onClick = vi.fn();
    const closed = render(React.createElement(X.FilterButton, { open: false, onClick }));
    const btn = closed.container.querySelector("button")!;
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(btn.getAttribute("aria-label")).toBeTruthy();
    expect(btn.querySelector("[data-icon='SlidersHorizontal']")).not.toBeNull();
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalled();
    cleanup();
    const open = render(React.createElement(X.FilterButton, { open: true, onClick }));
    expect(open.container.querySelector("button")!.getAttribute("aria-expanded")).toBe("true");
    expect(open.container.querySelector("[data-icon='X']")).not.toBeNull();
  });

  it("the category choice leads with All categories, then the formal category groups, and marks the chosen one", () => {
    const onPick = vi.fn();
    const E = w.MapV2Explore as { GROUPS: string[]; categoryChoices: () => { id: string; name: string }[] };
    const { container } = render(React.createElement(X.FilterRow, { value: "serve", onPick }));
    const chips = Array.from(container.querySelectorAll("[data-mv2='xfilter-chip']"));
    expect(chips.map((c) => c.getAttribute("data-group"))).toEqual(["all", ...E.GROUPS]);
    expect(chips.map((c) => c.getAttribute("aria-pressed"))).toEqual(["false", ...E.GROUPS.map((g) => (g === "serve" ? "true" : "false"))]);
    // the words are the groups' own (the same the map's search bar shows)
    const names = (w.MapV2Strings as { explore: { groups: Record<string, string> } }).explore.groups;
    expect(chips.slice(1).map((c) => c.textContent)).toEqual(E.GROUPS.map((g) => names[g]));
    fireEvent.click(chips[1]);
    expect(onPick).toHaveBeenCalledWith("worship");
    fireEvent.click(chips[2]);
    expect(onPick).toHaveBeenLastCalledWith("");
    fireEvent.click(chips[0]);
    expect(onPick).toHaveBeenLastCalledWith("");
  });

  it("the Filter shows a dot-ready state when a category is chosen", () => {
    const { container } = render(React.createElement(X.FilterButton, { open: false, on: true, onClick: () => {} }));
    expect(container.querySelector("button")!.hasAttribute("data-on")).toBe(true);
  });

  const row = (over: Partial<Row["c"]> = {}, o: Partial<Owner> = {}): Row => ({
    c: { id: "c1", name: "Fixture Fellowship", kind: "ministry", category: "churches-ministries", followerCount: 0, ...over },
    o: { places: 0, placeIds: [], placePts: [], upcoming: 0, upcomingIds: [], past: 0, ...o }, meters: NaN, pins: [],
  });

  it("a Contributor row says what they have, or that they have nothing yet, and never a small follower number", () => {
    const words = (w.MapV2Strings as { explore: unknown }).explore;
    const empty = render(React.createElement(X.ContributorRow, { row: row({ followerCount: 999 }), words, expanded: false, onTap: vi.fn() })).container;
    expect(empty.textContent).toContain("No places or events yet");
    expect(empty.querySelector("[data-mv2='followers']")).toBeNull();
    cleanup();
    const full = render(React.createElement(X.ContributorRow, { row: row({ followerCount: 1250 }, { places: 2, upcoming: 1, past: 3 }), words, expanded: false, onTap: vi.fn() })).container;
    expect(full.textContent).toContain("2 places");
    expect(full.textContent).toContain("1 upcoming event");
    expect(full.textContent).toContain("3 past events");
    expect(full.querySelector("[data-mv2='followers']")?.textContent).toContain("1.2k");
  });

  it("the first tap reports the id; an expanded row says the next tap opens the profile and whether anything is lit", () => {
    const onTap = vi.fn();
    const words = (w.MapV2Strings as { explore: unknown }).explore;
    const r = row({}, { places: 1 });
    r.pins = ["p1"];
    const { container } = render(React.createElement(X.ContributorRow, { row: r, words, expanded: true, onTap }));
    fireEvent.click(container.querySelector("button")!);
    expect(onTap).toHaveBeenCalledWith("c1");
    expect(container.textContent).toContain("lit on the map");
    expect(container.textContent).toContain("Tap again to open the profile");
    cleanup();
    const none = render(React.createElement(X.ContributorRow, { row: row(), words, expanded: true, onTap })).container;
    expect(none.textContent).toContain("Nothing of theirs is on the map");
  });

  it("the moment ring is a quiet static wrapper with words for a screen reader, and absent without a live note", () => {
    const on = render(React.createElement(X.Ring, { on: true }, React.createElement("i", null))).container;
    expect(on.querySelector("[data-mv2='moment-ring'] i")).not.toBeNull();
    expect(on.querySelector("[data-mv2='sr']")?.textContent).toBeTruthy();
    cleanup();
    const off = render(React.createElement(X.Ring, { on: false }, React.createElement("i", null))).container;
    expect(off.querySelector("[data-mv2='moment-ring']")).toBeNull();
    expect(off.querySelector("i")).not.toBeNull();
    const css = read("src/frontend/assets/map-v2.css");
    const rule = css.slice(css.indexOf("[data-mv2='moment-ring'] {"), css.indexOf("}", css.indexOf("[data-mv2='moment-ring'] {")));
    expect(rule).not.toMatch(/animation|transition|@keyframes/);
  });
});

describe("wired into the panel", () => {
  const src = read("src/frontend/app/map-v2-explore.tsx");

  it("the kind switch and the Filter button head the full panel and stay put while it scrolls", () => {
    expect(src).toContain("SWX.KindSwitch");
    expect(src).toContain("SWX.FilterButton");
    expect(src).toContain("'data-mv2': 'xsbar'");
    const css = read("src/frontend/assets/map-v2.css");
    expect(css).toMatch(/\[data-mv2='xsbar'\]\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;/);
  });

  it("the bar sits directly under Where to…, and the panel's Filter is its own feature (no Where to… tiles, no map, no Where to… state)", () => {
    expect(src).toMatch(/\[whereBlock\(\), xsbar\(\), filterNote\(\)\]/);
    const start = src.indexOf("const pickGroup");
    const end = src.indexOf("const listNote");
    const filter = src.slice(start, end);
    expect(filter).not.toMatch(/TILES|shownTiles|chooseTile|setFocus|tileMatches|props\.on(Focus|Section)/);
    const kinds = src.slice(src.indexOf("const kindList"), src.indexOf("const whereBlock"));
    expect(kinds).not.toMatch(/tileMatches|chooseTile|setFocus\(\{ kind: '(tile|sec)'/);
    const sw = read("src/frontend/app/map-v2-switch.tsx");
    expect(sw.slice(sw.indexOf("function FilterRow"), sw.indexOf("function ListRow"))).not.toMatch(/tiles|TILES|tileMatches/);
  });

  it("the map's search bar and the panel's Filter draw the same category list from one component", () => {
    const home = read("src/frontend/app/home.tsx");
    expect(home).toContain("X.GroupChips({ value: group");
    expect(home).not.toMatch(/\(X\.GROUPS \|\| \[\]\)\.map/);
    expect(read("src/frontend/app/map-v2-switch.tsx")).toContain("X.GroupChips({ value: props.value");
    expect(src.match(/function GroupChips/g)).toHaveLength(1);
  });

  it("the Contributors list is never a carousel, and a Contributor is a profile state, not a pin", () => {
    expect(src).toMatch(/'data-mv2': 'xlist-rows'/);
    expect(src).toContain("setFocus({ kind: 'contrib', id: id })");
    expect(src).toContain("props.onGo('profile'");
    const home = read("src/frontend/app/home.tsx");
    expect(home).toContain("contribFocus");
    expect(home).toContain("ownerId");
  });

  it("the new rules use tokens only: no raw colour and no raw px (0 and 1px excepted)", () => {
    const css = read("src/frontend/assets/map-v2.css");
    const part = css.slice(css.indexOf("/* ── 4n. Explore kind switch"));
    const bad = part.split("\n").filter((l) => /#[0-9a-fA-F]{3,8}\b|rgba?\(|\b(?:[2-9]|\d{2,})\d*px\b/.test(l) && !/^\s*\/\*/.test(l));
    expect(bad).toEqual([]);
  });
});
