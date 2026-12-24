/**
 * Map v2 navigation refresh (issue #210): the category groups and pills, the Explore row
 * (`src/frontend/app/map-v2-explore.jsx`) and the folding nav (`src/frontend/app/map-v2-nav.jsx`). The Explore panel also
 * holds the category list and the lowering handle (founder, 2026-10-30).
 *
 * jsdom has no layout, so what is pinned here is the logic and the markup: every category belongs to one group,
 * the pills' tests, the row's order and cap (the selected listing always kept), the gold outline and its words,
 * card and See all taps, the folding nav's items, targets, inactivity fold, Escape and the unread dot, and the
 * stylesheet and wiring contract. Real touch, scrolling and the map are in e2e/map-v2-nav-explore.spec.ts.
 */
import React from "react";
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import type { Mock } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Marker = { id: string; type: string; title: string; category?: string; volunteering?: boolean; lat?: number; lng?: number; kind?: string; ownerName?: string };
type Ranked = { m: Marker; meters: number };
type ExploreApi = {
  ROW_CAP: number;
  GROUPS: string[];
  GROUP_OF: Record<string, string>;
  PILLS: { id: string; group?: boolean; icon?: string }[];
  groupOf: (m: unknown) => string;
  TILES: { id: string; icon: string; word: string; categories: string[]; ideas?: boolean; volunteerPlaces?: boolean }[];
  NO_TILE: string[];
  tileOf: (id: string | null) => { id: string; word: string; categories: string[] } | null;
  tileMatches: (id: string, m: unknown) => boolean;
  tileFor: (m: unknown) => { id: string } | null;
  pillMatches: (pill: string, m: unknown) => boolean;
  rank: (origin: { lat: number; lng: number } | null, markers: Marker[], selectedId: string | null, cap?: number, maxMeters?: number) => Ranked[];
  nearbyLimit: (origin: { lat: number; lng: number } | null, user: { lat: number; lng: number } | null, km: number) => number;
  Pills: React.ComponentType<{ value: string; onChange: (id: string) => void; ideas: boolean; onIdeas: () => void }>;
  Categories: React.ComponentType<{ value: string; ideas: boolean; onPick: (id: string) => void; onIdeas: () => void }>;
  Explore: React.ComponentType<Record<string, unknown>>;
};
type NavLib = {
  IDLE_MS: number;
  ITEMS: { id: string; icon: string }[];
  currentOf: (nav: unknown) => string;
  targetOf: (id: string) => [string, Record<string, unknown>] | null;
};

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");
const load = (file: string) => new Function("window", "React", "document", read("src/frontend/app/" + file))(window, React, document);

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
  ["data.jsx", "map-v2-strings.jsx", "map-v2-card.jsx", "map-v2-row.jsx", "map-v2-nearby.jsx", "map-v2-switch.jsx", "map-v2-explore.jsx", "map-v2-nav.jsx"].forEach(load);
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

  it("filters by pill: All passes all, Events is a type, the rest are groups", () => {
    const church = mk("a", 1);
    const event = mk("b", 1, { type: "event", category: "markets-expos" });
    expect(X.pillMatches("all", church)).toBe(true);
    expect(X.pillMatches("", church)).toBe(true);
    expect(X.pillMatches("events", event)).toBe(true);
    expect(X.pillMatches("events", church)).toBe(false);
    expect(X.pillMatches("worship", church)).toBe(true);
    expect(X.pillMatches("culture", event)).toBe(true);
    expect(X.pillMatches("business", church)).toBe(false);
  });

  it("has one short pill row in the agreed order, with words for each and for Ideas", () => {
    expect(X.PILLS.map((p) => p.id)).toEqual(["all", "worship", "events", "business", "serve", "culture", "learn", "audiences"]);
    for (const id of [...X.PILLS.map((p) => p.id), "ideas"]) expect(S.explore.groups[id], id).toBeTruthy();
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
    expect(X.rank(ORIGIN, many, null).length).toBe(X.ROW_CAP);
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

describe("Pills", () => {
  it("are one labelled group of buttons, the chosen one pressed, each group pill with its colour dot", () => {
    const onChange = vi.fn();
    const onIdeas = vi.fn();
    render(React.createElement(X.Pills, { value: "worship", onChange, ideas: false, onIdeas }));
    const group = screen.getByRole("group", { name: S.explore.pillsLabel as string });
    expect(group).toBeTruthy();
    const worship = screen.getByRole("button", { name: S.explore.groups.worship });
    expect(worship.getAttribute("aria-pressed")).toBe("true");
    expect(worship.querySelector("[data-cat='worship']")).toBeTruthy();
    expect(screen.getByRole("button", { name: S.explore.groups.all }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: S.explore.groups.events }));
    expect(onChange).toHaveBeenCalledWith("events");
    fireEvent.click(screen.getByRole("button", { name: S.explore.groups.ideas }));
    expect(onIdeas).toHaveBeenCalled();
  });
});

describe("Explore panel (founder, 2026-11-17: rest, strip, focus, open)", () => {
  const view = { centre: ORIGIN, user: null as null | { lat: number; lng: number } };
  const apiRef = { current: { view: () => view, onView: () => () => {} } };
  const markers = [mk("one", 1, { title: "First church" }), mk("two", 3, { title: "Second café", category: "hospitality-cafes", type: "place", ownerName: "Anchor Community Church" }), mk("three", 6, { title: "Third", type: "event", category: "care-recovery" })];
  const sources = { contributors: [{ id: "one", coverPhoto: "https://img.test/one.jpg" }], places: [], events: [] };
  const P = () => (S.explore as unknown as { panel: Record<string, string> }).panel;
  const A = () => (S.explore as unknown as { apps: Record<string, string> & Record<string, Record<string, string>> }).apps;
  const mode = () => document.querySelector("[data-mv2='explore']")!.getAttribute("data-mode");
  // The map screen owns the focus; this stands in for it.
  function Harness(props: Record<string, unknown>) {
    const [focus, setFocus] = React.useState<unknown>(null);
    const onReset = () => { setFocus(null); if (typeof props.onReset === "function") (props.onReset as () => void)(); };
    return React.createElement(X.Explore, { markers, sources, apiRef, selectedId: null, onOpen: vi.fn(), onSeeAll: vi.fn(), ...props, focus, onFocus: setFocus, onReset });
  }
  beforeEach(() => {
    (window as unknown as Record<string, unknown>).ProfilePanel = function ProfilePanel({ anchor, extras }: { anchor: string; extras: string[] }) {
      return React.createElement("div", { "data-testid": "me-menu", "data-anchor": anchor, "data-extras": String(extras) });
    };
  });

  it("rests on the crown alone, and the crown shows and hides the Where Christians… strip (handle + brand mark)", () => {
    render(React.createElement(Harness));
    expect(mode()).toBe("rest");
    expect(document.querySelector("[data-mv2='explore']")!.hasAttribute("inert")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: P().open }));
    expect(mode()).toBe("strip");
    expect(document.querySelector("[data-mv2='explore']")!.hasAttribute("inert")).toBe(false);
    expect(screen.getByRole("button", { name: "Coffee" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Heal" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Contributors" })).toBeNull();
    // the app hero's tabs head the strip (founder, 2026-12-21; they took the "Where Christians…" lead's place), Connect chosen
    expect(screen.getByRole("tablist", { name: A().label })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Connect" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tab", { name: "Wear" }).getAttribute("aria-selected")).toBe("false");
    expect(screen.queryByRole("heading", { name: P().whereLead })).toBeNull();
    expect(document.querySelector("[data-mv2='explore-peek']")).toBeNull();
    expect(document.querySelector("[data-mv2='explore-handle']")).toBeTruthy();
    // no chevron on the handle: the gold nudge under the nav says there is more (founder, 2026-11-25)
    expect(document.querySelector("[data-mv2='explore-handle'] svg")).toBeNull();
    expect(document.querySelector("[data-mv2='drawer-mark']")!.textContent).toBe(P().brandMark);
    fireEvent.click(screen.getByRole("button", { name: P().close }));
    expect(mode()).toBe("rest");
  });

  it("a tile takes the panel to its focus: grey tabs and its cards, and All types (plain words) goes back", () => {
    render(React.createElement(Harness));
    fireEvent.click(screen.getByRole("button", { name: P().open }));
    fireEvent.click(screen.getByRole("button", { name: "Coffee" }));
    expect(mode()).toBe("focus");
    expect(screen.getByRole("tab", { name: "Coffee" }).getAttribute("aria-selected")).toBe("true");
    expect(document.querySelector("[data-row='tile'] [data-explore-id='two']")).toBeTruthy();
    expect(document.querySelector("[data-row='tile'] [data-explore-id='two'] [data-mv2='xcard-by']")!.textContent).toBe("by Anchor Community Church");
    expect(document.querySelector("[data-row='tile'] [data-explore-id='one']")).toBeNull();
    // another tab keeps the focus (and so the panel's height): only the row changes
    fireEvent.click(screen.getByRole("tab", { name: "Heal" }));
    expect(mode()).toBe("focus");
    expect(document.querySelector("[data-row='tile'] [data-explore-id='three']")).toBeTruthy();
    const back = screen.getByRole("button", { name: P().closeRow });
    expect(back.getAttribute("data-mv2")).toBe("xfocus-back");
    fireEvent.click(back);
    expect(mode()).toBe("strip");
    // the strip has no Where to… tabs, only the app hero's
    expect(screen.queryByRole("tab", { name: "Coffee" })).toBeNull();
    expect(screen.getAllByRole("tab").map((t) => t.getAttribute("data-app"))).toEqual(["connect", "wear", "learn", "impact", "move"]);
  });

  describe("the app hero (founder, 2026-12-21: option A, stage 1)", () => {
    const shop = mk("shop", 2, { title: "Kingdom outfitters", category: "retail-shopping", type: "place" });
    const biz = mk("biz", 5, { title: "Faith print studio", category: "christian-businesses", type: "place" });
    const withShops = [...markers, shop, biz];
    const W = () => X as unknown as {
      resetWearWindow: () => void; loadWearWindow: () => Promise<unknown>;
      wearPhoto: (m: unknown) => { src: string; alt: string } | null;
      wearBrandsFrom: (b: unknown) => { slug: string; name: string; line: string; demo: boolean }[];
      wearBrandPhoto: (b: unknown) => { src: string } | null;
      wearConceptsFrom: (b: unknown) => { name: string; by: string; demo: boolean; photo: { src: string } | null }[];
    };
    // Wear's window is read over the network: no test reaches Wear unless it says what Wear answers.
    beforeEach(() => {
      W().resetWearWindow();
      vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: false })));
    });
    afterEach(() => { vi.unstubAllGlobals(); });

    it("has Connect, Wear, then the Coming apps; Wear filters through Connect's Shop listings, and only Wear has a full app to open", () => {
      const api = X as unknown as { APPS: { id: string; coming?: boolean }[]; appMatches: (id: string, m: unknown) => boolean; appUrl: (id: string) => string };
      expect(api.APPS.map((a) => a.id)).toEqual(["connect", "wear", "learn", "impact", "move"]);
      expect(api.APPS.filter((a) => a.coming).map((a) => a.id)).toEqual(["learn", "impact", "move"]);
      for (const id of ["learn", "impact", "move"]) expect(api.appUrl(id), id).toBe("");
      expect(api.appMatches("wear", shop)).toBe(true);
      expect(api.appMatches("wear", biz)).toBe(true);
      expect(api.appMatches("wear", markers[1])).toBe(false);   // a café is not a shop
      expect(api.appMatches("connect", shop)).toBe(false);      // Connect is the whole map, not a filter
      expect(api.appMatches("nope", shop)).toBe(false);
      expect(api.appUrl("wear")).toBe("https://219.co.za/citizens/wear");
      expect(api.appUrl("connect")).toBe("");
    });

    it("Wear takes the panel to its focus: the shops nearest first, then the card that opens Citizens Wear", () => {
      const onFocus = vi.fn();
      function Spy(props: Record<string, unknown>) {
        const [focus, setFocus] = React.useState<unknown>(null);
        return React.createElement(X.Explore, { markers: withShops, sources, apiRef, selectedId: null, onOpen: vi.fn(), ...props, focus, onFocus: (f: unknown) => { onFocus(f); setFocus(f); } });
      }
      render(React.createElement(Spy));
      fireEvent.click(screen.getByRole("button", { name: P().open }));
      fireEvent.click(screen.getByRole("tab", { name: "Wear" }));
      expect(onFocus).toHaveBeenLastCalledWith({ kind: "app", id: "wear" });
      expect(mode()).toBe("focus");
      expect(screen.getByRole("tab", { name: "Wear" }).getAttribute("aria-selected")).toBe("true");
      const ids = [...document.querySelectorAll("[data-row='app'] [data-explore-id]")].map((c) => c.getAttribute("data-explore-id"));
      expect(ids).toEqual(["shop", "biz"]);
      const end = document.querySelector("[data-row='app'] [data-mv2='app-end']") as HTMLAnchorElement;
      expect(end.getAttribute("href")).toBe("https://219.co.za/citizens/wear");
      expect(end.getAttribute("target")).toBe("_blank");
      expect(end.getAttribute("rel")).toBe("noopener noreferrer");
      expect(end.textContent).toContain(A().wear.endButton);
      // Connect's tab is the map with no focus: back to the strip and its Where to… tiles
      fireEvent.click(screen.getByRole("tab", { name: "Connect" }));
      expect(onFocus).toHaveBeenLastCalledWith(null);
      expect(mode()).toBe("strip");
      expect(screen.getByRole("button", { name: "Coffee" })).toBeTruthy();
    });

    describe("the Coming apps and counting interest (stages 2 and 3, 2026-12-23)", () => {
      const course = mk("course", 2, { title: "Bible school evening class", category: "education-training", type: "event" });
      const outreach = mk("outreach", 4, { title: "Soup kitchen", category: "outreach-missions", type: "event" });
      const park = mk("park", 3, { title: "Saturday park run", category: "sport-recreation", type: "event" });
      const withComing = [...markers, course, outreach, park];
      const api = { appMatches: (id: string, m: unknown) => (X as unknown as { appMatches: (id: string, m: unknown) => boolean }).appMatches(id, m), appNoted: (id: string, kind: string) => (X as unknown as { appNoted: (id: string, kind: string) => boolean }).appNoted(id, kind) };
      type Send = (url: string, init: { method: string; body: string }) => Promise<unknown>;
      let fetchSpy: Mock<Send>;
      const sent = () => fetchSpy.mock.calls.filter((c) => c[0] === "/api/app-interest").map((c) => JSON.parse(c[1].body) as { app: string; kind: string });
      beforeEach(() => {
        window.sessionStorage.clear();
        window.localStorage.clear();
        fetchSpy = vi.fn<Send>(() => Promise.resolve({ ok: true }));
        vi.stubGlobal("fetch", fetchSpy);
      });
      afterEach(() => { vi.unstubAllGlobals(); });

      it("each Coming app keeps the Connect listings it is about: Learn courses, Impact serving and ideas, Move sport", () => {
        expect(api.appMatches("learn", course)).toBe(true);
        expect(api.appMatches("impact", outreach)).toBe(true);
        expect(api.appMatches("impact", mk("idea1", 1, { type: "idea", category: "" } as Partial<Marker>))).toBe(true);
        expect(api.appMatches("move", park)).toBe(true);
        expect(api.appMatches("learn", park)).toBe(false);
        expect(api.appMatches("move", course)).toBe(false);
      });

      it("marks the Coming tabs, and a Coming app's last card asks instead of opening an app", () => {
        render(React.createElement(Harness, { markers: withComing }));
        fireEvent.click(screen.getByRole("button", { name: P().open }));
        const soon = [...document.querySelectorAll("[data-mv2='app-tab']")].filter((t) => t.querySelector("[data-mv2='app-soon']"));
        expect(soon.map((t) => t.getAttribute("data-app"))).toEqual(["learn", "impact", "move"]);
        expect(soon[0].querySelector("[data-mv2='app-soon']")!.textContent).toBe(A().coming);
        fireEvent.click(document.querySelector("[data-mv2='app-tab'][data-app='learn']")!);
        expect(mode()).toBe("focus");
        expect([...document.querySelectorAll("[data-row='app'] [data-explore-id]")].map((c) => c.getAttribute("data-explore-id"))).toEqual(["course"]);
        const end = document.querySelector("[data-row='app'] [data-mv2='app-end']")!;
        expect(end.tagName).toBe("DIV");
        expect(end.hasAttribute("href")).toBe(false);
        expect(end.textContent).toContain(A().learn.endTitle);
        const want = end.querySelector("button[data-mv2='app-end-go']") as HTMLButtonElement;
        expect(want.textContent).toBe(A().want);
        expect(want.disabled).toBe(false);
      });

      it("counts a tab once per visit, never the tab already chosen, and sends only the app and the kind", () => {
        render(React.createElement(Harness, { markers: withComing }));
        fireEvent.click(screen.getByRole("button", { name: P().open }));
        fireEvent.click(screen.getByRole("tab", { name: "Connect" }));   // already chosen: not counted
        expect(fetchSpy).not.toHaveBeenCalled();
        fireEvent.click(document.querySelector("[data-mv2='app-tab'][data-app='move']")!);
        fireEvent.click(document.querySelector("[data-mv2='app-tab'][data-app='wear']")!);
        fireEvent.click(document.querySelector("[data-mv2='app-tab'][data-app='move']")!);   // again this visit: not counted
        expect(sent()).toEqual([{ app: "move", kind: "tab" }, { app: "wear", kind: "tab" }]);
        const first = fetchSpy.mock.calls.find((c) => c[0] === "/api/app-interest")!;
        expect(first[1].method).toBe("POST");
        expect(api.appNoted("move", "tab")).toBe(true);
      });

      it("counts I would use this once per device, then the card thanks the person", () => {
        render(React.createElement(Harness, { markers: withComing }));
        fireEvent.click(screen.getByRole("button", { name: P().open }));
        fireEvent.click(document.querySelector("[data-mv2='app-tab'][data-app='impact']")!);
        const want = () => document.querySelector("[data-mv2='app-end'] button[data-mv2='app-end-go']") as HTMLButtonElement;
        fireEvent.click(want());
        expect(want().textContent).toBe(A().wanted);
        expect(want().disabled).toBe(true);
        fireEvent.click(want());
        expect(sent().filter((b) => b.kind === "want")).toEqual([{ app: "impact", kind: "want" }]);
        expect(window.localStorage.getItem("cn.apps.want.impact")).toBe("1");
      });

      it("a failed count never blocks the tab", () => {
        fetchSpy.mockImplementation(() => Promise.reject(new Error("offline")));
        render(React.createElement(Harness, { markers: withComing }));
        fireEvent.click(screen.getByRole("button", { name: P().open }));
        fireEvent.click(document.querySelector("[data-mv2='app-tab'][data-app='learn']")!);
        expect(document.querySelector("[data-mv2='app-tab'][data-app='learn']")!.getAttribute("aria-selected")).toBe("true");
      });
    });

    describe("a window into Wear: its brands and concepts as picture tiles (2026-12-23)", () => {
      const PHOTO = "https://abc.supabase.co/storage/v1/object/public/wear-media/one.jpg";
      const SEED = "5eed0001-0000-4000-a000-000000000001";
      const wear: Record<string, unknown> = {
        "/brands?limit=12": { items: [
          { id: "b1", slug: "cornerstone", name: "Cornerstone Apparel", tagline: "Streetwear", ownerUserId: SEED },
          { id: "b2", slug: "real-brand", name: "Real Brand", tagline: null, ownerUserId: "someone-else" },
          { id: "b3", slug: "../admin", name: "Sneaky", ownerUserId: "x" },
        ] },
        "/brands/cornerstone": { posts: { items: [{ media: [] }, { media: [{ kind: "image", url: PHOTO, altText: "A hoodie" }] }] } },
        "/brands/real-brand": { posts: { items: [] } },
        "/concepts?limit=12": { items: [
          { id: "c1", title: "The Mustard Seed cap", creator: { id: "5eed0012-0000-4000-a000-000000000012", displayName: "Thabo M." }, media: [{ kind: "image", url: PHOTO }] },
        ] },
      };
      beforeEach(() => {
        vi.stubGlobal("fetch", vi.fn((url: string) => {
          // the app reads Wear through Connect's own /api/wear-window (Wear's API sends no CORS headers)
          const q = new URLSearchParams(String(url).split("?")[1] || "");
          const r = String(url).startsWith("/api/wear-window?") ? q.get("r") : null;
          const path = r === "brands" ? "/brands?limit=12" : r === "concepts" ? "/concepts?limit=12" : r === "brand" ? "/brands/" + q.get("slug") : url;
          return Promise.resolve(path in wear ? { ok: true, json: () => Promise.resolve(wear[path]) } : { ok: false });
        }));
      });

      it("keeps only Wear's own photos, safe brand addresses, and marks Wear's seed accounts as Demo", () => {
        expect(W().wearPhoto([{ kind: "image", url: PHOTO, altText: "x" }])).toEqual({ src: PHOTO, alt: "x" });
        expect(W().wearPhoto([{ kind: "image", url: "http://abc.supabase.co/storage/v1/object/public/a.jpg" }])).toBeNull();
        expect(W().wearPhoto([{ kind: "image", url: "https://evil.test/storage/v1/object/public/a.jpg" }])).toBeNull();
        expect(W().wearPhoto([{ kind: "image", url: "https://abc.supabase.co/storage/v1/object/public/../a.jpg" }])).toBeNull();
        expect(W().wearPhoto([{ kind: "video", url: PHOTO }])).toBeNull();
        const brands = W().wearBrandsFrom(wear["/brands?limit=12"]);
        expect(brands.map((b) => [b.slug, b.demo, b.line])).toEqual([["cornerstone", true, "Streetwear"], ["real-brand", false, ""]]);
        expect(W().wearBrandPhoto(wear["/brands/cornerstone"])!.src).toBe(PHOTO);
        expect(W().wearBrandPhoto(wear["/brands/real-brand"])).toBeNull();
        const concepts = W().wearConceptsFrom(wear["/concepts?limit=12"]);
        expect(concepts.map((c) => [c.name, c.by, c.demo, c.photo && c.photo.src])).toEqual([["The Mustard Seed cap", "Thabo M.", true, PHOTO]]);
        expect(W().wearBrandsFrom(null)).toEqual([]);
        expect(W().wearConceptsFrom({ items: "no" })).toEqual([]);
      });

      it("Wear's row: shops first, then brand tiles, then concept tiles, then the way into Wear", async () => {
        render(React.createElement(Harness, { markers: withShops }));
        fireEvent.click(screen.getByRole("button", { name: P().open }));
        fireEvent.click(screen.getByRole("tab", { name: "Wear" }));
        await act(async () => { await W().loadWearWindow(); });
        const row = [...document.querySelectorAll("[data-row='app'] > *")];
        expect(row.map((el) => el.getAttribute("data-explore-id") || (el.getAttribute("data-kind") ? el.getAttribute("data-kind") + ":" + el.getAttribute("data-id") : el.getAttribute("data-mv2"))))
          .toEqual(["shop", "biz", "brand:b1", "brand:b2", "concept:c1", "app-end"]);
        const seed = document.querySelector("[data-mv2='wear-tile'][data-id='b1']")!;
        expect(seed.querySelector("img")!.getAttribute("src")).toBe(PHOTO);
        expect(seed.querySelector("[data-mv2='app-demo']")!.textContent).toBe(A().demo);
        expect(seed.getAttribute("href")).toBe("https://219.co.za/citizens/wear");
        expect(seed.getAttribute("target")).toBe("_blank");
        expect(seed.getAttribute("rel")).toBe("noopener noreferrer");
        // a brand with no photo shows its first letter, and a brand nobody seeded carries no Demo
        const real = document.querySelector("[data-mv2='wear-tile'][data-id='b2']")!;
        expect(real.querySelector("img")).toBeNull();
        expect(real.querySelector("[data-mv2='wear-tile-mono']")!.textContent).toBe("R");
        expect(real.querySelector("[data-mv2='app-demo']")).toBeNull();
        expect(document.querySelector("[data-mv2='wear-tile'][data-id='c1'] [data-mv2='wear-tile-cap']")!.textContent).toContain("by Thabo M.");
        // read once per page: the tab again reads nothing new from Wear (a tab's own count may still go out)
        const wearReads = () => (fetch as unknown as { mock: { calls: [string][] } }).mock.calls
          .filter((c) => String(c[0]).startsWith("/api/wear-window?")).length;
        const calls = wearReads();
        expect(calls).toBe(4);
        fireEvent.click(screen.getByRole("tab", { name: "Connect" }));
        fireEvent.click(screen.getByRole("tab", { name: "Wear" }));
        await act(async () => { await W().loadWearWindow(); });
        expect(wearReads()).toBe(calls);
      });

      it("with no shop nearby, Wear's tiles still show, after the words that say so", async () => {
        render(React.createElement(Harness));
        fireEvent.click(screen.getByRole("button", { name: P().open }));
        fireEvent.click(screen.getByRole("tab", { name: "Wear" }));
        await act(async () => { await W().loadWearWindow(); });
        expect(document.querySelector("[data-mv2='explore-empty'][data-app-note]")!.textContent).toBe(A().wear.empty);
        expect(document.querySelectorAll("[data-row='app'] [data-mv2='wear-tile']").length).toBe(3);
        expect(document.querySelector("[data-row='app'] [data-mv2='app-end']")).toBeTruthy();
      });
    });

    it("with no shop nearby, Wear says so and still offers the way into Citizens Wear", () => {
      render(React.createElement(Harness));
      fireEvent.click(screen.getByRole("button", { name: P().open }));
      fireEvent.click(screen.getByRole("tab", { name: "Wear" }));
      expect(document.querySelector("[data-mv2='app-empty']")!.textContent).toContain(A().wear.empty);
      expect(document.querySelector("[data-mv2='app-empty'] [data-mv2='app-end']")).toBeTruthy();
    });
  });

  it("a card's cover photo is the whole card's backdrop (never a band), its top row holds glyph and distance, and an unsafe URL draws nothing", () => {
    const withCover = [
      mk("two", 3, { title: "Second café", category: "hospitality-cafes", type: "place", ownerName: "Anchor Community Church", coverPhoto: "https://img.test/two.jpg" } as Partial<Marker>),
      mk("four", 4, { title: "Fourth café", category: "hospitality-cafes", type: "place", coverPhoto: "javascript:alert(1)" } as Partial<Marker>),
    ];
    render(React.createElement(Harness, { markers: withCover, selectedId: "two" }));
    fireEvent.click(screen.getByRole("button", { name: P().open }));
    fireEvent.click(screen.getByRole("button", { name: "Coffee" }));
    const withPhoto = document.querySelector("[data-row='tile'] [data-explore-id='two']")!;
    expect(withPhoto.hasAttribute("data-has-img")).toBe(true);
    const layer = withPhoto.querySelector(":scope > [data-mv2='xcard-img']")!;
    expect(layer.querySelector("img")!.getAttribute("src")).toBe("https://img.test/two.jpg");
    const head = withPhoto.querySelector(":scope > [data-mv2='xcard-head']")!;
    expect(head.querySelector("[data-mv2='xcard-glyph'] svg")).toBeTruthy();
    expect(head.querySelector("[data-mv2='xcard-dist']")).toBeTruthy();
    expect(head.querySelector("[data-mv2='xcard-cue']")).toBeTruthy();
    // the text block is the card's last child, so it sits on the lowest edge
    expect(withPhoto.lastElementChild!.getAttribute("data-mv2")).toBe("xcard-body");
    const without = document.querySelector("[data-row='tile'] [data-explore-id='four']")!;
    expect(without.hasAttribute("data-has-img")).toBe(false);
    expect(without.querySelector("[data-mv2='xcard-img']")).toBeNull();
    expect(without.querySelector("[data-mv2='xcard-cue']")).toBeNull();
  });

  it("the handle opens every row (no Explore more button: the nav has Explore); a card there takes its row over and reports the listing", () => {
    const onSeeAll = vi.fn();
    const onOpen = vi.fn();
    render(React.createElement(Harness, { selectedId: "two", onOpen, onSeeAll }));
    fireEvent.click(screen.getByRole("button", { name: P().open }));
    fireEvent.click(screen.getByRole("button", { name: P().raise }));
    expect(mode()).toBe("open");
    expect(document.querySelector("[data-mv2='explore-more']")).toBeNull();
    const sel = document.querySelector("[data-row='more'] [data-explore-id='two']")!;
    expect(sel.hasAttribute("data-selected")).toBe(true);
    // the chosen card carries the same Details button as a pin's card, and no "Tap again" words over its title
    expect(sel.querySelector("[data-mv2='xcard-cue']")).toBeTruthy();
    expect(sel.querySelector("[data-mv2='xcard-badge']")).toBeNull();
    expect(sel.textContent).not.toContain(S.explore.selectedBadge);
    fireEvent.click(sel);
    // the third argument is where the cards measured from, so the sheet's distance says what the card said
    expect(onOpen).toHaveBeenCalledWith("two", "place", { centre: ORIGIN, user: null });
    expect(mode()).toBe("focus");
    expect(screen.getByRole("tablist", { name: P().rows })).toBeTruthy();
    expect(screen.getByRole("tab", { name: P().more }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: P().closeRow }));
    expect(document.querySelector("[data-mv2='xfocus-back']")).toBeNull();
    expect(mode()).toBe("strip");
  });

  it("tells the map which pins a row in focus holds", () => {
    const onSectionIds = vi.fn();
    render(React.createElement(Harness, { onSectionIds }));
    fireEvent.click(screen.getByRole("button", { name: P().open }));
    fireEvent.click(screen.getByRole("button", { name: P().raise }));
    fireEvent.click(screen.getByRole("button", { name: P().more }));
    expect(mode()).toBe("focus");
    expect(onSectionIds).toHaveBeenLastCalledWith(["two", "three"]);
  });

  it("with a filter on, the crown clears everything and comes back to rest", () => {
    const onReset = vi.fn();
    render(React.createElement(Harness, { onReset }));
    fireEvent.click(screen.getByRole("button", { name: P().open }));
    fireEvent.click(screen.getByRole("button", { name: "Coffee" }));
    fireEvent.click(screen.getByRole("button", { name: P().reset }));
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(mode()).toBe("rest");
    // a search filter from the map screen counts too
    render(React.createElement(Harness, { onReset, filtered: true }));
    expect(screen.getAllByRole("button", { name: P().reset }).length).toBe(1);
  });

  it("a keyboard pin opens the panel onto that card", () => {
    const { rerender } = render(React.createElement(Harness, { reveal: null }));
    rerender(React.createElement(Harness, { selectedId: "three", reveal: { id: "three", focus: true, n: 1 } }));
    expect(mode()).toBe("focus");
    expect(document.activeElement?.closest("[data-explore-id]")?.getAttribute("data-explore-id")).toBe("three");
  });

  it("the sticky nav is Me, Map, Do and Explore (founder, 2026-12-09; no Central): Me and Explore are pages, Do opens its menu, Map rests", () => {
    const onGo = vi.fn();
    render(React.createElement(Harness, { onGo }));
    fireEvent.click(screen.getByRole("button", { name: P().open }));
    fireEvent.click(screen.getByRole("button", { name: P().raise }));
    const dock = screen.getByRole("navigation", { name: P().dock });
    expect([...dock.querySelectorAll("[data-nav]")].map((b) => b.getAttribute("data-nav"))).toEqual(["me", "map", "do", "explore"]);
    expect(document.querySelector("[data-nav='central']")).toBeNull();
    // the crown has given way to the nav outright
    expect(document.querySelector("[data-mv2='explore-crown']")).toBeNull();
    fireEvent.click(dock.querySelector("[data-nav='me']")!);
    expect(onGo).toHaveBeenLastCalledWith("profile", {});
    fireEvent.click(dock.querySelector("[data-nav='explore']")!);
    expect(onGo).toHaveBeenLastCalledWith("explore", {});
    const door = dock.querySelector("[data-nav='do']")!;
    fireEvent.click(door);
    expect(door.getAttribute("aria-expanded")).toBe("true");
    const P2 = P() as unknown as { door: { lets: string; community: string } };
    fireEvent.click(screen.getByRole("menuitem", { name: P2.door.community }));
    expect(onGo).toHaveBeenLastCalledWith("community", {});
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(dock.querySelector("[data-nav='map']")!);
    expect(mode()).toBe("rest");
    expect(document.querySelector("[data-mv2='explore-crown']")).toBeTruthy();
  });

  describe("on a phone (founder, 2026-11-25): the nav stands where the crown stood", () => {
    const real = window.matchMedia;
    beforeEach(() => {
      (window as unknown as { matchMedia: unknown }).matchMedia = (q: string) => ({
        matches: q === "(max-width: 767px)", media: q, addEventListener: () => {}, removeEventListener: () => {},
      });
    });
    afterEach(() => { (window as unknown as { matchMedia: unknown }).matchMedia = real; });

    it("rests on the nav over the nudge, with no crown; the nudge shows Where to…; opening moves the same nav down", () => {
      const onGo = vi.fn();
      render(React.createElement(Harness, { onGo }));
      expect(mode()).toBe("rest");
      expect(document.querySelector("[data-mv2='explore-crown']")).toBeNull();
      const dock = () => document.querySelector("[data-mv2='explore-dock']")!;
      expect(dock().hasAttribute("data-ride")).toBe(true);
      expect(dock().hasAttribute("data-rest")).toBe(true);
      const first = dock();
      fireEvent.click(screen.getByRole("button", { name: (P() as unknown as { nudge: string }).nudge }));
      expect(mode()).toBe("strip");
      expect(dock().hasAttribute("data-rest")).toBe(false);
      // Strip keeps the gold edge pill at the Where-to title band (founder, 2026-12-09).
      expect(document.querySelector("[data-mv2='explore-nudge']")!.getAttribute("data-mode")).toBe("strip");
      fireEvent.click(screen.getByRole("button", { name: P().raise }));
      expect(mode()).toBe("open");
      expect(document.querySelector("[data-mv2='explore-nudge']")).toBeNull();
      // one element throughout, so it glides rather than swaps
      expect(dock()).toBe(first);
      expect(dock().hasAttribute("data-ride")).toBe(false);
      // the highlight says where you are: Explore, while its panel is up
      expect([...dock().querySelectorAll("[aria-current='page']")].map((b) => b.getAttribute("data-nav"))).toEqual(["explore"]);
      fireEvent.click(dock().querySelector("[data-nav='me']")!);
      expect(onGo).toHaveBeenLastCalledWith("profile", {});
    });

    it("Explore in the nav raises the pull-up on the map instead of going to the Explore page (founder, 2026-12-17)", () => {
      const onGo = vi.fn();
      render(React.createElement(Harness, { onGo }));
      expect(mode()).toBe("rest");
      fireEvent.click(document.querySelector("[data-mv2='explore-dock'] [data-nav='explore']")!);
      expect(mode()).toBe("open");
      expect(onGo).not.toHaveBeenCalled();
    });

    it("a raise asked for from another screen (flag + event) opens the panel", () => {
      render(React.createElement(Harness));
      expect(mode()).toBe("rest");
      sessionStorage.setItem("cc_explore_raise", "1");
      act(() => { window.dispatchEvent(new Event("cc-explore-raise")); });
      expect(mode()).toBe("open");
      expect(sessionStorage.getItem("cc_explore_raise")).toBeNull();
    });

    it("the top-left crown's signal folds every panel back to rest", () => {
      render(React.createElement(Harness));
      fireEvent.click(screen.getByRole("button", { name: (P() as unknown as { nudge: string }).nudge }));
      fireEvent.click(screen.getByRole("button", { name: P().raise }));
      expect(mode()).toBe("open");
      act(() => { window.dispatchEvent(new Event("cc-crown-home")); });
      expect(mode()).toBe("rest");
    });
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
    const phone = css.slice(css.indexOf("@media (max-width: 47.9375rem) {\n  [data-mv2='explore-host']"));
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
    // the open panel's nav keeps a band too, so its words never lie on a card (founder, 2026-12-24)
    expect(phone).not.toMatch(/\[data-open\]\) \[data-mv2='explore-dock'\]::before \{\s*display: none/);
    // the app hero's row is one token high, and the phone's strip counts it in place of the old lead
    expect(light).toMatch(/--xp-apps-h: 36px;/);
    expect(light).toMatch(/--xp-strip-phone: calc\([^;]*var\(--xp-apps-h\)/);
    // five apps outgrow a phone: the row scrolls sideways, a full --hit tall so no tab's hit area is clipped, and its
    // negative margins give the difference back, so it still takes one --xp-apps-h row (2026-12-23)
    const row = /\[data-mv2='app-tabs'\] \{([^}]*)\}/.exec(css)![1];
    expect(row).toContain("overflow-x: auto;");
    expect(row).toContain("height: var(--hit);");
    expect(row).toContain("margin: calc((var(--xp-apps-h) - var(--hit)) / 2) 0;");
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
    for (const sel of ["[data-mv2='pill']", "[data-mv2='home-search']"]) {
      expect(css).toMatch(new RegExp(escapeRe(sel) + " \\{[^}]*min-height: var\\(--hit\\)"));
    }
    expect(css).toMatch(/\[data-mv2='cat'\] \{[^}]*min-height: var\(--hit\)/);
    // the panel's title line is 36 px (founder, 2026-10-30: more map); each of its two buttons reaches 4 px past its text
    // above and below (the ::after), so a thumb still has 44 px to land on
    expect(light).toMatch(/--explore-head-h: 36px;/);
    expect(css).toMatch(/\[data-mv2='explore-switch'\],\s*\[data-mv2='explore-all'\] \{[^}]*min-height: var\(--explore-head-h\)/);
    expect(css).toMatch(/\[data-mv2='explore-switch'\]::after,\s*\[data-mv2='explore-all'\]::after \{[^}]*inset: calc\(var\(--space-1\) \* -1\) calc\(var\(--space-2\) \* -1\)/);
    expect(light).toMatch(/--explore-grab-h: 24px;/);
    expect(css).toMatch(/\[data-mv2='explore-grab'\] \{[^}]*width: 100%;[^}]*height: var\(--explore-grab-h\)/);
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
    for (const [f, v] of [["map-v2-explore.jsx", "20261224h"], ["map-v2-nav.jsx", "20261224c"]]) {
      expect(html).toContain(`src="app/${f}?v=${v}"`);
      expect(html.indexOf("app/map-v2-sheet.jsx")).toBeLessThan(html.indexOf("app/" + f));
      expect(html.indexOf("app/" + f)).toBeLessThan(html.indexOf("app/home.jsx"));
      expect(build.indexOf("'map-v2-sheet.jsx'")).toBeLessThan(build.indexOf(`'${f}'`));
      expect(build.indexOf(`'${f}'`)).toBeLessThan(build.indexOf("'home.jsx'"));
    }
    expect(read("src/frontend/app/map-v2-lib.jsx")).toContain("/assets/map-v2.css?v=20261224i");
    const sheetCss = read("src/frontend/assets/map-v2.css");
    expect(sheetCss).toMatch(/\[data-mv2='explore'\] \{[\s\S]*?touch-action: none;/);
    // Where-to category tiles swipe sideways in focus and in the open preview (founder, 2026-11-23)
    expect(sheetCss).toMatch(
      /\[data-mv2='explore'\]:not\(\[data-open\]\) \[data-mv2='explore-tiles'\][\s\S]*?touch-action: pan-x;/,
    );
    expect(sheetCss).toMatch(
      /\[data-mv2='explore'\]\[data-open\] \[data-mv2='explore-tiles'\][\s\S]*?touch-action: pan-x pan-y;/,
    );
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
    const home = read("src/frontend/app/home.jsx");
    expect(home).toContain("X.tileMatches(tile, m)");
    expect(home).toContain("onSeeAll: () => app.go('explore')");
    // the old floating plus button is gone for good (founder, 2026-12-23): it glowed behind the nav on every other screen
    expect(read("src/frontend/app/shell.jsx")).not.toMatch(/CreateFab|SHOW_CREATE_ON_MAP/);
  });

  it("one nav per width: the rail on a wide screen, the floating crown and nav on a phone, and no bottom bar", () => {
    const shell = read("src/frontend/app/shell.jsx");
    expect(shell).toContain("wide ? React.createElement(AppRail) : React.createElement(PhoneChrome)");
    expect(shell).toContain("new Event('cc-crown-home')");
    expect(shell).not.toContain("BottomNav");
    const home = read("src/frontend/app/home.jsx");
    expect(home).toContain("window.addEventListener('cc-crown-home', home)");
    const css = read("src/frontend/assets/map-v2.css");
    expect(css).toMatch(/\[data-mv2='explore-dock'\]\[data-ride\] \{\s*transform: translate\(-50%, calc\(var\(--xp-vis\) \* -1\)\);/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\[data-mv2='explore-nudge'\] \{\s*animation: none;/);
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
  const P = () => (S.explore as unknown as { panel: Record<string, string> }).panel;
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

  describe("the Explore panel under the carousel", () => {
    const view = { centre: ORIGIN, user: null };
    const apiRef = { current: { view: () => view, onView: () => () => {} } };
    const base = { markers: pins.filter((m) => m.type !== "idea"), sources: { contributors: [], places: [], events: [] }, apiRef, selectedId: null, onOpen: vi.fn(), onSeeAll: vi.fn() };
    const mode = () => document.querySelector("[data-mv2='explore']")!.getAttribute("data-mode");

    it("rests while the carousel is up, and its crown then goes straight back to the map's rest", () => {
      const onLevelReset = vi.fn();
      const onMode = vi.fn();
      const { rerender } = render(React.createElement(X.Explore, { ...base, onMode }));
      fireEvent.click(screen.getByRole("button", { name: P().open }));
      expect(mode()).toBe("strip");
      rerender(React.createElement(X.Explore, { ...base, onMode, peek: true, level: 1, onLevelReset }));
      expect(mode()).toBe("rest");
      expect(onMode).toHaveBeenLastCalledWith("rest");
      const crown = document.querySelector<HTMLButtonElement>("[data-mv2='explore-crown']")!;
      expect(crown.getAttribute("aria-label")).toBe(P().home);
      fireEvent.click(crown);
      expect(onLevelReset).toHaveBeenCalledTimes(1);
      // the panel's own look comes back as it was once the carousel is gone
      rerender(React.createElement(X.Explore, { ...base, onMode, peek: false, level: 0, onLevelReset }));
      expect(mode()).toBe("rest");
    });

    it("a tap on empty map (restSignal) folds the Where to… strip back to the crown alone", () => {
      const { rerender } = render(React.createElement(X.Explore, { ...base, restSignal: 0 }));
      fireEvent.click(screen.getByRole("button", { name: P().open }));
      expect(mode()).toBe("strip");
      rerender(React.createElement(X.Explore, { ...base, restSignal: 1 }));
      expect(mode()).toBe("rest");
    });

    // A finger on the panel is read from touch events (founder, 2026-11-25): native scrolling cancels pointer drags.
    const finger = (el: Element, x: number, ys: number[], dx = 0) => {
      fireEvent.touchStart(el, { touches: [{ clientX: x, clientY: ys[0] }] });
      ys.slice(1).forEach((y, i) => fireEvent.touchMove(el, { touches: [{ clientX: x + (dx * (i + 1)) / (ys.length - 1), clientY: y }] }));
      fireEvent.touchEnd(el, { touches: [] });
    };
    it("a vertical swipe on the strip content raises the panel; a short tap on a tile does not", () => {
      render(React.createElement(X.Explore, { ...base }));
      fireEvent.click(screen.getByRole("button", { name: P().open }));
      expect(mode()).toBe("strip");
      const tile = document.querySelector("[data-mv2='explore-tile']")!;
      // short press: not a raise
      finger(tile, 120, [500, 502]);
      expect(mode()).toBe("strip");
      // a sideways swipe belongs to the tiles
      finger(tile, 120, [520, 518, 516], -120);
      expect(mode()).toBe("strip");
      // vertical swipe up on the tiles raises
      finger(tile, 120, [520, 480, 440]);
      expect(mode()).toBe("open");
    });

    it("open at scroll-top: a continued downward swipe lowers (does not stick / reload)", () => {
      render(React.createElement(X.Explore, { ...base }));
      fireEvent.click(screen.getByRole("button", { name: P().open }));
      const tile = document.querySelector("[data-mv2='explore-tile']")!;
      finger(tile, 120, [520, 480, 440]);
      expect(mode()).toBe("open");
      // The open panel's rows scroll natively, which cancels pointer drags on a phone, so a finger pull there is read
      // from touch events (founder, 2026-11-25): down from the top of the rows drags the panel and lowers it.
      const scroller = document.querySelector("[data-mv2='explore-scroll']") as HTMLElement;
      let top = 40;
      Object.defineProperty(scroller, "scrollTop", { configurable: true, get: () => top });
      const pull = () => {
        fireEvent.touchStart(scroller, { touches: [{ clientX: 120, clientY: 200 }] });
        for (const y of [230, 260, 320]) fireEvent.touchMove(scroller, { touches: [{ clientX: 120, clientY: y }] });
        fireEvent.touchEnd(scroller, { touches: [] });
      };
      // rows scrolled down: the pull is the rows' own scroll, and the panel stays open
      pull();
      expect(mode()).toBe("open");
      top = 0;
      pull();
      expect(mode()).toBe("strip");
    });

    it("focus (Where-to): a vertical swipe up still raises to see the rest", () => {
      const { rerender } = render(React.createElement(X.Explore, { ...base }));
      fireEvent.click(screen.getByRole("button", { name: P().open }));
      expect(mode()).toBe("strip");
      rerender(React.createElement(X.Explore, { ...base, focus: { kind: "tile", id: "coffee" } }));
      expect(mode()).toBe("focus");
      const panel = document.querySelector("[data-mv2='explore']")!;
      finger(panel, 120, [520, 480, 440]);
      expect(mode()).toBe("open");
      // and down from the open panel's top, then down again from the focus, minimizes it with the filter kept
      finger(panel, 120, [200, 260, 330]);
      expect(mode()).toBe("focus");
      finger(panel, 120, [200, 260, 330]);
      expect(mode()).toBe("rest");
    });

    it("the desktop crown resets the levels too, and only folds the nav at the map's rest", () => {
      const onLevelReset = vi.fn();
      const { rerender } = render(React.createElement(X.Explore, { ...base, level: 1, onLevelReset }));
      const crown = () => document.querySelector<HTMLButtonElement>("[data-mv2='desktop-crown']")!;
      expect(crown().getAttribute("aria-label")).toBe(P().home);
      fireEvent.click(crown());
      expect(onLevelReset).toHaveBeenCalledTimes(1);
      expect(crown().getAttribute("aria-expanded")).toBe("true");
      rerender(React.createElement(X.Explore, { ...base, level: 0, onLevelReset }));
      fireEvent.click(crown());
      expect(onLevelReset).toHaveBeenCalledTimes(1);
      expect(crown().getAttribute("aria-expanded")).toBe("false");
    });
  });

  it("wires the levels into the map screen: one history entry per level, the chips row, and the inline details", () => {
    const home = read("src/frontend/app/home.jsx");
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
    expect(read("src/frontend/app/map.jsx")).toContain("centreOnScreen(id)");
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
    // lowered peek: crown above pinpeek; raised peek: explore-host under pinpeek
    expect(css).toContain(
      ":has([data-mv2='pinpeek']:not([hidden]):not([data-raised])) [data-mv2='explore-crown']",
    );
    expect(css).toContain(
      ":has([data-mv2='pinpeek'][data-raised]:not([hidden])) [data-mv2='explore-host']",
    );
    const store = read("src/frontend/app/store.jsx");
    // closing several levels at once takes all their entries off in ONE step
    expect(store).toContain("window.history.go(-k)");
  });
});

describe("Where to… and the category carousels draw only what the pool holds (founder, 2026-12-16)", () => {
  const view = { centre: ORIGIN, user: null as null | { lat: number; lng: number } };
  const apiRef = { current: { view: () => view, onView: () => () => {} } };
  const markers = [mk("one", 1, { type: "place", title: "First church" }), mk("two", 3, { title: "Second café", category: "hospitality-cafes", type: "place" }), mk("three", 6, { title: "Third", type: "event", category: "care-recovery" })];
  const P = () => (S.explore as unknown as { panel: Record<string, string> }).panel;
  const mode = () => document.querySelector("[data-mv2='explore']")!.getAttribute("data-mode");
  function Harness(props: Record<string, unknown>) {
    const [focus, setFocus] = React.useState<unknown>(null);
    return React.createElement(X.Explore, { markers, sources: { contributors: [], places: [], events: [] }, apiRef, selectedId: null, onOpen: vi.fn(), ...props, focus, onFocus: setFocus, onReset: () => setFocus(null) });
  }
  const open = () => {
    fireEvent.click(screen.getByRole("button", { name: P().open }));
    fireEvent.click(screen.getByRole("button", { name: P().raise }));
  };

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

  it("shows only the Where to… tiles that hold something, and none of the empty ones", () => {
    render(React.createElement(Harness));
    fireEvent.click(screen.getByRole("button", { name: P().open }));
    for (const word of ["Coffee", "Church", "Heal"]) expect(screen.getByRole("button", { name: word })).toBeTruthy();
    for (const word of ["Pray", "Social", "Market", "Shop", "Projects", "Gather", "Bond", "Serve"]) expect(screen.queryByRole("button", { name: word })).toBeNull();
    expect(document.querySelector("[data-skeleton]")).toBeNull();
  });

  it("shows Heal only while the pool holds a care, health or safe-space listing, and never an audience tile", () => {
    const { rerender } = render(React.createElement(Harness));
    fireEvent.click(screen.getByRole("button", { name: P().open }));
    expect(screen.getByRole("button", { name: "Heal" })).toBeTruthy();
    rerender(React.createElement(Harness, { markers: markers.filter((m) => m.id !== "three") }));
    expect(screen.queryByRole("button", { name: "Heal" })).toBeNull();
    rerender(React.createElement(Harness, { markers: [mk("hw", 2, { type: "place", title: "Wellness", category: "health-wellness" })] }));
    expect(screen.getByRole("button", { name: "Heal" })).toBeTruthy();
    rerender(React.createElement(Harness, { markers: [mk("k", 2, { type: "event", title: "Kids club", category: "kids" }), mk("m", 3, { type: "event", title: "Men's night", category: "mens-community" })] }));
    expect(document.querySelector("[data-mv2='where-block']")).toBeNull();
  });

  it("is a labelled group of plain buttons, each with a glyph and its one-word verb as the name", () => {
    render(React.createElement(Harness));
    fireEvent.click(screen.getByRole("button", { name: P().open }));
    const group = screen.getByRole("group", { name: P().where });
    const tiles = [...group.querySelectorAll("button[data-tile]")] as HTMLElement[];
    expect(tiles.map((t) => t.getAttribute("data-tile"))).toEqual(["coffee", "church", "heal"]);
    for (const t of tiles) {
      expect(t.textContent).toMatch(/^[A-Z][a-z]+$/);
      expect(t.querySelector("svg")).toBeTruthy();
    }
  });

  it("draws no tile and no category row while the feeds are still arriving, only quiet placeholders", () => {
    const { rerender } = render(React.createElement(Harness, { loaded: false }));
    fireEvent.click(screen.getByRole("button", { name: P().open }));
    fireEvent.click(screen.getByRole("button", { name: P().raise }));
    expect(document.querySelectorAll("[data-mv2='explore-tile'][data-skeleton]").length).toBe(5);
    expect(document.querySelector("button[data-mv2='explore-tile']")).toBeNull();
    expect(document.querySelector("[data-sec^='cat-']")).toBeNull();
    rerender(React.createElement(Harness, { loaded: true }));
    expect(document.querySelector("[data-skeleton]")).toBeNull();
    expect(document.querySelector("[data-mv2='where-block'] [data-tile='coffee']")).toBeTruthy();
    expect(document.querySelector("[data-sec='cat-coffee']")).toBeTruthy();
  });

  it("shows one list of results while the map's search has words, each listing once (QA review, 2026-12-22)", () => {
    render(React.createElement(Harness, { query: "church" }));
    open();
    const secs = [...document.querySelectorAll("[data-mv2='xsec']")].map((s) => s.getAttribute("data-sec"));
    expect(secs).toEqual(["results"]);
    expect(screen.getByRole("heading", { name: (P() as unknown as { results: (q: string) => string }).results("church") })).toBeTruthy();
    const ids = [...document.querySelectorAll("[data-sec='results'] [data-explore-id]")].map((c) => c.getAttribute("data-explore-id"));
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(["one", "three", "two"]);
  });

  it("hides the whole Where to… block when the loaded pool is empty", () => {
    render(React.createElement(Harness, { markers: [] }));
    fireEvent.click(screen.getByRole("button", { name: P().open }));
    expect(document.querySelector("[data-mv2='where-block']")).toBeNull();
    expect(document.querySelector("[data-mv2='app-tabs']")).toBeNull();
  });

  it("adds one carousel per populated category straight after Near & now, in Where to… order, none for an empty one", () => {
    render(React.createElement(Harness));
    open();
    const order = [...document.querySelectorAll("section[data-mv2='xsec']")].map((e) => e.getAttribute("data-sec"));
    expect(order[0]).toBe("around");
    expect(order.filter((id) => id!.startsWith("cat-"))).toEqual(["cat-coffee", "cat-church", "cat-heal"]);
    expect(order).not.toContain("cat-men");
    expect(order.filter((id) => id!.startsWith("cat-")).length).toBe(3);
    const coffee = document.querySelector("[data-sec='cat-coffee']")!;
    expect(coffee.querySelector("h3")!.textContent).toBe("Coffee");
    expect(coffee.querySelectorAll("[data-mv2='xcard']").length).toBe(1);
    expect(document.querySelector("[data-mv2='explore-more']")).toBeNull();
  });

  it("a category carousel is a row like Near & now: its title takes it over, its tab is selected, a card takes its row over", () => {
    const onOpen = vi.fn();
    render(React.createElement(Harness, { onOpen }));
    open();
    fireEvent.click(document.querySelector("[data-sec='cat-church'] [data-mv2='xsec-go']")!);
    expect(mode()).toBe("focus");
    expect(screen.getByRole("tab", { name: "Church" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.queryByRole("tab", { name: "Pray" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: P().closeRow }));
    expect(mode()).toBe("strip");
    fireEvent.click(screen.getByRole("button", { name: P().raise }));
    const card = document.querySelector("[data-row='cat-coffee'] [data-explore-id='two']")!;
    fireEvent.click(card);
    expect(onOpen).toHaveBeenCalledWith("two", "place", expect.anything());
    expect(mode()).toBe("focus");
    expect(screen.getByRole("tab", { name: "Coffee" }).getAttribute("aria-selected")).toBe("true");
  });
});
