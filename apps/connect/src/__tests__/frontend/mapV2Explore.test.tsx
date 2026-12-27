/**
 * Map v2 (issue #210): the category groups, the map's rows of cards and the pin carousel
 * (`src/frontend/app/map-v2-explore.tsx`) and the folding nav (`src/frontend/app/map-v2-nav.tsx`). Explore's pull-up is its own file
 * since 2026-12-26: exploreNear.test.tsx.
 *
 * jsdom has no layout, so what is pinned here is the logic and the markup: every category belongs to one group,
 * the row's order and cap (the selected listing always kept), the folding nav's items, targets, inactivity fold, Escape
 * and the unread dot, and the stylesheet and wiring contract. Real touch, scrolling and the map are in e2e/map-v2-nav-explore.spec.ts.
 */
import React from "react";
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserJs } from "./support/browserJs";

type Marker = { id: string; type: string; title: string; category?: string; volunteering?: boolean; lat?: number; lng?: number; kind?: string; ownerName?: string };
type Ranked = { m: Marker; meters: number };
type ExploreApi = {
  GROUPS: string[];
  GROUP_OF: Record<string, string>;
  groupOf: (m: unknown) => string;
  TILES: { id: string; icon: string; word: string; categories: string[]; ideas?: boolean; volunteerPlaces?: boolean }[];
  NO_TILE: string[];
  tileOf: (id: string | null) => { id: string; word: string; categories: string[] } | null;
  tileMatches: (id: string, m: unknown) => boolean;
  tileFor: (m: unknown) => { id: string } | null;
  rank: (origin: { lat: number; lng: number } | null, markers: Marker[], selectedId: string | null, cap?: number, maxMeters?: number) => Ranked[];
  nearbyLimit: (origin: { lat: number; lng: number } | null, user: { lat: number; lng: number } | null, km: number) => number;
};
type NavLib = {
  IDLE_MS: number;
  ITEMS: { id: string; icon: string }[];
  currentOf: (nav: unknown) => string;
  targetOf: (id: string) => [string, Record<string, unknown>] | null;
};

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");
const load = (file: string) => new Function("window", "React", "document", browserJs(read("src/frontend/app/" + file)))(window, React, document);

let X: ExploreApi;
let N: NavLib;
let S: { explore: Record<string, unknown> & { groups: Record<string, string> }; nav: Record<string, unknown> & { items: Record<string, string> } };
const scrollTo = vi.fn();

// Pretoria-ish: one degree of latitude is about 111 km.
const ORIGIN = { lat: -25.75, lng: 28.19 };
const at = (km: number) => ({ lat: ORIGIN.lat + km / 111.2, lng: ORIGIN.lng });
const mk = (id: string, km: number, extra: Partial<Marker> = {}): Marker => ({ id, type: "contributor", title: "Listing " + id, category: "churches-ministries", ...at(km), ...extra });

beforeAll(() => {
  const w = window as unknown as Record<string, unknown>;
  w.Icon = function Icon({ name }: { name: string }) {
    return React.createElement("svg", { "data-icon": name });
  };
  w.UI = { safeUrl: (u: string) => (typeof u === "string" && u.startsWith("https://") ? u : "") };
  ["data.tsx", "map-v2-strings.tsx", "map-v2-card.tsx", "map-v2-row.tsx", "map-v2-nearby.tsx", "map-v2-switch.tsx", "map-v2-explore.tsx", "map-v2-nav.tsx"].forEach(load);
  X = w.MapV2Explore as ExploreApi;
  N = w.MapV2NavLib as NavLib;
  S = w.MapV2Strings as typeof S;
  (HTMLElement.prototype as unknown as { scrollTo: unknown }).scrollTo = scrollTo;
});
afterEach(() => {
  cleanup();
  scrollTo.mockClear();
  vi.useRealTimers();
});

describe("category groups (one muted colour per group, founder 2026-10-26)", () => {
  it("puts every event category, place category and Contributor type in exactly one known group", () => {
    const D = (window as unknown as { DATA: Record<string, { id: string }[]> }).DATA;
    const ids = [...new Set([...D.EVENT_CATEGORIES, ...D.PLACE_CATEGORIES, ...D.CONTRIBUTOR_TYPES].map((c) => c.id))];
    expect(ids.length).toBe(30);
    for (const id of ids) expect(X.GROUPS, id).toContain(X.GROUP_OF[id]);
    expect(Object.keys(X.GROUP_OF).sort()).toEqual([...ids].sort());
  });

  it("knows no group for an unknown or missing category (and never reads the prototype)", () => {
    expect(X.groupOf({ category: "nope" })).toBe("");
    expect(X.groupOf({ category: "constructor" })).toBe("");
    expect(X.groupOf(null)).toBe("");
    expect(X.groupOf({ category: "kids" })).toBe("audiences");
  });
});

describe("Where to… is an activity language: one config of tiles mapped onto existing categories", () => {
  const MAP: Record<string, string[]> = {
    coffee: ["hospitality-cafes"],
    church: ["churches-ministries"],
    worship: ["church-services"],
    pray: ["worship-prayer"],
    gather: ["conferences-summits"],
    market: ["markets-expos"],
    social: ["social-gatherings", "media-broadcasting"],
    bond: ["marriage-family"],
    run: ["sport-recreation", "recreation-sport"],
    learn: ["education-equipping", "education-training"],
    serve: ["outreach-missions", "community-upliftment"],
    heal: ["care-recovery", "health-wellness", "safe-spaces", "retreat-healing", "clinic", "rehab-development"],
    create: ["arts-culture", "arts-creative"],
    shop: ["retail-shopping", "christian-businesses"],
    ideas: [],
  };
  const AUDIENCE = ["mens-community", "womens-community", "youth-students", "kids", "members-only"];
  const tiles = () => S.explore.tiles as Record<string, string>;
  const allSlugs = () => {
    const d = (window as unknown as { DATA: { FILTER_CATEGORIES: { id: string }[] } }).DATA;
    return d.FILTER_CATEGORIES.map((c) => c.id);
  };

  it("has the fifteen tiles in the strip's order, each mapped to existing category slugs", () => {
    expect(X.TILES.map((t) => t.id)).toEqual(Object.keys(MAP));
    const known = new Set(allSlugs());
    for (const t of X.TILES) {
      expect(t.categories, t.id).toEqual(MAP[t.id]);
      for (const c of t.categories) expect(known.has(c), t.id + " " + c).toBe(true);
    }
    expect(X.TILES.find((t) => t.id === "ideas")!.ideas).toBe(true);
  });

  it("puts every category on at most one tile, and none on a second", () => {
    const seen = new Set<string>();
    for (const t of X.TILES) for (const c of t.categories) {
      expect(seen.has(c), c).toBe(false);
      seen.add(c);
    }
  });

  it("gives no tile to who a listing is for: audience words and Members have none, and each is named in NO_TILE", () => {
    expect(X.NO_TILE).toEqual(AUDIENCE);
    const tiled = new Set(X.TILES.flatMap((t) => t.categories));
    for (const c of AUDIENCE) expect(tiled.has(c), c).toBe(false);
    for (const word of Object.values(tiles())) expect(word).not.toMatch(/kids?|famil|\bmen\b|women|members?|youth|students?|contributors?/i);
    for (const id of X.TILES.map((t) => t.id)) expect(["kids", "family", "men", "women", "members", "contributors", "care", "relax", "media", "listen", "dream"]).not.toContain(id);
  });

  it("covers every live category: on a tile, or an audience word that keeps only its Explore filter", () => {
    const tiled = new Set(X.TILES.flatMap((t) => t.categories));
    for (const slug of allSlugs()) expect(tiled.has(slug) || AUDIENCE.includes(slug), slug).toBe(true);
    for (const slug of Object.keys(X.GROUP_OF)) expect(tiled.has(slug) || AUDIENCE.includes(slug), slug).toBe(true);
  });

  it("Serve is outreach and upliftment listings, or any place open to volunteers, and nothing else", () => {
    const openCafe = mk("o", 1, { type: "place", category: "hospitality-cafes", volunteering: true });
    const outreachPlace = mk("op", 1, { type: "place", category: "outreach-missions", volunteering: false });
    const upliftEvent = mk("ue", 1, { type: "event", category: "community-upliftment" });
    const closedCafe = mk("c", 1, { type: "place", category: "hospitality-cafes", volunteering: false });
    const unset = mk("u", 1, { type: "place", category: "churches-ministries" });
    const volunteerEvent = mk("ve", 1, { type: "event", category: "social-gatherings", volunteering: true });
    const serve = X.TILES.find((t) => t.id === "serve")!;
    expect(serve.volunteerPlaces).toBe(true);
    expect(serve.categories).toEqual(["outreach-missions", "community-upliftment"]);
    for (const m of [openCafe, outreachPlace, upliftEvent]) expect(X.tileMatches("serve", m), m.id).toBe(true);
    for (const m of [closedCafe, unset, volunteerEvent]) expect(X.tileMatches("serve", m), m.id).toBe(false);
    expect(X.tileFor(upliftEvent)!.id).toBe("serve");
    expect(X.tileFor(openCafe)!.id).toBe("coffee");
    expect(X.tileFor(closedCafe)!.id).toBe("coffee");
  });

  it("puts Gather on conferences only, Worship on church services only, and family listings on Bond", () => {
    expect(X.tileOf("gather")!.categories).toEqual(["conferences-summits"]);
    expect(X.tileOf("worship")!.categories).toEqual(["church-services"]);
    expect(X.tileFor(mk("conf", 1, { type: "event", category: "conferences-summits" }))!.id).toBe("gather");
    expect(X.tileFor(mk("svc", 1, { type: "event", category: "church-services" }))!.id).toBe("worship");
    expect(X.tileFor(mk("fam", 1, { type: "event", category: "marriage-family" }))!.id).toBe("bond");
    expect(tiles().bond).toBe("Bond");
    expect(tiles().ideas).toBe("Projects");
  });

  it("folds what Listen searched for into Social: there is no Listen tile, and radio and broadcasts are Social", () => {
    expect(X.TILES.map((t) => t.id)).not.toContain("listen");
    expect(tiles()).not.toHaveProperty("listen");
    const radio = mk("radio", 1, { type: "place", category: "media-broadcasting" });
    expect(X.tileMatches("social", radio)).toBe(true);
    expect(X.tileFor(radio)!.id).toBe("social");
    const market = mk("mkt", 1, { type: "event", category: "markets-expos" });
    expect(X.tileFor(market)!.id).toBe("market");
  });

  it("matches a listing by its category, and never an audience listing, a Contributor kind word or an unknown id", () => {
    const cafe = mk("cafe", 1, { type: "place", category: "hospitality-cafes" });
    const clinic = mk("clinic", 1, { category: "clinic" });
    const care = mk("care", 1, { type: "event", category: "care-recovery" });
    const safe = mk("safe", 1, { type: "place", category: "safe-spaces" });
    const kids = mk("kids", 1, { type: "event", category: "kids" });
    expect(X.tileMatches("coffee", cafe)).toBe(true);
    expect(X.tileMatches("coffee", clinic)).toBe(false);
    for (const m of [clinic, care, safe]) expect(X.tileMatches("heal", m), m.id).toBe(true);
    expect(X.tileMatches("serve", care)).toBe(false);
    expect(X.tileFor(care)!.id).toBe("heal");
    expect(X.tileFor(kids)).toBeNull();
    expect(X.tileMatches("ideas", mk("i", 1, { type: "idea" }))).toBe(true);
    expect(X.tileMatches("nope", cafe)).toBe(false);
    expect(X.tileMatches("coffee", null)).toBe(false);
    expect(X.tileMatches("coffee", { category: "constructor" })).toBe(false);
    expect(X.tileOf("coffee")!.categories).toEqual(["hospitality-cafes"]);
    expect(X.tileOf("nope")).toBeNull();
  });

  it("reads each label from the strings file: one short word per tile", () => {
    expect(Object.keys(tiles())).toEqual(Object.keys(MAP));
    for (const t of X.TILES) {
      expect(t.word, t.id).toBe(tiles()[t.id]);
      expect(t.word, t.id).toMatch(/^[A-Z][a-z]+$/);
    }
    expect(tiles().heal).toBe("Heal");
  });
});

describe("the Explore row's order", () => {
  it("is nearest first, ideas and listings without a position left out", () => {
    const rows = X.rank(ORIGIN, [mk("far", 9), mk("near", 1), mk("idea", 0.1, { type: "idea" }), { id: "nowhere", type: "place", title: "Nowhere" }, mk("mid", 4)], null);
    expect(rows.map((r) => r.m.id)).toEqual(["near", "mid", "far"]);
    expect(rows[0].meters).toBeGreaterThan(900);
    expect(rows[0].meters).toBeLessThan(1100);
  });

  it("is capped, and adds the selected listing at the end when it is further than the cap (nothing else moves)", () => {
    const many = Array.from({ length: 30 }, (_, i) => mk("n" + i, i + 1));
    expect(X.rank(ORIGIN, many, null).length).toBe(20);
    const rows = X.rank(ORIGIN, many, "n29", 5);
    expect(rows.map((r) => r.m.id)).toEqual(["n0", "n1", "n2", "n3", "n4", "n29"]);
  });

  it("keeps to the nearby radius when given one, with the selected listing still added at the end (founder, 2026-12-21)", () => {
    const pool = [mk("here", 2), mk("edge", 49), mk("travel", 300), mk("far", 60)];
    expect(X.rank(ORIGIN, pool, null, 12, 50000).map((r) => r.m.id)).toEqual(["here", "edge"]);
    expect(X.rank(ORIGIN, pool, "travel", 12, 50000).map((r) => r.m.id)).toEqual(["here", "edge", "travel"]);
    // no limit: everything, nearest first, as before
    expect(X.rank(ORIGIN, pool, null, 12).map((r) => r.m.id)).toEqual(["here", "edge", "far", "travel"]);
    // nothing in reach: an empty row, never a far one in its place
    expect(X.rank(ORIGIN, [mk("travel", 300)], null, 12, 50000)).toEqual([]);
  });

  it("limits only rows measured from where the person is, not from the middle of the map", () => {
    const user = { lat: ORIGIN.lat, lng: ORIGIN.lng };
    expect(X.nearbyLimit(user, user, 50)).toBe(50000);
    expect(X.nearbyLimit({ ...user }, user, 25)).toBe(25000);
    expect(X.nearbyLimit({ lat: -29, lng: 25 }, user, 50)).toBe(Infinity);
    expect(X.nearbyLimit({ lat: -29, lng: 25 }, null, 50)).toBe(Infinity);
    expect(X.nearbyLimit(null, user, 50)).toBe(Infinity);
  });

  it("falls back to name order when there is no origin yet", () => {
    const rows = X.rank(null, [mk("b", 1, { title: "Beta" }), mk("a", 2, { title: "Alpha" })], null);
    expect(rows.map((r) => r.m.title)).toEqual(["Alpha", "Beta"]);
  });
});

describe("the folding nav", () => {
  let nav: { page: string; params: Record<string, unknown> };
  const go = vi.fn();
  beforeEach(() => {
    nav = { page: "home", params: {} };
    go.mockClear();
    const w = window as unknown as Record<string, unknown>;
    w.useApp = () => ({ nav, go, unreadMsgs: 0, unreadNotifs: 0 });
    w.ProfilePanel = function ProfilePanel({ anchor, extras }: { anchor: string; extras: boolean }) {
      return React.createElement("div", { "data-testid": "menu", "data-anchor": anchor, "data-extras": String(extras) });
    };
  });
  const Nav = () => (window as unknown as { MapV2Nav: React.ComponentType }).MapV2Nav;

  it("maps each screen to its item, and each item to its screen", () => {
    expect(N.currentOf({ page: "home", params: {} })).toBe("home");
    expect(N.currentOf({ page: "home", params: { view: "map" } })).toBe("map");
    expect(N.currentOf({ page: "explore", params: {} })).toBe("explore"); // #210 part 3: the Discover page
    expect(N.currentOf({ page: "messages", params: {} })).toBe("profile");
    expect(N.currentOf({ page: "lets", params: {} })).toBe("profile");
    expect(N.currentOf({ page: "do", params: {} })).toBe("profile");
    expect(N.currentOf({ page: "community", params: {} })).toBe("profile");
    expect(N.currentOf({ page: "profile", params: {} })).toBe("profile");
    expect(N.currentOf({ page: "profile", params: { id: "x" } })).toBe("");
    expect(N.currentOf({ page: "event", params: { id: "x" } })).toBe("");
    expect(N.targetOf("home")).toEqual(["home", {}]);
    expect(N.targetOf("map")).toEqual(["home", { view: "map" }]);
    expect(N.targetOf("explore")).toEqual(["explore", {}]);
    expect(N.targetOf("profile")).toBeNull();
    expect(N.ITEMS.map((i) => i.id)).toEqual(["home", "explore", "map", "profile"]);
  });

  it("folds into one button that opens the bar of four, the current one marked", () => {
    render(React.createElement(Nav()));
    const toggle = screen.getByRole("button", { name: S.nav.open as string });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    const bar = screen.getByRole("navigation", { name: S.nav.label as string });
    const items = bar.querySelectorAll("[data-mv2='nav-item']");
    expect([...items].map((b) => b.textContent)).toEqual(["Home", "Explore", "Map", "Profile"]);
    expect(screen.getByRole("button", { name: "Home" }).getAttribute("aria-current")).toBe("page");
    expect(document.querySelector("[data-mv2='nav-dim']")).toBeTruthy();
  });

  it("goes where each item says, and Profile opens the account menu with Projects, Messages and Alerts", () => {
    render(React.createElement(Nav()));
    fireEvent.click(screen.getByRole("button", { name: S.nav.open as string }));
    fireEvent.click(screen.getByRole("button", { name: "Map" }));
    expect(go).toHaveBeenCalledWith("home", { view: "map" });
    fireEvent.click(screen.getByRole("button", { name: S.nav.open as string }));
    const profile = screen.getByRole("button", { name: "Profile" });
    fireEvent.click(profile);
    expect(profile.getAttribute("aria-expanded")).toBe("true");
    const menu = screen.getByTestId("menu");
    expect(menu.getAttribute("data-anchor")).toBe("nav");
    expect(menu.getAttribute("data-extras")).toBe("true");
  });

  it("folds back after a while untouched, on Escape, and on a tap on the dimmed map", () => {
    vi.useFakeTimers();
    render(React.createElement(Nav()));
    fireEvent.click(screen.getByRole("button", { name: S.nav.open as string }));
    act(() => { vi.advanceTimersByTime(N.IDLE_MS - 100); });
    expect(screen.queryByRole("navigation")).toBeTruthy();
    // a touch inside starts the count again
    fireEvent.pointerDown(screen.getByRole("button", { name: "Explore" }));
    act(() => { vi.advanceTimersByTime(N.IDLE_MS - 100); });
    expect(screen.queryByRole("navigation")).toBeTruthy();
    act(() => { vi.advanceTimersByTime(200); });
    expect(screen.queryByRole("navigation")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: S.nav.open as string }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("navigation")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: S.nav.open as string }));
    fireEvent.click(document.querySelector("[data-mv2='nav-dim']")!);
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("says when something is unread, with a dot and in the button's name", () => {
    (window as unknown as Record<string, unknown>).useApp = () => ({ nav, go, unreadMsgs: 2, unreadNotifs: 1 });
    render(React.createElement(Nav()));
    const toggle = screen.getByRole("button", { name: S.nav.openUnread as string });
    expect(toggle.querySelector("[data-mv2='nav-dot']")).toBeTruthy();
  });
});

describe("the stylesheet and the wiring", () => {
  const css = read("src/frontend/assets/map-v2.css");
  const light = css.slice(css.indexOf(":root {"), css.indexOf("[data-theme='dark'] {"));
  const dark = css.slice(css.indexOf("[data-theme='dark'] {"), css.indexOf("/* ── 3. Reduced motion"));

  it("draws the phone's nav as the fade bar (founder, 2026-12-21): full width, --theme-base glass that feathers into the map", () => {
    const phone = css.slice(css.indexOf("@media (max-width: 47.9375rem) {\n  [data-mv2='explore-dock']"));
    const bar = phone.slice(phone.indexOf("/* The fade bar"), phone.indexOf("/* Phone pull-up"));
    expect(bar).toContain("width: 100%;");
    expect(bar).toContain("border-radius: 0;");
    expect(bar).toMatch(/color-mix\(in srgb, var\(--theme-base\) var\(--fade-bar-solid\), transparent\)/);
    expect(bar).toContain("mask-image: linear-gradient(to top, black var(--fade-bar-mask), transparent 100%);");
    // the mask sits on a layer under the buttons, never on the nav itself: the Do menu opens above the bar (a masked nav
    // hid it, and the map took its taps)
    const own = bar.slice(bar.indexOf("[data-mv2='explore-dock'] {"), bar.indexOf("[data-mv2='explore-dock']::before {"));
    expect(own).not.toMatch(/mask-image/);
    // only the buttons and the Do menu take taps: the rest of the full-width band lets them through
    expect(own).toContain("pointer-events: none;");
    expect(bar).toContain("[data-mv2='explore-dock'] > * {\n    pointer-events: auto;");
    expect(bar).toMatch(/\[data-mv2='explore-dock'\]::before \{[^}]*pointer-events: none;[^}]*z-index: var\(--z-under\);|\[data-mv2='explore-dock'\]::before \{[^}]*z-index: var\(--z-under\);[^}]*pointer-events: none;/);
    // it keeps the pill's height, so it rides exactly where the pill rode
    expect(bar).not.toMatch(/height:/);
    // over Explore's pull-up the drawing's own fade stands in for the band, so the two never darken each other
    expect(read("src/frontend/assets/explore.css")).toMatch(/:is\(\[data-mode='low'\],\[data-mode='up'\]\) \[data-mv2='explore-dock'\]::before\{display:none\}/);
  });

  it("defines one colour token per group in both looks, and a rule that hands it to [data-cat]", () => {
    for (const g of X.GROUPS) {
      expect(light, g).toMatch(new RegExp(`--cat-${g}: #[0-9a-f]{6};`));
      expect(dark, g).toMatch(new RegExp(`--cat-${g}: #[0-9a-f]{6};`));
      expect(css).toContain(`[data-cat='${g}'] {\n  --cat-c: var(--cat-${g});`);
    }
  });

  it("keeps every nav, pill and Explore control at least a thumb's size", () => {
    // every regex character of the selector is escaped (brackets alone is an incomplete escape: CodeQL js/incomplete-sanitization)
    const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    for (const sel of ["[data-mv2='home-search']"]) {
      expect(css).toMatch(new RegExp(escapeRe(sel) + " \\{[^}]*min-height: var\\(--hit\\)"));
    }
    expect(css).toMatch(/\[data-mv2='cat'\] \{[^}]*min-height: var\(--hit\)/);
    expect(read("src/frontend/assets/explore.css")).toMatch(/\.ex-grab\{[^}]*width:100%;height:28px/);
    expect(css).toMatch(/\[data-mv2='nav-toggle'\] \{[^}]*width: var\(--nav-btn\);[^}]*height: var\(--nav-btn\);/);
    expect(css).toMatch(/\[data-mv2='nav-item'\] \{[^}]*min-width: var\(--nav-btn\);[^}]*min-height: var\(--nav-btn\);/);
    expect(css).toMatch(/\[data-mv2='nav-close'\] \{[^}]*width: var\(--hit\);[^}]*height: var\(--hit\);/);
    expect(light).toMatch(/--nav-btn: 56px;/);
  });

  it("hides only zoom and locate on the home screen while the panel is up (the Online globe is a feature and stays), and brings them back when it is lowered", () => {
    expect(css).toMatch(/\[data-mv2='home'\]\[data-narrow\]:not\(\[data-clean\]\):not\(\[data-explore-min\]\) \.maplibregl-ctrl-group:has\(\.maplibregl-ctrl-zoom-in, \.maplibregl-ctrl-geolocate\) \{[^}]*visibility: hidden;[^}]*pointer-events: none;/);
    // never a rule that hides every control group (the globe is one), and the clean map and the lowered panel are never matched
    expect(css).not.toMatch(/\[data-mv2='home'\][^{]*\.maplibregl-ctrl-group \{[^}]*visibility: hidden/);
    expect(css).toMatch(/--ctrl-btn: 36px;/);
  });

  it("keeps every Explore card one height, distance line or not (a refill never shifts the map's controls)", () => {
    expect(css).toMatch(/\[data-mv2='explore-card'\] \[data-mv2='row-title'\] \{\s*min-height: calc\(var\(--lh-2\) \* 2\);/);
    expect(css).toMatch(/\[data-mv2='explore-card'\] \[data-mv2='card-copy'\] \{\s*min-height: calc\(var\(--lh-1\) \* 2 \+ var\(--lh-2\) \* 2 \+ var\(--space-2\) \* 2\);/);
  });

  it("animates the nav from the duration tokens only (reduced motion makes it instant)", () => {
    expect(css).toMatch(/\[data-mv2='nav-bar'\] \{[^}]*animation: mv2-nav-in var\(--dur-base\)/);
    expect(css).toMatch(/\[data-mv2='nav-dim'\] \{[^}]*animation: mv2-fade-in var\(--dur-base\)/);
  });

  it("registers both modules after the sheet and before the home screen, in the page and in the build", () => {
    const html = read("src/frontend/index.html");
    const build = read("scripts/build-frontend.js");
    for (const [f, v] of [["map-v2-explore.tsx", "20261224h"], ["map-v2-nav.tsx", "20261227m"]]) {
      expect(html).toContain(`src="app/${f}?v=${v}"`);
      expect(html.indexOf("app/map-v2-sheet.tsx")).toBeLessThan(html.indexOf("app/" + f));
      expect(html.indexOf("app/" + f)).toBeLessThan(html.indexOf("app/home.tsx"));
      expect(build.indexOf("'map-v2-sheet.tsx'")).toBeLessThan(build.indexOf(`'${f}'`));
      expect(build.indexOf(`'${f}'`)).toBeLessThan(build.indexOf("'home.tsx'"));
    }
    expect(read("src/frontend/app/map-v2-lib.tsx")).toContain("/assets/map-v2.css?v=20261227m");
    const sheetCss = read("src/frontend/assets/map-v2.css");
    // raised: body scrolls; every child restates pan-y (overflow ends the chain)
    expect(sheetCss).toMatch(
      /\[data-mv2='pinpeek'\]\[data-raised\] \[data-mv2='pinpeek-body'\] \{[\s\S]*?overflow-y: auto;[\s\S]*?touch-action: var\(--pp-ta\);/,
    );
    expect(sheetCss).toMatch(
      /\[data-mv2='pinpeek'\]\[data-raised\] \[data-mv2='pinpeek-body'\] \*[\s\S]*?touch-action: var\(--pp-ta\);/,
    );
    // open, the panel's own values: the body pans down, rows both ways. At rest a vertical swipe belongs to the panel.
    expect(sheetCss).toMatch(/\[data-mv2='pinpeek'\]\[data-raised\] \{[^}]*--pp-ta: pan-y;\s*--pp-ta-row: pan-x pan-y;/);
    expect(sheetCss).toMatch(/\[data-mv2='pinpeek'\]\[data-raised\]\[data-rest\] \{[^}]*--pp-ta: pan-x;\s*--pp-ta-row: pan-x;[^}]*var\(--pp-rest\)/);
    // rows use pan-x pan-y (same as a full sheet): pan-x alone ∩ body's pan-y = none and kills vertical swipe
    expect(sheetCss).toMatch(
      /\[data-mv2='sheet'\]\[data-inline\] \[data-mv2='scroller'\],\s*\[data-mv2='sheet'\]\[data-inline\] \[data-mv2='scroller'\]\[data-top\] \{[\s\S]*?--mv2-ta-row: var\(--pp-ta-row\);/,
    );
    expect(sheetCss).toMatch(
      /\[data-mv2='pinpeek'\]\[data-raised\] \[data-mv2='pinpeek-body'\] \[data-mv2='xrow'\][\s\S]*?touch-action: var\(--pp-ta-row\);/,
    );
    const home = read("src/frontend/app/home.tsx");
    expect(home).toContain("X.tileMatches(tile, m)");
    expect(home).toContain("onSeeAll: () => app.go('explore')");
    // the old floating plus button is gone for good (founder, 2026-12-23): it glowed behind the nav on every other screen
    expect(read("src/frontend/app/shell.tsx")).not.toMatch(/CreateFab|SHOW_CREATE_ON_MAP/);
  });

  it("one nav per width: the rail on a wide screen, the floating crown and nav on a phone, and no bottom bar", () => {
    const shell = read("src/frontend/app/shell.tsx");
    expect(shell).toContain("wide ? React.createElement(AppRail) : React.createElement(PhoneChrome)");
    expect(shell).toContain("new Event('cc-crown-home')");
    expect(shell).not.toContain("BottomNav");
    const home = read("src/frontend/app/home.tsx");
    expect(home).toContain("window.addEventListener('cc-crown-home', home)");
    expect(read("src/frontend/app/explore-near.tsx")).toContain("window.addEventListener('cc-crown-home', rest)");
  });
});

describe("the map home's levels (founder, 2026-11-18): the pin carousel and the crown", () => {
  type PeekApi = {
    peekOrder: (target: Marker | null, markers: Marker[], visible: string[] | null, cap?: number) => Marker[];
    nearestIndex: (centres: number[], mid: number) => number;
    PinCarousel: React.ComponentType<Record<string, unknown>>;
  };
  const Y = () => X as unknown as PeekApi;
  const PK = () => (S.explore as unknown as { peek: Record<string, unknown> & { count: (i: number, n: number) => string; details: (n: string) => string } }).peek;
  const pins = [
    mk("a", 0, { type: "place", title: "Alpha", category: "hospitality-cafes" }),
    mk("b", 2, { type: "event", title: "Bravo", category: "kids" }),
    mk("c", 1, { type: "place", title: "Charlie", category: "retail-shopping" }),
    mk("d", 5, { type: "place", title: "Delta", category: "kids" }),
    mk("i", 0.5, { type: "idea", title: "An idea" }),
  ];

  it("prefers building, then street, then suburb for place meta; event date only", () => {
    const api = Y() as PeekApi & {
      placeWhereLine: (a?: string, l?: string) => string;
      eventDateLine: (m: Marker, rec?: Record<string, unknown>) => string;
    };
    expect(api.placeWhereLine("Brooklyn Mall, Fehrsen Street, Brooklyn, Pretoria")).toBe("Brooklyn Mall");
    expect(api.placeWhereLine("587 Rooihuiskraal Road, Garsfontein, Pretoria")).toBe("587 Rooihuiskraal Road");
    expect(api.placeWhereLine("Garsfontein, Pretoria")).toBe("Garsfontein");
    expect(api.placeWhereLine("Hatfield")).toBe("Hatfield");
    expect(api.eventDateLine({ id: "e1", type: "event", title: "Gathering", startsAt: "2026-11-22T09:00:00Z" } as Marker))
      .toMatch(/22\s+Nov\s+2026/);
  });

  it("orders the carousel with the tapped pin centred among nearest neighbours (left/right), ideas never", () => {
    const b = pins.find((m) => m.id === "b")!;
    // nearest alternate right then left: b, then c (right), a (left), d (right) → [a, b, c, d]
    expect(Y().peekOrder(b, pins, null).map((m) => m.id)).toEqual(["a", "b", "c", "d"]);
    // only the pins in the given set (the tapped one is always included)
    expect(Y().peekOrder(b, pins, ["a", "d"]).map((m) => m.id)).toEqual(["d", "b", "a"]);
    // capped, the cap counting the tapped pin
    expect(Y().peekOrder(b, pins, null, 2).map((m) => m.id)).toEqual(["b", "c"]);
    expect(Y().peekOrder(null, pins, null)).toEqual([]);
  });

  it("knows which card a swipe settled on: the one whose middle is nearest the row's middle", () => {
    expect(Y().nearestIndex([74, 234, 394], 240)).toBe(1);
    expect(Y().nearestIndex([74, 234, 394], 0)).toBe(0);
    expect(Y().nearestIndex([74, 234, 394], 9999)).toBe(2);
    expect(Y().nearestIndex([], 10)).toBe(-1);
  });

  function carousel(props: Record<string, unknown> = {}) {
    const calls = { onIndex: vi.fn(), onRaise: vi.fn(), onDive: vi.fn(), onBack: vi.fn(), onClose: vi.fn() };
    const items = [pins[0], pins[2], pins[1]];
    const r = render(React.createElement(Y().PinCarousel, {
      items, index: 0, raised: false, origin: ORIGIN, distWords: S.explore, sources: { places: [], events: [], contributors: [] },
      details: (m: Marker) => React.createElement("p", { "data-testid": "details" }, "About " + m.title),
      ...calls, ...props,
    }));
    return { calls, items, ...r };
  }
  const cardsIn = () => [...document.querySelectorAll<HTMLElement>("[data-mv2='pinpeek'] [data-mv2='xcard']")];

  it("draws the Explore row's own cards, the chosen one with a details cue, and no counter", () => {
    carousel();
    expect(document.querySelector("[data-mv2='pinpeek-body']")).toBeTruthy();
    const cards = cardsIn();
    expect(cards.map((c) => c.getAttribute("data-explore-id"))).toEqual(["a", "c", "b"]);
    expect(cards[0].hasAttribute("data-selected")).toBe(true);
    expect(cards[0].getAttribute("aria-current")).toBe("true");
    expect(cards[0].querySelector("[data-mv2='xcard-cue']")).toBeTruthy();
    expect(cards[0].textContent).toContain((PK().detailsCue || PK().detailsBadge) as string);
    expect(cards[1].hasAttribute("data-selected")).toBe(false);
    expect(screen.getByRole("status").textContent).toContain("Alpha");
    expect(screen.getByRole("status").textContent).not.toMatch(/\d+\s*(of|\/)\s*\d+/);
    // wrap: both arrows stay available at either end
    expect(screen.getByRole("button", { name: PK().prev as string })).toBeTruthy();
    expect(screen.getByRole("button", { name: PK().next as string })).toBeTruthy();
    // lowered: no details, no Back
    expect(screen.queryByTestId("details")).toBeNull();
    expect(screen.queryByRole("button", { name: PK().back as string })).toBeNull();
  });

  it("an arrow or a neighbour's tap chooses that card; the chosen card's tap raises the panel; arrows wrap", () => {
    const { calls, rerender, items } = carousel({ index: 1 });
    const base = {
      items, raised: false, origin: ORIGIN, distWords: S.explore, sources: { places: [], events: [], contributors: [] },
      details: (m: Marker) => React.createElement("p", { "data-testid": "details" }, "About " + m.title),
      ...calls,
    };
    fireEvent.click(screen.getByRole("button", { name: PK().next as string }));
    expect(calls.onIndex).toHaveBeenLastCalledWith(2);
    fireEvent.click(screen.getByRole("button", { name: PK().prev as string }));
    expect(calls.onIndex).toHaveBeenLastCalledWith(0);
    // wrap from the last card back to the first
    rerender(React.createElement(Y().PinCarousel, { ...base, index: 2 }));
    fireEvent.click(screen.getByRole("button", { name: PK().next as string }));
    expect(calls.onIndex).toHaveBeenLastCalledWith(0);
    // wrap from the first card to the last
    rerender(React.createElement(Y().PinCarousel, { ...base, index: 0 }));
    fireEvent.click(screen.getByRole("button", { name: PK().prev as string }));
    expect(calls.onIndex).toHaveBeenLastCalledWith(2);
    rerender(React.createElement(Y().PinCarousel, { ...base, index: 1 }));
    fireEvent.click(cardsIn()[2]);
    expect(calls.onIndex).toHaveBeenLastCalledWith(2);
    expect(calls.onRaise).not.toHaveBeenCalled();
    fireEvent.click(cardsIn()[1]);
    expect(calls.onRaise).toHaveBeenCalledTimes(1);
    // Close goes home from any level
    fireEvent.click(screen.getByRole("button", { name: PK().close as string }));
    expect(calls.onClose).toHaveBeenCalledTimes(1);
  });

  it("raised: the chosen card's details sit below the cards, with Back and Close in the bar; Escape steps back", () => {
    const { calls } = carousel({ index: 1, raised: true });
    expect(document.querySelector("[data-mv2='pinpeek']")!.hasAttribute("data-raised")).toBe(true);
    expect(screen.getByTestId("details").textContent).toBe("About Charlie");
    expect(screen.getByRole("region", { name: PK().details("Charlie") })).toBeTruthy();
    // the details come after the cards
    const row = document.querySelector("[data-row='peek']")!;
    expect(row.compareDocumentPosition(screen.getByTestId("details")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // the chosen card no longer shows the details cue: it already opened
    expect(cardsIn()[1].querySelector("[data-mv2='xcard-cue']")).toBeNull();
    fireEvent.click(cardsIn()[1]);
    expect(calls.onRaise).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: PK().back as string }));
    expect(calls.onBack).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(calls.onBack).toHaveBeenCalledTimes(2);
  });

  it("back down from the details with the keyboard: focus returns to the card they were opened from", () => {
    const details = () => React.createElement("button", { type: "button" }, "In the details");
    const { calls, rerender } = carousel({ index: 1, raised: true, details });
    const lowered = { items: pins, index: 1, ...calls, details, sources: {} };
    screen.getByRole("button", { name: "In the details" }).focus();
    rerender(React.createElement(Y().PinCarousel, lowered));
    expect(document.activeElement).toBe(cardsIn()[1]);
    // with the keyboard elsewhere, nothing takes it
    (document.activeElement as HTMLElement).blur();
    rerender(React.createElement(Y().PinCarousel, { ...lowered, raised: true }));
    rerender(React.createElement(Y().PinCarousel, lowered));
    expect(document.activeElement).toBe(document.body);
  });

  it("leaves Escape to a full sheet open over it (hidden), and gives focus back when it closes with focus inside", () => {
    const returnFocus = vi.fn();
    const { calls, rerender, unmount } = carousel({ hidden: true, returnFocus });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(calls.onBack).not.toHaveBeenCalled();
    rerender(React.createElement(Y().PinCarousel, {
      items: [pins[0]], index: 0, ...calls, returnFocus, sources: {}, focusCard: 1,
    }));
    // a pin chosen from the keyboard: focus goes into the cards
    expect(document.activeElement && document.activeElement.getAttribute("data-explore-id")).toBe("a");
    unmount();
    expect(returnFocus).toHaveBeenCalledTimes(1);
    expect(returnFocus).toHaveBeenCalledWith("a");
  });

  it("a pull up on the handle or a card raises; a handle tap or pull down steps back (founder, 2026-11-23)", () => {
    const { calls, unmount } = carousel();
    const panel = document.querySelector("[data-mv2='pinpeek']")!;
    const handle = document.querySelector("[data-mv2='handle']")!;
    const card = cardsIn()[0];
    // a short pointer press on the handle steps down (option B); it does not raise
    fireEvent.pointerDown(handle, { clientX: 100, clientY: 400, pointerId: 1, pointerType: "touch" });
    fireEvent.pointerUp(panel, { clientX: 100, clientY: 402, pointerId: 1, pointerType: "touch" });
    expect(calls.onBack).toHaveBeenCalledTimes(1);
    expect(calls.onRaise).not.toHaveBeenCalled();
    // A finger on the cards is read from touch events (founder, 2026-11-25): the row's native scrolling cancels pointer drags.
    const finger = (el: Element, pts: [number, number][]) => {
      fireEvent.touchStart(el, { touches: [{ clientX: pts[0][0], clientY: pts[0][1] }] });
      pts.slice(1).forEach(([x, y]) => fireEvent.touchMove(el, { touches: [{ clientX: x, clientY: y }] }));
      fireEvent.touchEnd(el, { touches: [] });
    };
    // a short press on a card is not a step-down (cards keep their tap-to-raise)
    finger(card, [[100, 400], [100, 402]]);
    expect(calls.onBack).toHaveBeenCalledTimes(1);
    // a vertical card pull raises (restored after handle-only was too tight)
    finger(card, [[100, 400], [104, 360], [104, 330]]);
    expect(calls.onRaise).toHaveBeenCalledTimes(1);
    // a sideways move on a card does not raise (the row keeps pan-x)
    finger(card, [[100, 400], [160, 404], [220, 408]]);
    expect(calls.onRaise).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(handle, { clientX: 100, clientY: 400, pointerId: 5, pointerType: "touch" });
    fireEvent.pointerMove(panel, { clientX: 104, clientY: 360, pointerId: 5, pointerType: "touch" });
    fireEvent.pointerUp(panel, { clientX: 104, clientY: 330, pointerId: 5, pointerType: "touch" });
    expect(calls.onRaise).toHaveBeenCalledTimes(2);
    fireEvent.pointerDown(handle, { clientX: 100, clientY: 300, pointerId: 6, pointerType: "touch" });
    fireEvent.pointerMove(panel, { clientX: 100, clientY: 340, pointerId: 6, pointerType: "touch" });
    fireEvent.pointerUp(panel, { clientX: 100, clientY: 380, pointerId: 6, pointerType: "touch" });
    expect(calls.onBack).toHaveBeenCalledTimes(2);
    // Preview body/cards: swipe down also closes (not handle-only) — founder, 2026-11-23.
    finger(card, [[100, 300], [100, 360], [100, 420]]);
    expect(calls.onBack).toHaveBeenCalledTimes(3);
    unmount();
  });

  it("raised: body at scroll-top downward lowers; scrolled body keeps pan-y; bar still steps back", () => {
    const { calls, unmount } = carousel({ raised: true });
    const panel = document.querySelector("[data-mv2='pinpeek']")!;
    const bodyEl = document.querySelector("[data-mv2='pinpeek-body']") as HTMLElement;
    const details = screen.getByTestId("details");
    const bar = document.querySelector("[data-mv2='pinpeek-bar']")!;
    // A finger on the details is read from touch events (founder, 2026-11-25): native scrolling cancels pointer drags.
    // scrolled: content owns the swipe
    Object.defineProperty(bodyEl, "scrollTop", { configurable: true, get: () => 40 });
    fireEvent.touchStart(details, { touches: [{ clientX: 100, clientY: 300 }] });
    fireEvent.touchMove(details, { touches: [{ clientX: 100, clientY: 360 }] });
    fireEvent.touchEnd(details, { touches: [] });
    expect(calls.onBack).not.toHaveBeenCalled();
    // Fresh gesture at scroll-top + down → lower (founder, 2026-11-23). Follows the finger, snaps on release.
    Object.defineProperty(bodyEl, "scrollTop", { configurable: true, get: () => 0 });
    fireEvent.touchStart(details, { touches: [{ clientX: 100, clientY: 300 }] });
    fireEvent.touchMove(details, { touches: [{ clientX: 100, clientY: 360 }] });
    expect((panel as HTMLElement).style.transform).toMatch(/translateY/);
    fireEvent.touchMove(details, { touches: [{ clientX: 100, clientY: 400 }] });
    fireEvent.touchEnd(details, { touches: [] });
    expect(calls.onBack).toHaveBeenCalledTimes(1);
    expect((panel as HTMLElement).style.transform).toBe("");
    fireEvent.pointerDown(bar, { clientX: 100, clientY: 80, pointerId: 3, pointerType: "touch" });
    fireEvent.pointerMove(panel, { clientX: 100, clientY: 140, pointerId: 3, pointerType: "touch" });
    fireEvent.pointerUp(panel, { clientX: 100, clientY: 180, pointerId: 3, pointerType: "touch" });
    expect(calls.onBack).toHaveBeenCalledTimes(2);
    unmount();
  });

  it("raised: a tap on the chosen card stays on the same panel (no dive / alternate sheet)", () => {
    const { calls, unmount } = carousel({ raised: true });
    fireEvent.click(cardsIn()[0]);
    expect(calls.onDive).not.toHaveBeenCalled();
    expect(calls.onRaise).not.toHaveBeenCalled();
    unmount();
  });

  it("wires the levels into the map screen: one history entry per level, the chips row, and the inline details", () => {
    const home = read("src/frontend/app/home.tsx");
    expect(home).toContain("useBackGuard(searchOpen,");
    expect(home).toContain("useBackGuard(!!peek, closePeek)");
    expect(home).toContain("useBackGuard(!!(peek && peek.raised), lowerPeek)");
    expect(home).toContain("React.createElement(X.PinCarousel");
    expect(home).toContain("React.createElement(window.ListingPullUp.PullUp, {");
    expect(home).toContain("useBackGuard(!!(peek && peek.from), lowerPeek)");
    expect(home).toContain("'aria-label': XS.chipsLabel");
    expect(home).toContain("centreOnScreen");
    expect(home).not.toContain("zoomCloser");
    expect(home).toContain("lift: false");
    expect(home).toMatch(/if \(zNow <= TOWN_ZOOM\) return;/);
    expect(home).not.toMatch(/survey\([^)]*band:\s*true/);
    expect(read("src/frontend/app/map.tsx")).toContain("centreOnScreen(id)");
    const css = read("src/frontend/assets/map-v2.css");
    // the chips: one row that scrolls sideways (no column), and the carousel moves by transform only
    expect(css).toMatch(/\[data-mv2='home-filters-wrap'\]/);
    const chips = css.slice(css.search(/^\[data-mv2='home-filters'\] \{/m));
    expect(chips.slice(0, chips.indexOf("}"))).toMatch(/flex-direction: row;[\s\S]*overflow-x: auto;/);
    expect(home).toContain("stripSignal");
    expect(home).toContain("closeSearch");
    expect(css).toMatch(/\[data-mv2='pinpeek'\] \{[^}]*transform: translateY\(calc\(100% - var\(--pp-peek\)\)\);/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\[data-mv2='pinpeek'\] \{\s*transition: none;\s*animation: none;/);
    // pinpeek handle must not inherit sheet handle's width:100% (that covered Close/Back)
    expect(css).toMatch(
      /\[data-mv2='pinpeek-bar'\] \[data-mv2='handle'\] \{[^}]*width: auto;/,
    );
    // raised peek: explore-host under pinpeek
    expect(css).toContain(
      ":has([data-mv2='pinpeek'][data-raised]:not([hidden])) [data-mv2='explore-host']",
    );
    const store = read("src/frontend/app/store.tsx");
    // closing several levels at once takes all their entries off in ONE step
    expect(store).toContain("window.history.go(-k)");
  });
});

describe("Where to… and the category carousels draw only what the pool holds (founder, 2026-12-16)", () => {
  const markers = [mk("one", 1, { type: "place", title: "First church" }), mk("two", 3, { title: "Second café", category: "hospitality-cafes", type: "place" }), mk("three", 6, { title: "Third", type: "event", category: "care-recovery" })];

  it("orders the rows from one constant: Near & now, Weekend, 3 categories, New on Connect, 3, Online, 3, More nearby, the rest", () => {
    const api = X as unknown as { PANEL_ORDER: (string | number)[]; orderRows: (cats: string[]) => string[] };
    expect(api.PANEL_ORDER).toEqual(["around", "weekend", 3, "fresh", 3, "online", 3, "more", "rest"]);
    const cats = Array.from({ length: 12 }, (_, i) => "cat-" + i);
    expect(api.orderRows(cats)).toEqual([
      "around", "weekend", "cat-0", "cat-1", "cat-2", "fresh", "cat-3", "cat-4", "cat-5", "online", "cat-6", "cat-7", "cat-8", "more",
      "cat-9", "cat-10", "cat-11",
    ]);
    expect(api.orderRows(["cat-a"])).toEqual(["around", "weekend", "cat-a", "fresh", "online", "more"]);
    expect(api.orderRows([])).toEqual(["around", "weekend", "fresh", "online", "more"]);
  });

  it("counts a category once per listing and never counts an empty one", () => {
    const api = X as unknown as { tileCounts: (pool: Marker[]) => Record<string, number> };
    const c = api.tileCounts(markers);
    expect(c.coffee).toBe(1);
    expect(c.church).toBe(1);
    expect(c.heal).toBe(1);
    expect(c.pray).toBe(0);
    expect(c.social).toBe(0);
    expect(Object.values(c).reduce((a, b) => a + b, 0)).toBe(3);
  });
});
