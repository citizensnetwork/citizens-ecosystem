/** The words a listing carries (`tags-lib.tsx`) and the admin's table (`desk-lib.tsx`), with the words migration 234 really adds, and Explore's own rules. */
import { beforeEach, describe, expect, it } from "vitest";
import { loadExplore, w as win } from "./support/exploreScreens";
import { loadFrontend } from "./support/loadFrontend";
import { TABLES } from "./support/tagBook";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
loadExplore();
const T = win.CCTags as Any;
const E = win.ExploreLib as Any;
const D = loadFrontend("desk-lib.tsx", { CCTags: T, ExploreLib: E }).DeskLib as Any;
const book = T.bookOf(TABLES.tag_groups, TABLES.tags, TABLES.tag_rules, TABLES.listing_hints);
const NOW = Date.parse("2026-12-29T10:00:00+02:00");
const put = (id: string, more: Any) => ({ id, part: "find", ...more });
const event = (more: Any = {}) => ({ id: "e1", title: "Table night", category: "marriage-family", location: "12 Main Road, Hatfield, Pretoria", startsAt: "2027-01-05T16:00:00Z", endsAt: "2027-01-05T18:00:00Z", ...more });
const rowOf = (item: Any, type = "event") => E.rowFor(type, item, NOW, []);

beforeEach(() => T.forget(book, new Map()));

describe("the words of the list", () => {
  it("each part of Explore a word fills is a part Explore has, and every part tags can fill has a word", () => {
    const fills = new Set(book.words.flatMap((x: Any) => x.fills));
    expect([...fills].filter((x) => !E.TAG_PARTS.includes(x))).toEqual([]);
    expect(E.TAG_PARTS.filter((x: string) => !fills.has(x))).toEqual([]);
    for (const id of [...E.TAG_PARTS, ...E.OWN_PARTS]) expect(E.partName(id), id).not.toBe(id);
  });
  it("finds a word by its name or by what people call it, and keeps somebody's own as text", () => {
    expect(T.find(book, "event", "hik")[0]).toBe("run-walk");
    expect(T.own(book, "event", "find", "  soup   swap ")).toBe("+Soup swap");
    expect(T.own(book, "event", "find", "games")).toBe("games");
    expect(T.own(book, "event", "find", "x")).toBe("");
    expect(T.own(book, "event", "find", "<b>hi</b>")).not.toMatch(/[<>/]/);
  });
  it("puts a word in and out, and never more than there may be", () => {
    expect(T.flip(["games"], "kids", 2)).toEqual(["games", "kids"]);
    expect(T.flip(["games", "kids"], "market", 2)).toEqual(["games", "kids"]);
    expect(T.flip(["+Soup swap"], "+soup swap", 2)).toEqual([]);
  });
  it("changes only the rows that differ, and remembers a word of the list that was taken off", () => {
    const rows = [
      { id: "1", part: "find", key: "games", own: null, state: "on" }, { id: "2", part: "find", key: null, own: "Soup swap", state: "on" },
      { id: "3", part: "find", key: "market", own: null, state: "off" },
    ];
    expect(T.changesTo(rows, { find: ["market", "kids"], know: ["+Bring a chair"] })).toEqual({ gone: ["2"], off: ["1"], on: ["3"], fresh: [{ part: "find", key: "kids" }, { part: "know", own: "Bring a chair" }] });
    expect(T.changesTo(rows, { find: ["games", "+Soup swap"], know: [] })).toEqual({ gone: [], off: [], on: [], fresh: [] });
  });
});

describe("Explore reads them", () => {
  it("a tag brings a listing to its parts and search finds it by the word; a word taken off does not", () => {
    expect(E.partsOf(rowOf(event()), NOW)).toEqual(["search", "days"]);
    T.forget(book, new Map([["event:e1", [put("1", { key: "eat-together" }), put("2", { key: "quiet", off: true }), put("3", { own: "Soup swap" })]]]));
    const r = rowOf(event());
    expect(E.partsOf(r, NOW)).toEqual(expect.arrayContaining(["friends", "search", "days"]));
    expect(E.partsOf(r, NOW)).not.toContain("quiet");
    expect(E.searchRows([r], "soup").length).toBe(1);
  });
  it("one that is still being made carries what its form holds, and an owner's word that is on the list counts as it", () => {
    expect(E.partsOf(rowOf(event({ words: { find: ["+Hiking"], know: [] } })), NOW)).toContain("run");
  });
  it("an event is never a business or an artist, whatever it is tagged", () => {
    const tagged = { words: { find: ["handmade", "live-music"], know: [] } };
    expect(E.partsOf(rowOf(event(tagged)), NOW)).not.toEqual(expect.arrayContaining(["biz"]));
    expect(E.isArtist(rowOf(event(tagged)))).toBe(false);
    expect(E.isArtist(rowOf({ id: "c1", name: "The band", ...tagged }, "contributor"))).toBe(true);
  });
  it("helpers, services and working together stay their owner's own call", () => {
    const all = { words: { find: book.words.map((x: Any) => x.key), know: [] } };
    const parts = E.partsOf(rowOf(event(all)), NOW);
    for (const id of E.OWN_PARTS) expect(parts).not.toContain(id);
  });
  it("without the database change nothing is carried", () => {
    T.forget();
    expect(rowOf(event({ words: { find: ["games"], know: [] } })).fills).toEqual([]);
  });
});

describe("the admin's table", () => {
  const lines = (words = new Map()) => {
    T.forget(book, words);
    const rows = E.rowsOf({ events: [event({ createdAt: "2026-12-27T08:00:00Z", description: "Board games and supper" })], places: [{ id: "p1", name: "The garden", category: "hospitality-cafes", address: "Lynnwood, Pretoria", coverPhoto: "https://a.example/1.jpg", lat: -25.7, lng: 28.2, createdAt: "2026-09-01T08:00:00Z" }], contributors: [] }, [], NOW, null);
    return D.linesOf(rows, (r: Any) => (r.id === "e1" ? "Board games and supper" : ""), words, book, new Map([["place:p1", { views: 7, taps: 2, connects: 1 }]]), NOW);
  };
  const names = (f: Any, words?: Map<string, unknown>) => D.pick(lines(words as never), { ...D.NO_FILTER, ...f }, NOW).map((l: Any) => l.name);
  it("suggests from what the listing says itself, and never what it has or what was taken off", () => {
    expect(lines()[0].suggest).toEqual(expect.arrayContaining(["games", "eat-together"]));
    expect(lines(new Map([["event:e1", [put("1", { key: "games" }), put("2", { key: "eat-together", off: true })]]]))[0].suggest).toEqual([]);
  });
  it("filters by every heading and searches all of it", () => {
    expect(names({ type: "place" })).toEqual(["The garden"]);
    expect(names({ show: "suggest" })).toEqual(["Table night", "The garden"]);
    expect(names({ show: "nowhere" })).toEqual(["Table night"]);
    expect(names({ added: "7" })).toEqual(["Table night"]);
    expect(names({ added: "older" })).toEqual(["The garden"]);
    expect(names({ popular: "seen" })).toEqual(["The garden"]);
    expect(names({ missing: "photo" })).toEqual(["Table night"]);
    expect(names({ missing: "words" })).toEqual(["The garden"]);
    expect(names({ part: "coffee" })).toEqual(["The garden"]);
    expect(names({ when: "week" })).toEqual([]);
    expect(names({ when: "later" })).toEqual(["Table night"]);
    expect(names({ q: "supper" })).toEqual(["Table night"]);
  });
  it("counts what is in every part, and says how each fills", () => {
    const tiles = D.tilesOf(lines()).flatMap((g: Any) => g.tiles);
    expect(tiles.find((t: Any) => t.id === "coffee")).toEqual({ id: "coffee", count: 1, by: "tags" });
    expect(tiles.find((t: Any) => t.id === "service")).toEqual({ id: "service", count: null, by: "services" });
    expect(tiles.find((t: Any) => t.id === "serve")).toMatchObject({ by: "owner", count: 0 });
    expect(new Set(tiles.map((t: Any) => t.id)).size).toBe(tiles.length);
  });
  it("makes a key for a new word that nothing else has", () => {
    expect(D.keyOf("Soup & swap", [])).toBe("soup-swap");
    expect(D.keyOf("Games", ["games"])).toBe("games-2");
  });
});
