/**
 * How an organisation and each of its places look (`look.tsx`, `page-look-lib.tsx`; founder, 2026-12-29: "easy to look great", and places
 * "need their own relationship and personality"): the rules, without the screen. The screen itself: e2e/page-look.spec.ts.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { loadExplore, NOW, w } from "./support/exploreScreens";
import { loadFrontend } from "./support/loadFrontend";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
loadExplore();
const C = w.CCLook as Any;
const E = w.ExploreLib as Any;
const Portal = w.CCPortal as Any;
const L = loadFrontend("studio-lib.tsx", w).CCStudio as Any;
const P = loadFrontend("page-look-lib.tsx", { CCLook: C, CCStudio: L }).PageLookLib as Any;

const pic = (n: string) => `https://img.example.org/${n}.jpg`;
const group = (surface: string, part: string, options: string[], more: Any = {}) => ({ surface, part, options, show: options, chosen: false, most: null, titles: {}, ...more });
const groups = [
  group("profile", "section", ["places", "events", "about", "gallery"]), group("contributor", "section", ["gallery", "events"]),
  group("contributor", "button", ["message", "volunteer", "website"], { most: 2, show: ["message", "volunteer"] }), group("profile", "button", ["message", "website"]),
  group("place", "section", ["gallery", "events", "posts"]), group("place", "button", ["directions", "contact", "message"], { most: 2, show: ["directions", "contact"] }),
];
const org = { id: "c1", name: "Hope", kind: "organization", bio: "Hi.", profilePhoto: pic("logo"), gallery: [pic("g")], coverPhotos: [{ url: pic("a") }, { url: pic("b") }], coverPhoto: pic("a"), pageColour: "#1f5f66", pagePlain: false };
const place = { id: "p1", name: "Hall", organizerId: "c1", description: "A hall.", coverPhoto: pic("p"), gallery: [pic("q")], look: null as Any | null, logo: "", pageColour: "", pagePlain: false, coverFocus: null };

describe("a colour", () => {
  it("brings black or white words that can be read on it, whichever it is", () => {
    const part = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    const lum = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => part(parseInt(hex.slice(i, i + 2), 16))); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
    const black = lum("#0a0908");
    for (const c of ["#1f5f66", "#f2bd22", "#ffffff", "#000000", "#c83a2a", "#7f7f7f", "#d3ab7d"]) {
      const on = String(C.colour(c)["--own-on"]);
      const words = /ink/.test(on) ? "#0a0908" : /white/.test(on) ? "#ffffff" : on;
      expect(contrast(c, words), c + " " + on).toBeGreaterThanOrEqual(4.3);
    }
    expect(black).toBeLessThan(0.01);
  });
  it("is a place's own, else its organisation's, else nobody's", () => {
    expect(C.toneOf({ pageColour: "#111111" }, org)).toBe("#111111");
    expect(C.toneOf({ pageColour: "" }, org)).toBe("#1f5f66");
    expect(C.toneOf(null, null)).toBe("");
  });
});

describe("a place starts as its organisation looks", () => {
  const row = (p: Any, more: Any = {}) => E.rowFor("place", { ...p, category: "church", status: "published", ...more }, NOW, [org]);
  it("wears its colour and logo until it has its own", () => {
    expect(row(place)).toMatchObject({ tone: "#1f5f66", pic: pic("logo"), cover: pic("p") });
    expect(row({ ...place, pageColour: "#c83a2a", logo: pic("own") })).toMatchObject({ tone: "#c83a2a", pic: pic("own"), whole: true });
  });
  it("can stand on colour and logo alone, without losing its photos", () => {
    expect(row({ ...place, pagePlain: true }).cover).toBe("");
    expect(row({ ...place, coverPhoto: "", gallery: [] }).cover).toBe(pic("a"));
  });
  it("lends its look to an event of the same people there, and to nobody else's", () => {
    const own = { ...place, pageColour: "#c83a2a", logo: pic("own") };
    const event = (by: string) => E.rowFor("event", { id: "e1", title: "Supper", organizerId: by, placeId: "p1", category: "church", startsAt: new Date(NOW + 9e7).toISOString(), status: "published" }, NOW, [org, { id: "c2", name: "Friends", pageColour: "#223344", profilePhoto: "" }], [own]);
    expect(event("c1")).toMatchObject({ tone: "#c83a2a", pic: pic("own") });
    expect(event("c2")).toMatchObject({ tone: "#223344", pic: "" });
  });
  it("keeps the spot of the photo it was put on, and forgets it for another", () => {
    const look = { focus: { url: pic("p"), x: 0.2, y: 0.4, r: 1.5 } };
    expect(C.ofPlace(look, pic("p")).coverFocus).toEqual({ x: 0.2, y: 0.4, r: 1.5 });
    expect(C.ofPlace(look, pic("q")).coverFocus).toBeNull();
  });
  it("shows its rows and buttons in its own order, and follows its organisation where it chose none", () => {
    const theirs = { place: { section: { show: ["gallery", "events"], most: null }, button: { show: ["message"], most: 2 } } };
    expect(Portal.withPlace(theirs, place)).toBe(theirs);
    const own = Portal.withPlace(theirs, { look: { sections: ["events"], titles: { events: "On air" }, buttons: null } });
    expect(Portal.chosenOrder(own, "place")).toEqual({ keys: ["events"], titles: { events: "On air" } });
    expect(own.place.button).toBe(theirs.place.button);
  });
});

describe("the editor's draft", () => {
  it("of a place that chose nothing changes nothing, so it goes on following its organisation", () => {
    const d = P.begin("place", place, groups);
    expect(d.order).toEqual(["gallery", "events", "posts"]);
    expect(P.asPlaceLook(d, place, groups)).toEqual({ logo_url: null, colour: null, plain: false, focus: null, sections: null, titles: {}, buttons: null });
  });
  it("of a place keeps only what is its own", () => {
    const d = { ...P.begin("place", place, groups), colour: "#c83a2a", order: ["events", "gallery", "posts"], off: ["posts"], names: { events: "On air", gallery: " " }, first: ["message"] };
    const look = P.asPlaceLook(d, place, groups);
    expect(look).toMatchObject({ colour: "#c83a2a", sections: ["events", "gallery"], titles: { events: "On air" }, buttons: ["message"] });
    const again = P.begin("place", { ...place, look }, groups);
    expect([again.order, again.off, again.names, again.first]).toEqual([["events", "gallery", "posts"], ["posts"], { events: "On air" }, ["message"]]);
  });
  it("of an organisation saves only the choices that changed, each on the surfaces that have it", () => {
    const live = P.begin("contributor", org, groups);
    expect(P.toSave(live, live, groups)).toEqual([]);
    const d = { ...live, order: ["events", "places", "about", "gallery"] };
    expect(P.toSave(d, live, groups)).toEqual([
      { surface: "profile", part: "section", keys: ["events", "places", "about", "gallery"], titles: {} }, { surface: "contributor", part: "section", keys: ["events", "gallery"], titles: {} },
    ]);
  });
  it("is drawn from what every page reads, and Before is the live one", () => {
    const live = P.begin("contributor", org, groups);
    const d = { ...live, colour: "#c83a2a", covers: P.coverFirst(live.covers, pic("b")) };
    expect(P.asItem("contributor", d, org, groups)).toMatchObject({ pageColour: "#c83a2a", coverPhoto: pic("b"), coverPhotos: [{ url: pic("b") }, { url: pic("a") }] });
    expect(P.asItem("contributor", live, org, groups)).toMatchObject({ pageColour: "#1f5f66", coverPhoto: pic("a") });
    expect(P.changed(d, live)).toEqual(["photo", "colour"]);
    expect(P.changed({ ...d, ...P.putBack("photo", live) }, live)).toEqual(["colour"]);
  });
  it("offers no colour before the database can keep one", () => {
    expect(P.styled("contributor", { ...org, pageColour: undefined })).toBe(false);
    expect(P.styled("place", { ...place, look: undefined })).toBe(false);
    expect(P.styled("place", place)).toBe(true);
  });
});

describe("whole looks", () => {
  const study = { ratio: 1.5, colours: ["#c83a2a"], light: 0.4, at: { x: 0.7, y: 0.3 } };
  const made = (more: Any = {}) => ({ photos: [pic("a"), pic("b")], studies: { [pic("a")]: study }, colours: ["#1f5f66", "#c83a2a"], seen: ["events", "gallery", "about"], can: ["message", "website"], coloured: true, most: 5, logo: pic("logo"), ...more });
  const live = P.begin("contributor", org, groups);
  it("open only with something that is there, with buttons that lead somewhere", () => {
    for (let round = 0; round < 4; round += 1) for (const l of P.looks(live, made(), round)) {
      expect(["events", "gallery", "about", "plain", "colour"]).toContain(l.id);
      if (["events", "gallery", "about"].includes(l.id)) expect(l.draft.order[0]).toBe(l.id);
      expect(l.draft.first.every((b: string) => made().can.includes(b))).toBe(true);
      expect(l.draft.order.slice().sort()).toEqual(live.order.slice().sort());
    }
  });
  it("are told apart by their names, also when there is one thing to open with", () => {
    const ids = P.looks(live, made({ seen: ["gallery"] }), 0).map((l: Any) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("are not made of nothing", () => { expect(P.looks({ ...live, covers: [] }, made({ photos: [], colours: [], seen: [] }), 0)).toEqual([]); });
  it("put the photo where the eye goes in it, unless its owner chose the spot", () => {
    expect(P.coverFirst([], pic("a"), study)[0].focus).toEqual({ x: 0.7, y: 0.3, r: 1.5 });
    expect(P.coverFirst([{ url: pic("a"), focus: { x: 0, y: 0, r: 1 } }], pic("a"), study)[0].focus).toEqual({ x: 0, y: 0, r: 1 });
  });
});

describe("the order", () => {
  let order: string[];
  beforeEach(() => { order = ["places", "past", "events", "gallery"]; });
  it("moves among the rows that show; an empty one stays behind the one it stood behind", () => {
    expect(P.moveTo(order, ["places", "events", "gallery"], 0, 2)).toEqual(["events", "gallery", "places", "past"]);
    expect(P.moveTo(order, ["places", "events", "gallery"], 0, 9)).toBe(order);
  });
});
