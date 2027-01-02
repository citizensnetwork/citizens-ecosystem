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
const P = loadFrontend("page-look-lib.tsx", { CCLook: C, CCStudio: L, CCPortal: Portal }).PageLookLib as Any;

const pic = (n: string) => `https://img.example.org/${n}.jpg`;
const group = (surface: string, part: string, options: string[], more: Any = {}) => ({ surface, part, options, show: options, chosen: false, most: null, titles: {}, ...more });
const groups = [
  group("page", "section", ["places", "events", "about", "gallery"]), group("contributor", "section", ["gallery", "events"]),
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
    expect(Portal.withOwn(theirs, "place", place.look)).toBe(theirs);
    const own = Portal.withOwn(theirs, "place", { sections: ["events"], titles: { events: "On air" }, buttons: null });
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
      { surface: "page", part: "section", keys: ["events", "places", "about", "gallery"], titles: {} }, { surface: "contributor", part: "section", keys: ["events", "gallery"], titles: {} },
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

// Founder, 2026-12-29: "two hero buttons ... and have the rest of the buttons interchangeable", and an event's order chosen while it is made (migration 237).
describe("once every button and an event can be put in order", () => {
  const all = [
    ...groups.filter((g) => g.surface !== "contributor" || g.part !== "button"),
    group("contributor", "button", ["message", "volunteer", "website", "save", "directions"], { most: 2, show: ["message", "volunteer"] }), group("contributor", "rest", ["save", "directions", "message", "website"]),
    group("place", "rest", ["directions", "contact", "message"]),
    group("event", "section", ["details", "updates", "gallery", "events", "posts", "socials"], { show: ["details", "updates", "gallery"] }), group("event", "button", ["consider", "directions", "message"], { most: 2, show: ["consider", "directions"] }), group("event", "rest", ["consider", "directions", "message"]),
  ];
  const live = P.begin("contributor", org, all);
  it("starts with the two that do stand first today", () => {
    expect(live.first).toEqual(["save", "directions"]);
    expect(P.arranged("event", null, all)).toMatchObject({ order: ["details", "updates", "gallery", "events", "posts", "socials"], off: ["events", "posts", "socials"], first: ["consider", "directions"], away: [] });
    expect(P.toSave(live, live, all)).toEqual([]);
  });
  it("keeps the main two with an order of the others, on the map and on the page", () => {
    const sent = P.toSave({ ...live, rest: ["website", "save", "directions", "message"], away: ["message"] }, live, all);
    expect(sent).toEqual([
      { surface: "contributor", part: "button", keys: ["save", "directions"] }, { surface: "contributor", part: "rest", keys: ["website", "save", "directions"] }, { surface: "profile", part: "button", keys: ["website"] },
    ]);
  });
  it("keeps of an event only what is its own, and what it says about itself can't be put away", () => {
    const usual = P.arranged("event", null, all);
    expect(P.asSetOut(usual, "event", all)).toEqual({ sections: null, buttons: null, rest: null });
    const own = P.asSetOut({ ...usual, order: ["gallery", "details", "updates", "events", "posts", "socials"], off: ["events", "posts"] }, "event", all);
    expect(own).toEqual({ sections: ["gallery", "details", "updates", "socials"], buttons: null, rest: null });
    expect(P.arranged("event", { sections: ["socials"] }, all).order.slice(0, 3)).toEqual(["details", "updates", "socials"]);
  });
  it("puts what an event says about itself over an order from before that was a choice, so it is never under a row of videos", () => {
    expect(Portal.eventParts({ event: { section: { show: ["socials", "gallery"], chosen: true } } })).toEqual(["details", "updates", "socials", "gallery"]);
    expect(Portal.eventParts(Portal.withOwn(null, "event", { sections: ["gallery", "updates", "details", "socials"] }))).toEqual(["gallery", "updates", "details", "socials"]);
  });
  it("shows a button only while it is in the order they gave them", () => {
    const shown = { event: { button: { show: ["message"], most: 2, chosen: true }, rest: { show: ["website", "directions"], chosen: true } } };
    expect(Portal.buttons(shown, "event", ["consider", "directions", "message", "website"])).toEqual({ first: ["message"], rest: ["website", "directions"] });
  });
});

describe("what is ticked waits on this device", () => {
  const live = P.begin("contributor", org, groups) as Any;
  it("keeps only the parts that differ, and puts them in the look as it is live by then", () => {
    const kept = JSON.parse(JSON.stringify(P.toKeep({ ...live, words: "Ticked.", order: ["events", ...live.order.filter((k: string) => k !== "events")] }, live)));
    expect(Object.keys(kept.parts)).toEqual(["words", "order"]);
    const since = { ...live, colour: "#c83a2a" };                     // changed somewhere else in the meantime
    const back = P.resume(since, kept);
    expect(back).toMatchObject({ words: "Ticked.", colour: "#c83a2a" });
    expect(back.order[0]).toBe("events");
    expect(P.changed(back, since)).toEqual(["words", "order"]);
  });
  it("takes nothing in that has not the right shape, and loses no part that came since", () => {
    for (const wrong of [null, "x", 3, [], {}, { parts: null }, { parts: { words: { words: 5 }, photo: { covers: [{ no: 1 }], plain: "yes", gallery: [2] }, order: { order: "events", names: null, off: [1] } } }]) expect(P.resume(live, wrong)).toEqual(live);
    const back = P.resume(live, { parts: { order: { order: ["gallery", "gone"], off: ["gone"] } } });
    expect(back.order).toEqual(["gallery", "places", "events", "about"]);
    expect(back.off).toEqual([]);
  });
});

describe("one look on more places", () => {
  it("brings the colour, the order and the buttons; the logo, the photos and the words stay", () => {
    const d = { ...P.begin("place", place, groups), colour: "#c83a2a", order: ["events", "gallery", "posts"], first: ["message", "directions"], logo: pic("mine"), words: "Mine." };
    const other = { ...place, id: "p2", look: { logo_url: pic("theirs"), colour: null, plain: false, focus: null, sections: null, titles: {}, buttons: null } as Any, logo: pic("theirs") };
    expect(P.likeThis(d, other, groups)).toMatchObject({ logo_url: pic("theirs"), colour: "#c83a2a", sections: ["events", "gallery", "posts"], buttons: ["message", "directions"], plain: false });
    // and what it had before is kept in the same shape, to go back to
    expect(P.asPlaceLook(P.begin("place", other, groups), other, groups)).toMatchObject({ logo_url: pic("theirs"), colour: null, sections: null, buttons: null });
  });
});

describe("whole looks", () => {
  const study = { ratio: 1.5, colours: ["#c83a2a"], light: 0.4, at: { x: 0.7, y: 0.3 } };
  const one = (colour: string) => ({ colour, accent: "", ground: "" });
  const made = (more: Any = {}) => ({ photos: [pic("a"), pic("b")], studies: { [pic("a")]: study }, colours: [one("#1f5f66"), one("#c83a2a")], seen: ["events", "gallery", "about"], can: ["message", "website"], coloured: true, most: 5, logo: pic("logo"), ...more });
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
