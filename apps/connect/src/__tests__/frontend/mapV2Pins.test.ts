/**
 * Map v2 pin rules (`src/frontend/app/map-v2-pins.tsx`, tracker P1-04): the pure
 * parts. The DOM builders are covered by the Playwright spec (e2e/map-v2.spec.ts);
 * what is pinned down here is the logic a rendering test would never catch:
 * which zoom shows a logo (D8), which label survives a collision, who heads an
 * overlap group, and that the glyph colour always reads on its fill.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { loadFrontend } from "./support/loadFrontend";

type Item = { id: string; x: number; y: number; selected?: boolean; nextEventAt?: number; lastActivityAt?: number; title?: string };
type Label = Item & { w: number; h: number };
type Pins = {
  photoShown: (zoom: number, photoZoom: number, selected: boolean) => boolean;
  isPhoto: (m: { kind?: string; profilePhoto?: string; coverPhoto?: string } | null) => boolean;
  eventIcon: (m: { type?: string; category?: string; profilePhoto?: string; coverPhoto?: string } | null) => string | null;
  EVENT_ICONS: string[];
  build: (m: Record<string, unknown>, deps: Record<string, unknown>) => HTMLElement;
  PEEK_MS: number;
  peekers: (o: { markers: Map<string, unknown>; selectedId?: string | null; litId?: string | null }) => { id: string }[];
  duePeeks: (list: { id: string }[], times: Map<string, number>, now: number, random: () => number) => { id: string }[];
  placeIcon: (m: { type?: string; category?: string } | null) => string | null;
  PLACE_ICONS: string[];
  PLACE_GAP: [number, number];
  MOVES_ALONE: Record<"event" | "place", boolean>;
  MOVE_EVERY: number;
  MOVE_RETRY: number;
  HOP_MS: number;
  moveChosen: (mk: unknown) => number;
  restChosen: (mk: unknown) => void;
  movePlaces: (o: { markers: Map<string, unknown>; times: Map<string, number>; now: number; random?: () => number }) => string[];
  ensureLogo: (wrap: HTMLElement, chosen?: boolean) => void;
  glyphColor: (hex: string) => string;
  ariaLabelFor: (m: { title?: string; isLive?: boolean }, category: string, strings: { listing: string; live: string }) => string;
  comparePriority: (a: Item, b: Item) => number;
  overlapGroups: (items: Item[], minDist: number) => { head: Item; count: number }[];
  hiddenLabels: (labels: Label[], pad: number) => string[];
  FOCUS_CIRCLE: number;
  focusRadius: (w: number, h: number, frac?: number) => number;
  isDot: (x: number, y: number, cx: number, cy: number, r: number, keep?: boolean) => boolean;
};

let P: Pins;
let MAP_ZOOM: { PHOTO: number; GATES: Record<string, number>; LABELS: number };

beforeAll(() => {
  P = loadFrontend("map-v2-pins.tsx", {}, document).MapV2Pins as Pins;
  MAP_ZOOM = loadFrontend("map.tsx").MAP_ZOOM as typeof MAP_ZOOM;
});

describe("a photo fills the disc, a logo stays whole (founder, 2026-12-23)", () => {
  it("an event's cover photo and a person's picture fill the disc; a Contributor's logo does not", () => {
    expect(P.isPhoto({ coverPhoto: "https://img.test/braai.jpg" })).toBe(true);
    expect(P.isPhoto({ kind: "individual", profilePhoto: "https://img.test/me.jpg" })).toBe(true);
    expect(P.isPhoto({ kind: "organization", profilePhoto: "https://img.test/logo.png", coverPhoto: "https://img.test/c.jpg" })).toBe(false);
    expect(P.isPhoto({})).toBe(false);
    expect(P.isPhoto(null)).toBe(false);
  });

  it("the stylesheet fills a photo (cover, no padding) and keeps a logo whole (contain)", () => {
    const css = readFileSync(join(process.cwd(), "src/frontend/assets/map-v2.css"), "utf8");
    expect(css).toMatch(/\[data-mv2='logo'\] \{[^}]*object-fit: contain;/);
    expect(css).toMatch(/\[data-mv2='logo-wrap'\]\[data-photo\] \[data-mv2='logo'\] \{[^}]*padding: 0;[^}]*object-fit: cover;/);
    // a photo fills the whole disc, its coloured ring included (founder, 2026-12-23)
    expect(css).toMatch(/\[data-mv2='logo-wrap'\]\[data-photo\] \{\s*inset: 0;\s*\}/);
  });
});

describe("an event pin's drawn icon (founder, 2026-12-23: EmojiTwo, only a shadow beneath)", () => {
  const dir = join(process.cwd(), "src/frontend/assets/event-icons");
  const css = readFileSync(join(process.cwd(), "src/frontend/assets/map-v2.css"), "utf8");
  const event = { type: "event", category: "kids" };

  it("every event category has an icon, and there is no icon without a category", () => {
    const data = readFileSync(join(process.cwd(), "src/frontend/app/data.tsx"), "utf8");
    const block = data.slice(data.indexOf("const EVENT_CATEGORIES: Category[] = ["), data.indexOf("];", data.indexOf("const EVENT_CATEGORIES: Category[] = [")));
    const slugs = [...block.matchAll(/\{ id: '([a-z-]+)'/g)].map((m) => m[1]);
    expect(slugs).toHaveLength(17);
    expect([...P.EVENT_ICONS].sort()).toEqual([...slugs].sort());
    const files = readdirSync(dir).filter((f) => f.endsWith(".svg")).sort();
    expect(files).toEqual(slugs.map((s) => `${s}.svg`).sort());
  });

  it("an icon file holds shapes and flat colours only: no script, link, style, handler or outside file", () => {
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".svg"))) {
      const svg = readFileSync(join(dir, f), "utf8");
      expect(svg, f).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 64 64">/);
      expect(svg.replace('xmlns="http://www.w3.org/2000/svg"', ""), f).not.toMatch(/<script|<style|<image|<use|<foreignObject|href|url\(|https?:|\son[a-z]+=/i);
    }
  });

  it("only an event with a known category gets one; places, ideas and an unknown category keep their pins", () => {
    expect(P.eventIcon(event)).toMatch(/^\/assets\/event-icons\/kids\.svg\?v=/);
    expect(P.eventIcon({ type: "place", category: "outreach-missions" })).toBeNull();
    expect(P.eventIcon({ type: "event", category: "../secrets" })).toBeNull();
    expect(P.eventIcon({ type: "event" })).toBeNull();
    expect(P.eventIcon(null)).toBeNull();
  });

  it("an event with a photo has the icon too: the photo waits for the pin to be chosen", () => {
    expect(P.eventIcon({ ...event, coverPhoto: "https://img.test/braai.jpg" })).not.toBeNull();
    // the photo turns in only on a chosen pin whose photo has loaded; a broken one keeps the icon
    const chosen = "\\.mv2-pin--icon\\.is-selected\\.is-loaded:not\\(\\.is-broken\\):not\\(\\.is-noicon\\)";
    expect(css).toMatch(new RegExp(`${chosen} \\[data-mv2='disc'\\] \\{[^}]*visibility: visible;[^}]*animation: mv2-turn-in [^;]+ 1 backwards;`));
    expect(css).toMatch(/\.mv2-pin--icon:not\(\.is-noicon\) :is\(\[data-mv2='disc'\], \[data-mv2='tail'\], \[data-mv2='badge'\]\) \{\s*visibility: hidden;/);
  });

  it("a pin in view fetches its photo at the photo zoom only when it has no icon; a chosen pin always does", () => {
    const wrap = (icon: boolean) => {
      const el = document.createElement("div");
      el.innerHTML = `<div class="mv2-pin${icon ? " mv2-pin--icon" : ""}"><img data-mv2="logo" data-src="https://img.test/a.jpg"></div>`;
      return el;
    };
    const src = (el: HTMLElement) => el.querySelector("img")!.getAttribute("src");
    const [plain, seen, chosen] = [wrap(false), wrap(true), wrap(true)];
    P.ensureLogo(plain);
    P.ensureLogo(seen);
    P.ensureLogo(chosen, true);
    expect([src(plain), src(seen), src(chosen)]).toEqual(["https://img.test/a.jpg", null, "https://img.test/a.jpg"]);
  });

  it("the icon moves once on each of its pin's turns, never in a loop, and not at all under reduced motion", () => {
    const rules = [...css.matchAll(/^\s*(?:animation: )?mv2-(?:icon-hop|icon-shade|turn-out|turn-in) (.+)[;,]$/gm)].map((m) => m[1]);
    expect(rules).toHaveLength(8);
    for (const r of rules) {
      expect(r).toMatch(/^var\(--dur-(hop|base)\) .* 1( forwards| backwards)?$/);
      expect(r).not.toMatch(/infinite|\d(ms|s)\b/); // tokens only, so reduced motion takes them all to 0
    }
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*:root \{[^}]*--dur-hop: 0ms;/);
  });

  it("the events in the focus circle peek past their neighbours; nobody else does", () => {
    const mk = (id: string, o: { type?: string; dot?: boolean; dim?: boolean; hidden?: boolean; noicon?: boolean } = {}) => {
      const el = document.createElement("div");
      if (o.hidden) el.style.display = "none";
      el.innerHTML = `<div class="mv2-pin mv2-pin--icon${o.noicon ? " is-noicon" : ""}"${o.dim ? " data-dim" : ""}></div>`;
      return [id, { _ccId: id, _ccType: o.type ?? "event", _ccDot: !!o.dot, getElement: () => el }] as const;
    };
    const markers = new Map<string, unknown>([
      mk("a"), mk("b"), mk("place", { type: "place" }), mk("dot", { dot: true }),
      mk("faded", { dim: true }), mk("gated", { hidden: true }), mk("disc", { noicon: true }),
    ]);
    const ids = (o = {}) => P.peekers({ markers, ...o }).map((p) => p.id);
    expect(ids()).toEqual(["a", "b"]);
    expect(ids({ selectedId: "place" })).toEqual([]);
    expect(ids({ litId: "a" })).toEqual([]);
    expect(css).toMatch(new RegExp(`--dur-peek: ${P.PEEK_MS}ms;`));
    expect(css).toMatch(/\.maplibregl-marker\[data-peek\] \[data-mv2='icon'\] \{\s*animation: mv2-icon-peek var\(--dur-peek\) var\(--ease-enter\) 1;/);
    expect(css).toMatch(/\.maplibregl-marker\[data-peek\] \{\s*z-index: var\(--z-pin-peek\);/);
  });

  it("each event peeks first at a random moment 0 to 3 s in, then every 5 s, in its own time (founder, 2026-12-23)", () => {
    const [a, b] = [{ id: "a" }, { id: "b" }];
    const times = new Map<string, number>();
    const picks = [0, 1];
    const due = (list: { id: string }[], now: number) => P.duePeeks(list, times, now, () => picks.shift() ?? 0.5).map((p) => p.id);
    expect(due([a, b], 0)).toEqual([]);
    expect([times.get("a"), times.get("b")]).toEqual([0, 3000]); // the two ends of the random range
    expect(due([a, b], 250)).toEqual(["a"]);
    expect(due([a, b], 2999)).toEqual([]);
    expect(due([a, b], 3100)).toEqual(["b"]);
    expect(due([a, b], 4999)).toEqual([]);
    expect(due([a, b], 5100)).toEqual(["a"]); // 5 s after its first
    expect(due([a, b], 8000)).toEqual(["b"]); // a late tick never drifts the 5 s
    // out of the circle and back: a new first peek
    expect(due([b], 9000)).toEqual([]);
    expect(times.has("a")).toBe(false);
    expect(due([a, b], 9100)).toEqual([]);
    expect(times.get("a")).toBe(10600);
    // long overdue (the map was moving, the page was hidden): new first peeks, not everyone at once
    expect(due([a, b], 60000)).toEqual([]);
    expect([times.get("a"), times.get("b")]).toEqual([61500, 61500]);
  });

  it("the map credits the icons, and the credits page names the makers and the licence", () => {
    const map = readFileSync(join(process.cwd(), "src/frontend/app/map.tsx"), "utf8");
    expect(map).toContain("'/legal/credits.html'");
    expect(map).toContain("customAttribution: MAP_CREDITS");
    const page = readFileSync(join(process.cwd(), "src/frontend/legal/credits.html"), "utf8");
    for (const href of ["https://www.ranks.com/", "https://github.com/EmojiTwo/emojitwo", "https://creativecommons.org/licenses/by/4.0/"]) expect(page).toContain(`href="${href}"`);
    // one script, a file of our own beside it (the year at the foot); nothing inline
    expect(page.match(/<script[^>]*>/gi)).toEqual(['<script src="legal.js">']);
    expect(page).not.toMatch(/<style|\sstyle=|\son[a-z]+=/i);
  });
});

describe("a place pin's own icon (founder, 2026-12-31: black and white in its circle)", () => {
  const dir = join(process.cwd(), "src/frontend/assets/place-icons");
  const files = readdirSync(dir).filter((f) => f.endsWith(".svg")).sort();
  const deps = { lucideInner: () => '<path d="M0 0h1"/>', icon: "Church", hex: "#F2BD22", strings: { listing: "Listing", live: "Live" } };
  const place = { id: "p", type: "place", title: "Hall", category: "churches-ministries" };
  afterEach(() => vi.unstubAllGlobals());

  it("every place category has an icon, and there is no icon without a category", () => {
    const data = readFileSync(join(process.cwd(), "src/frontend/app/data.tsx"), "utf8");
    const from = data.indexOf("const PLACE_CATEGORIES: Category[] = [");
    const slugs = [...data.slice(from, data.indexOf("];", from)).matchAll(/\{ id: '([a-z-]+)'/g)].map((m) => m[1]);
    expect(slugs).toHaveLength(10);
    expect([...P.PLACE_ICONS].sort()).toEqual([...slugs].sort());
    expect(files).toEqual(slugs.map((s) => `${s}.svg`).sort());
    expect(P.placeIcon({ type: "event", category: "churches-ministries" })).toBeNull();
    expect(P.placeIcon({ type: "place", category: "../secrets" })).toBeNull();
    expect(P.placeIcon(null)).toBeNull();
  });

  it("a file holds shapes in the pin's one colour, and every movement waits to be started and plays once", () => {
    for (const f of files) {
      const svg = readFileSync(join(dir, f), "utf8");
      expect(svg.replace('xmlns="http://www.w3.org/2000/svg"', ""), f).not.toMatch(/<script|<style|<image|<use|<foreignObject|href|url\((?!#)|https?:|\son[a-z]+=/i);
      expect(svg, f).not.toMatch(/(fill|stroke)="(?!none|currentColor)/);
      expect(new DOMParser().parseFromString(svg, "image/svg+xml").documentElement.localName, f).toBe("svg"); // a slip in the file would leave the plain glyph
      const moves = svg.match(/<animate[^>]*>/g) ?? [];
      expect(moves.length, f).toBeGreaterThan(0);
      for (const m of moves) {
        expect(m, f).toContain('begin="indefinite"');
        expect(m, f).not.toContain("repeatCount");
      }
    }
  });

  it("the pin wears its category's icon once it is here; without it the pin keeps its glyph", async () => {
    const svg = readFileSync(join(dir, "churches-ministries.svg"), "utf8");
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (String(url).includes("churches") ? new Response(svg) : new Response("", { status: 404 }))));
    const [a, b, none] = [P.build(place, deps), P.build(place, deps), P.build({ ...place, category: "safe-spaces" }, deps)];
    await vi.waitFor(() => expect(b.querySelector("[data-mv2='place-icon']")).not.toBeNull());
    expect(a.querySelectorAll("[data-mv2='shape-svg'] > g")).toHaveLength(0);
    expect(none.querySelector("[data-mv2='place-icon']")).toBeNull();
    expect(none.querySelectorAll("[data-mv2='shape-svg'] > g")).toHaveLength(1);
    // in the middle of its circle
    const n = (el: Element, k: string) => Number(el.getAttribute(k));
    const icon = a.querySelector("[data-mv2='place-icon']")!;
    const ring = a.querySelector("[data-mv2='shape']")!;
    expect([n(icon, "x") + n(icon, "width") / 2, n(icon, "y") + n(icon, "height") / 2]).toEqual([n(ring, "cx"), n(ring, "cy")]);
  });

  it("each pin's copy has ids of its own, so a clip never reaches another pin's", async () => {
    const cut = files.map((f) => ({ category: f.slice(0, -4), svg: readFileSync(join(dir, f), "utf8") })).filter((f) => / id="/.test(f.svg));
    expect(cut.map((f) => f.category)).toEqual(["hospitality-cafes", "safe-spaces"]);
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(cut.find((f) => String(url).includes(f.category))!.svg)));
    for (const { category } of cut) {
      const pins = [P.build({ ...place, category }, deps), P.build({ ...place, category }, deps)];
      await vi.waitFor(() => expect(pins.every((p) => p.querySelector("[data-mv2='place-icon']"))).toBe(true));
      const ids = pins.map((p) => [...p.querySelectorAll("[data-mv2='place-icon'] [id]")].map((e) => e.id));
      expect(new Set(ids.flat()).size).toBe(ids.flat().length);
      pins.forEach((p, i) => {
        const used = [...p.querySelectorAll("[clip-path]")].map((e) => e.getAttribute("clip-path"));
        expect(used).toEqual(ids[i].map((id) => `url(#${id})`));
      });
    }
  });

  it("each place moves in its own time, 6 to 10 s apart; a dot, a faded, a hidden pin and an event never do", () => {
    const begun: string[] = [];
    const mk = (id: string, o: { type?: string; dot?: boolean; dim?: boolean; hidden?: boolean } = {}) => {
      const el = document.createElement("div");
      if (o.hidden) el.style.display = "none";
      el.innerHTML = `<div class="mv2-pin"${o.dim ? " data-dim" : ""}><svg data-mv2="place-icon"><animate/></svg></div>`;
      Object.assign(el.querySelector("animate")!, { beginElement: () => begun.push(id) });
      return [id, { _ccId: id, _ccType: o.type ?? "place", _ccDot: !!o.dot, getElement: () => el }] as const;
    };
    const markers = new Map<string, unknown>([mk("a"), mk("b"), mk("dot", { dot: true }), mk("faded", { dim: true }), mk("gated", { hidden: true }), mk("event", { type: "event" })]);
    const times = new Map<string, number>();
    const at: Record<string, number[]> = {};
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let now = 0; now < 600_000; now += 250) for (const id of P.movePlaces({ markers, times, now, random })) (at[id] ??= []).push(now);
    expect(Object.keys(at).sort()).toEqual(["a", "b"]);
    expect(begun).toHaveLength(at.a.length + at.b.length);
    for (const id of ["a", "b"]) {
      const gaps = at[id].slice(1).map((t, i) => t - at[id][i]);
      expect(P.PLACE_GAP).toEqual([6000, 10000]);
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(5750); // the clock ticks four times a second
      expect(Math.max(...gaps)).toBeLessThanOrEqual(10250);
      expect(new Set(gaps).size).toBeGreaterThan(5);
    }
    expect(at.a).not.toEqual(at.b);
  });

  it("a pin moves only while it is chosen: at once, then every 6 s, or a pause after a longer movement; let go, it rests (founder, 2027-01-01)", () => {
    const css = readFileSync(join(process.cwd(), "src/frontend/assets/map-v2.css"), "utf8");
    vi.useFakeTimers();
    const did: string[] = [];
    const mk = (type: string, inner = "") => {
      const el = document.createElement("div");
      el.innerHTML = `<div class="mv2-pin">${inner}</div>`;
      el.querySelectorAll("animate").forEach((a) => Object.assign(a, { beginElement: () => did.push("begin"), endElement: () => did.push("end") }));
      return { _ccType: type, getElement: () => el };
    };
    const icon = (dur: number) => `<svg data-mv2="place-icon"><animate dur="${dur}s"/></svg>`;
    expect(P.MOVES_ALONE).toEqual({ event: false, place: false });
    expect(P.MOVE_EVERY).toBe(6000);
    expect(P.moveChosen(mk("place", icon(1.9)))).toBe(6000);
    expect(P.moveChosen(mk("place", icon(6.7)))).toBe(7700);
    expect(did).toEqual(["begin", "begin"]);
    expect(P.moveChosen(mk("place"))).toBe(P.MOVE_RETRY); // its drawing is still on the way
    expect(P.moveChosen(undefined)).toBe(P.MOVE_RETRY);
    const event = mk("event");
    expect(P.moveChosen(event)).toBe(6000);
    expect(event.getElement().hasAttribute("data-move")).toBe(true);
    vi.advanceTimersByTime(P.HOP_MS);
    expect(event.getElement().hasAttribute("data-move")).toBe(false);
    expect(P.HOP_MS).toBe(["base", "hop"].reduce((n, k) => n + Number(css.match(new RegExp(`--dur-${k}: (\\d+)ms;`))![1]), 0));
    P.restChosen(mk("place", icon(1.9)));
    expect(did.at(-1)).toBe("end");
    vi.useRealTimers();
  });

  it("the credits page names both libraries and links their licences, which are there", () => {
    const page = readFileSync(join(process.cwd(), "src/frontend/legal/credits.html"), "utf8");
    for (const href of ["https://animateicons.in", "https://lucide.dev", "https://phosphoricons.com"]) expect(page).toContain(`href="${href}"`);
    expect(page).toContain('href="../assets/place-icons/LICENSE.txt"');
    const licence = readFileSync(join(dir, "LICENSE.txt"), "utf8");
    for (const who of ["2025 Avijit Dey", "2026 Lucide Icons and Contributors", "2013-present Cole Bemis", "2023 Phosphor Icons"]) expect(licence).toContain(`Copyright (c) ${who}`);
  });
});

describe("which zoom shows the logo (D8)", () => {
  it("the photo zoom lives next to the other zoom rules in map.tsx and sits inside 13-15", () => {
    expect(MAP_ZOOM.PHOTO).toBeGreaterThanOrEqual(13);
    expect(MAP_ZOOM.PHOTO).toBeLessThanOrEqual(15);
  });

  it("below the photo zoom a pin is a glyph pin, at and above it a logo pin", () => {
    expect(P.photoShown(14.99, 15, false)).toBe(false);
    expect(P.photoShown(15, 15, false)).toBe(true);
    expect(P.photoShown(17, 15, false)).toBe(true);
  });

  it("the selected pin always shows its logo, at any zoom", () => {
    expect(P.photoShown(6, 15, true)).toBe(true);
  });
});

describe("glyph colour on a category fill", () => {
  const hexes = [...new Set([...readFileSync(join(process.cwd(), "src/frontend/app/data.tsx"), "utf8").matchAll(/hex: '(#[0-9A-Fa-f]{6})'/g)].map((m) => m[1]))];

  it("picks white on a dark fill and near-black on a light one", () => {
    expect(P.glyphColor("#212121")).toBe("#FFFFFF");
    expect(P.glyphColor("#F2BD22")).toBe("#0A0908"); // the crown gold: white would be 1.7:1
    expect(P.glyphColor("#2ECC71")).toBe("#0A0908");
  });

  it("reads at 4.5:1 or better on every one of the 23 category colours", () => {
    expect(hexes.length).toBe(23);
    const lum = (hex: string) => {
      const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
    };
    for (const h of hexes) {
      const g = P.glyphColor(h);
      const [a, b] = [lum(g), lum(h)];
      const r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      expect(r, `${h} with ${g}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("the pin's accessible name", () => {
  it("is '{name}, {category}', with 'live now' for a live event", () => {
    const S = loadFrontend("map-v2-strings.tsx").MapV2Strings as { pin: { listing: string; live: string } };
    expect(P.ariaLabelFor({ title: "Anchor Church" }, "Churches", S.pin)).toBe("Anchor Church, Churches");
    expect(P.ariaLabelFor({ title: "Sunday Celebration", isLive: true }, "Church Services", S.pin)).toBe("Sunday Celebration, Church Services, live now");
    expect(P.ariaLabelFor({}, "", S.pin)).toBe("Listing");
  });
});

describe("priority: upcoming event, then recent activity, never popularity", () => {
  const at = (id: string, extra: Partial<Item> = {}): Item => ({ id, x: 0, y: 0, title: id, ...extra });

  it("selected first; then an upcoming event (soonest first); then the most recent activity; then the name", () => {
    const list = [
      at("quiet-b"),
      at("active", { lastActivityAt: 2000 }),
      at("soon", { nextEventAt: 100 }),
      at("later", { nextEventAt: 900 }),
      at("quiet-a"),
      at("selected", { selected: true }),
    ];
    expect(list.sort(P.comparePriority).map((i) => i.id)).toEqual(["selected", "soon", "later", "active", "quiet-a", "quiet-b"]);
  });
});

describe("overlap badges (+N)", () => {
  it("no group when pins are apart", () => {
    expect(P.overlapGroups([{ id: "a", x: 0, y: 0 }, { id: "b", x: 100, y: 100 }], 28)).toEqual([]);
  });

  it("two pins within the distance form one group headed by the higher-priority pin", () => {
    const g = P.overlapGroups([{ id: "a", x: 10, y: 10, title: "a" }, { id: "b", x: 20, y: 12, title: "b", nextEventAt: 5 }], 28);
    expect(g).toHaveLength(1);
    expect(g[0].count).toBe(2);
    expect(g[0].head.id).toBe("b"); // it has an upcoming event
  });

  it("is single-link: a chain a-b-c counts as one group of three, a far pin stays out", () => {
    const g = P.overlapGroups([
      { id: "a", x: 0, y: 0, title: "a" }, { id: "b", x: 25, y: 0, title: "b" }, { id: "c", x: 50, y: 0, title: "c" }, { id: "far", x: 400, y: 400, title: "far" },
    ], 28);
    expect(g).toHaveLength(1);
    expect(g[0].count).toBe(3);
  });
});

describe("label collisions", () => {
  const lab = (id: string, x: number, extra: Partial<Label> = {}): Label => ({ id, x, y: 0, w: 60, h: 14, title: id, ...extra });

  it("keeps non-overlapping labels", () => {
    expect(P.hiddenLabels([lab("a", 0), lab("b", 100)], 2)).toEqual([]);
  });

  it("hides the lower-priority label of an overlapping pair", () => {
    expect(P.hiddenLabels([lab("a", 0), lab("b", 30, { nextEventAt: 1 })], 2)).toEqual(["a"]);
  });

  it("never hides the selected pin's label", () => {
    expect(P.hiddenLabels([lab("a", 0, { nextEventAt: 1 }), lab("sel", 30, { selected: true })], 2)).toEqual(["a"]);
    expect(P.hiddenLabels([lab("sel", 0, { selected: true }), lab("b", 30, { nextEventAt: 1 })], 2)).toEqual(["b"]);
  });
});

describe("focus circle: a pin outside it is a dot (founder, 2026-12-16)", () => {
  it("the circle fills 1/6 of the SHORTER side of the map", () => {
    expect(P.FOCUS_CIRCLE).toBeCloseTo(1 / 6, 10);
    expect(P.focusRadius(390, 844)).toBeCloseTo(65, 5);
    expect(P.focusRadius(1440, 900)).toBeCloseTo(150, 5);
    expect(P.focusRadius(844, 390)).toBeCloseTo(65, 5);
  });

  it("a bad size or share never gives a negative or NaN radius", () => {
    expect(P.focusRadius(0, 800)).toBe(0);
    expect(P.focusRadius(NaN, 800)).toBe(0);
    expect(P.focusRadius(300, 300, -1)).toBeCloseTo(50, 5);
  });

  it("inside the circle is a full pin, outside is a dot, and the edge itself stays full", () => {
    const r = P.focusRadius(390, 844);
    expect(P.isDot(195, 422, 195, 422, r)).toBe(false);
    expect(P.isDot(195 + r, 422, 195, 422, r)).toBe(false);
    expect(P.isDot(195 + r + 1, 422, 195, 422, r)).toBe(true);
    expect(P.isDot(195 + r * 0.8, 422 + r * 0.8, 195, 422, r)).toBe(true);
  });

  it("a pin that is kept (chosen or lit) is never a dot", () => {
    expect(P.isDot(5000, 5000, 195, 422, 65, true)).toBe(false);
  });
});

describe("a Moment rings the map too (founder, 2026-12-26)", () => {
  const pin = (m: Record<string, unknown>) => P.build({ id: "p", title: "Sunrise Radio", ...m }, { hex: "#7040b5", icon: "MapPin", lucideInner: () => "", strings: { listing: "Listing", live: "Live", here: "Here now" } });
  const ringed = (m: Record<string, unknown>) => !!pin(m).querySelector("[data-mv2='pin-moment-ring']");
  it("on a place and on the spot somebody is out at, and only while there is one", () => {
    expect(ringed({ type: "place", moment: "new" })).toBe(true);
    expect(ringed({ type: "contributor", popUp: { id: "u" }, moment: "new" })).toBe(true);
    expect(ringed({ type: "place", moment: "" })).toBe(false);
    expect(ringed({ type: "place" })).toBe(false);
  });
  it("is part of the icon, on the centre of the circle it goes round, so it shrinks and grows with it (founder, 2026-12-27)", () => {
    for (const m of [{ type: "place" }, { type: "event" }, { type: "contributor", popUp: { id: "u" } }]) {
      const ring = pin({ ...m, moment: "new" }).querySelector("[data-mv2='body'] > [data-mv2='pin-moment-ring']")!;
      const box = Number(ring.getAttribute("width"));
      const circle = ring.querySelector("circle")!;
      expect([ring.getAttribute("height"), ring.getAttribute("viewBox")]).toEqual([String(box), `0 0 ${box} ${box}`]);
      expect([circle.getAttribute("cx"), circle.getAttribute("cy")]).toEqual([String(box / 2), String(box / 2)]);
    }
  });
  it("a dot wears a ring of its own", () => {
    const css = readFileSync(join(process.cwd(), "src/frontend/assets/map-v2.css"), "utf8");
    const from = css.indexOf(".mv2-pin[data-moment-unread]::after {");
    expect(from).toBeGreaterThan(0);
    expect(css.slice(from, css.indexOf("}", from))).toContain("var(--accent-ink)");
  });
  it("stays once it was seen, and says so (founder, 2026-12-27)", () => {
    const seen = pin({ type: "place", moment: "seen" });
    expect(seen.querySelector("[data-mv2='pin-moment-ring']")).not.toBeNull();
    expect([seen.hasAttribute("data-moment-seen"), seen.hasAttribute("data-moment-unread")]).toEqual([true, false]);
    const css = readFileSync(join(process.cwd(), "src/frontend/assets/map-v2.css"), "utf8");
    const from = css.indexOf(".mv2-pin[data-moment-seen]::after {");
    expect(css.slice(from, css.indexOf("}", from))).toContain("var(--moment-seen)");
  });
});
