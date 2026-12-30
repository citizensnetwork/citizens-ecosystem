/** The Details list's rules (`src/frontend/app/details-lib.tsx`; founder, 2026-12-29), with the very lines migration 236 ships. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadFrontend } from "./support/loadFrontend";
import { HOLIDAYS, LINES } from "./support/lineBook";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const CCTags = loadFrontend("tags-lib.tsx").CCTags;
const MapV2Time = loadFrontend("map-v2-time.tsx").MapV2Time;
const CCDetails = loadFrontend("listing-details.tsx").CCDetails;
const DATA = loadFrontend("data.tsx").DATA as Any;
const CCStudio = loadFrontend("studio-lib.tsx", { MapV2Time, EventExtras: loadFrontend("event-extras.tsx").EventExtras, CCTags, CCDetails }).CCStudio as Any;
const ListingLines = loadFrontend("listing-lines.tsx", { CCDetails, MapV2Time }).ListingLines as Any;
const L = loadFrontend("details-lib.tsx", { CCStudio, CCDetails, MapV2Time, ListingLines, CCTags }).CCDetailsList as Any;
const book = L.bookOf(LINES.listing_line_kinds, LINES.listing_line_choices, LINES.listing_rechecks, HOLIDAYS);
const NOW = Date.UTC(2026, 11, 29, 9);

const draft = (type: string, form: Any = {}, more: Any = {}) => ({
  form: { ...CCStudio.formOf(type, { id: "new", category: "hospitality-cafes" }), ...form }, story: {}, offers: type === "place" ? [] : null, services: type === "place" ? null : [], buttons: type === "place" ? null : [], lines: {}, closed: [], skip: [], right: [], ...more,
});

describe("the lines the migration ships", () => {
  it("name only kinds of listing Connect has, icons the app draws, and lines that exist", () => {
    const cats = [...DATA.PLACE_CATEGORIES, ...DATA.CONTRIBUTOR_TYPES].map((c: Any) => c.id);
    for (const k of LINES.listing_line_kinds) {
      expect(ListingLines.ICONS, String(k.key)).toContain(k.icon);
      for (const c of k.categories as string[]) expect(cats, `${k.key}: ${c}`).toContain(c);
    }
    const keys = LINES.listing_line_kinds.map((k) => k.key).concat("offers", "know");
    for (const c of LINES.listing_line_choices) {
      expect(keys).toContain(c.line);
      if (c.category) expect(cats, String(c.label)).toContain(c.category);
    }
    expect(LINES.listing_line_kinds.length).toBeGreaterThan(12);
    expect(LINES.listing_line_choices.length).toBeGreaterThan(60);
  });
  it("hold offers the services route takes as they are", () => {
    for (const c of LINES.listing_line_choices.filter((x) => x.line === "offers")) expect(L.offerOf(c.label)).toBe(c.label);
  });
  it("no kind of listing is written into the screens", () => {
    const keys = LINES.listing_line_kinds.map((k) => k.key as string);
    const src = ["details.tsx", "details-lines.tsx", "details-lib.tsx", "details-read-lib.tsx", "details-data.tsx"].map((f) => readFileSync(join(process.cwd(), "src/frontend/app", f), "utf8")).join("\n");
    for (const k of keys) expect(src, k).not.toMatch(new RegExp(`x-${k}\\b|lines\\.${k}\\b`));
  });
});

describe("which lines", () => {
  it("a caf\u00e9 has its own after its kind; another kind of place has others", () => {
    const d = draft("place");
    const lines = L.linesFor("place", d, book, { kind: false });
    expect(lines.slice(0, 2)).toEqual(["name", "kind"]);
    expect(lines).toEqual(expect.arrayContaining(["x-menu", "x-seating", "hours", "offers", "helps", "story"]));
    expect(lines).not.toContain("x-services");
    const church = L.linesFor("place", draft("place", { category: "churches-ministries" }), book, { kind: false });
    expect(church).toEqual(expect.arrayContaining(["x-services", "x-kids", "x-languages"]));
    expect(church).not.toContain("x-menu");
  });
  it("nothing that could not be read has a line, and only an editor changes an organisation's kind", () => {
    const d = draft("contributor", { words: null }, { story: null, services: null, buttons: null });
    expect(L.linesFor("contributor", d, L.NO_BOOK, { kind: false })).toEqual(["where", "contact", "web", "collab"]);
    expect(L.linesFor("contributor", d, L.NO_BOOK, { kind: true })[0]).toBe("kind");
  });
});

describe("what a line holds", () => {
  it("two drafts that say the same are the same", () => {
    const a = draft("place", { address: "1 Lane" });
    const b = draft("place", { address: " 1 Lane " }, { lines: { menu: { words: "", picks: [], times: [] } } });
    const lines = L.linesFor("place", a, book, {});
    expect(L.changed("place", a, b, lines)).toEqual([]);
    expect(L.changed("place", a, { ...b, lines: { menu: { words: "x.co.za", picks: [], times: [] } }, closed: ["2027-01-01"] }, lines)).toEqual(["x-menu", "hours"]);
    expect(L.changed("place", a, { ...b, skip: ["book"], right: ["where"] }, lines)).toEqual(["where", "book"]);
  });
  it("is asked again after its months, unless nobody knows how old it is, it is empty, or somebody just said it is right", () => {
    const d = draft("place", { openHours: "Mon-Fri 08:00-17:00" });
    const old = (checked: Any, since = "", x: Any = d) => L.stale("hours", "place", x, book, checked, since, NOW);
    expect(old({ hours: "2026-03-01" })).toBe(true);
    expect(old({ hours: "2026-12-01" })).toBe(false);
    expect(old({}, "2026-01-01T00:00:00Z")).toBe(true);
    expect(old({})).toBe(false);
    expect(old({ hours: "2026-03-01" }, "", { ...d, right: ["hours"] })).toBe(false);
    expect(old({ hours: "2026-03-01" }, "", draft("place"))).toBe(false);
    expect(L.stale("story", "place", { ...d, story: { history: "x" } }, book, {}, "2020-01-01", NOW)).toBe(false);
  });
  it("the listing it makes says only what its kind says, with safe links", () => {
    const d = draft("place", {}, { lines: { menu: { words: "cafe.example.org/menu", picks: [], times: [] }, services: { words: "", picks: [], times: [{ n: "Early", d: [6], t: "09:00", e: "" }] } }, offers: ["Cakes"], closed: ["2027-01-01"] });
    const it = L.itemOf("place", d, { id: "p1" }, book);
    expect(it.lines).toHaveLength(1);
    expect(it.lines[0]).toMatchObject({ line: "menu", words: "https://cafe.example.org/menu", how: "link" });
    expect(it).toMatchObject({ offers: ["Cakes"], closedOn: ["2027-01-01"] });
  });
  it("knows which buttons work", () => {
    expect(L.worksOf("place", draft("place", { address: "1 Lane", phone: "012", volunteeringEnabled: true }))).toEqual(["directions", "contact", "volunteer"]);
    expect(L.worksOf("place", draft("place", { address: "1 Lane", needsConfirm: true }))).toEqual([]);
    expect(L.worksOf("contributor", draft("contributor", { contactEmail: "a@b.example" }, { buttons: ["apply"] }))).toEqual(["email", "apply"]);
  });
});

describe("as it is saved", () => {
  it("a link is an address, unnamed times stay behind, nothing is nothing", () => {
    expect(L.lineToSave({ words: "x.co.za/live", picks: [], times: [] }, "link")).toEqual({ words: "https://x.co.za/live" });
    expect(L.lineToSave({ words: "", picks: [], times: [{ n: "", d: [1], t: "09:00", e: "" }, { n: " Early ", d: [6], t: "08:00", e: "" }] }, "times")).toEqual({ times: [{ n: "Early", d: 6, t: "08:00" }] });
    // a row for each day, as the database keeps it; an end that is the start is no end
    expect(L.lineToSave({ words: "", picks: [], times: [{ n: "Drive", d: [0, 1], t: "06:00", e: "09:00" }, { n: "Off", d: [], t: "06:00", e: "" }, { n: "Late", d: [5], t: "22:00", e: "22:00" }] }, "times"))
      .toEqual({ times: [{ n: "Drive", d: 0, t: "06:00", e: "09:00" }, { n: "Drive", d: 1, t: "06:00", e: "09:00" }, { n: "Late", d: 5, t: "22:00" }] });
    expect(L.lineToSave({ words: " ", picks: [], times: [] }, "line")).toBeNull();
    expect(L.lineToSave(undefined, "pick")).toBeNull();
  });
  it("a show on no day is a change, and is asked about before it would be lost", () => {
    const was = draft("place", { category: "churches-ministries" });
    const now = { ...was, lines: { services: { words: "", picks: [], times: [{ n: "Early", d: [], t: "09:00", e: "" }] } } };
    const lines = L.linesFor("place", was, book, {});
    expect(L.changed("place", was, now, lines)).toEqual(["x-services"]);
    expect(L.filled("x-services", "place", now)).toBe(false);
    expect(L.dayless(now, book, ["x-services"])).toEqual({ line: "x-services", name: "Early" });
    expect(L.dayless(was, book, lines)).toBeNull();
  });
  it("knows how many weekly times fit, before migration 238 and since", () => {
    const k = book.kinds.find((x: Any) => x.key === "shows");
    const some = (n: number, days: number) => Array.from({ length: n }, (_, i) => ({ n: "Show " + i, d: [0, 1, 2, 3, 4, 5, 6].slice(0, days), t: "06:00", e: "" }));
    expect([k.ends, L.fits(some(40, 7), k), L.fits(some(41, 1), k)]).toEqual([true, true, false]);
    expect([L.fits(some(4, 5), { ...k, ends: false }), L.fits(some(3, 7), { ...k, ends: false })]).toEqual([true, false]);
  });
  it("says which links are none", () => {
    const d = draft("place", { details: { cost: "", costWords: "", booking: "not a link", know: [] } }, { lines: { menu: { words: "javascript:alert(1)", picks: [], times: [] } } });
    expect(L.wrongLinks(d, book, ["x-menu", "book", "hours"])).toEqual(["x-menu", "book"]);
  });
  it("an offer keeps to what the route takes", () => {
    expect(L.offerOf("men's cuts & shaves")).toBe("Mens cuts and shaves");
    expect(L.offerOf("Caf\u00e9 <b>")).toBe("Cafe b");
    expect(L.offerOf("!")).toBe("");
  });
});

describe("hours as sets of days", () => {
  it.each(["Mon-Fri 08:00-17:00, Sat 09:00-13:00", "Sun 09:00-11:00", ""])("%s comes back as it was", (hours) => expect(L.hoursFrom(L.setsOf(hours))).toBe(hours));
  it("days that share a time are one set, and hours in words of their own are none", () => {
    expect(L.setsOf("Mon 08:00-12:00, Wed 08:00-12:00, Sat 09:00-11:00")).toEqual([{ days: [0, 2], from: "08:00", to: "12:00" }, { days: [5], from: "09:00", to: "11:00" }]);
    expect(L.setsOf("By appointment")).toBeNull();
    expect(L.setsOf("Open 24 hours")).toBeNull();
  });
});
