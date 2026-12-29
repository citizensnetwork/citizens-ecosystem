/**
 * What one sentence says about a new listing (`src/frontend/app/wizard-lib.tsx`; founder, 2026-12-29), read with the very words
 * migration 234 ships, and what is left to ask.
 */
import { describe, it, expect } from "vitest";
import { loadFrontend } from "./support/loadFrontend";
import { TABLES } from "./support/tagBook";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const T = loadFrontend("tags-lib.tsx").CCTags as Any;
const time = loadFrontend("map-v2-time.tsx").MapV2Time;
const studio = loadFrontend("studio-lib.tsx", { MapV2Time: time, EventExtras: loadFrontend("event-extras.tsx").EventExtras, CCTags: T, CCDetails: loadFrontend("listing-details.tsx").CCDetails }).CCStudio;
const W = loadFrontend("wizard-lib.tsx", { CCTags: T, CCStudio: studio }).CCWizard as Any;

const book = T.bookOf(TABLES.tag_groups, TABLES.tags, TABLES.tag_rules, TABLES.listing_hints);
const known = {
  now: new Date(2026, 11, 29, 9).getTime(),       // a Tuesday
  book,
  places: [{ id: "p1", name: "Olive Lane", address: "12 Olive Lane, Hatfield, Pretoria", lat: -25.75, lng: 28.23 }, { id: "p2", name: "The Studio", address: "Lynnwood", lat: -25.76, lng: 28.28 }],
  cost: [{ id: "free", label: "Free" }, { id: "paid", label: "Costs money" }, { id: "gift", label: "Donation" }],
  know: [{ id: "parking", label: "Parking" }, { id: "step_free", label: "Step-free" }, { id: "kids", label: "Kids welcome" }, { id: "outdoors", label: "Outdoors" }],
  areas: ["Hatfield", "Pretoria", "Centurion"],
};
const read = (t: string) => W.read(t, known) as Any;

describe("one sentence", () => {
  it("says the day, the time, the place, the price and what to bring", () => {
    expect(read("Board games night Friday 8 January 6pm at Olive Lane, R50, bring snacks. Kids are welcome")).toMatchObject({
      kind: "event", name: "Board games night", date: "2027-01-08", time: "18:00", place: { id: "p1" }, cost: "paid", costWords: "R50", bring: ["Snacks"], know: ["kids"],
      category: "social-gatherings", tags: expect.arrayContaining(["games", "kids"]),
    });
  });
  it.each([
    ["Night of worship this Friday 6pm, kids welcome", { name: "Night of worship", date: "2027-01-01", time: "18:00", category: "worship-prayer" }],
    ["Tomorrow at 6 we're having a braai in Centurion", { name: "Braai", date: "2026-12-30", time: "18:00", area: "Centurion" }],
    ["Sourdough morning Saturday 8 to 11, free, bring a jar", { name: "Sourdough morning", date: "2027-01-02", time: "08:00", endTime: "11:00", cost: "free", bring: ["Jar"] }],
    ["Men's breakfast every Saturday 7am at the studio", { name: "Men's breakfast", every: "week", date: "2027-01-02", time: "07:00", place: { id: "p2" }, category: "mens-community" }],
    ["Pottery workshop 14 Feb 9:30-12:00 for beginners", { name: "Pottery workshop", date: "2027-02-14", time: "09:30", endTime: "12:00", category: "education-equipping" }],
    ["Choir practice tonight 7 to 9pm", { name: "Choir practice", date: "2026-12-29", time: "19:00", endTime: "21:00" }],
    ["Christmas market 24 December 2027 from 10", { name: "Christmas market", date: "2027-12-24", time: "10:00", category: "markets-expos" }],
    ["We're hosting a clean-up at Fountains Valley on Sunday, we need helpers", { name: "Clean-up", where: "Fountains Valley", date: "2027-01-03", helpers: true, category: "community-upliftment" }],
    ["Saturday 9 January is our youth braai at the studio, starts 17:00, R80 per person", { name: "Youth braai", costWords: "R80 per person", place: { id: "p2" }, category: "youth-students" }],
    ["Gospel concert sat 6 feb 18h30 at Aula Theatre Pretoria tickets R150", { name: "Gospel concert", where: "Aula Theatre", area: "Pretoria", time: "18:30", category: "arts-culture" }],
    ["New Year's Eve service 31 Dec 10pm till midnight, 14 Main Road Hatfield", { name: "New Year's Eve service", time: "22:00", endTime: "23:59", street: "14 Main Road", area: "Hatfield" }],
    ["Monthly prayer walk, by donation", { name: "Prayer walk", every: "month", cost: "gift" }],
  ])("%s", (text, want) => { expect(read(text)).toMatchObject({ kind: "event", ...want }); });
  it("a place is open, or is called something", () => {
    expect(read("A tea garden called Rust Corner, open weekdays 8 to 4 in Hatfield")).toMatchObject({ kind: "place", name: "Rust Corner", days: [0, 1, 2, 3, 4], time: "08:00", endTime: "16:00", area: "Hatfield", category: "hospitality-cafes" });
    expect(read("Our church in Centurion")).toMatchObject({ kind: "place", name: "Our church", area: "Centurion", category: "churches-ministries" });
  });
  it("a spot says where, not what: tea at the church hall is not a church service", () => { expect(read("Quiz night Friday 7pm at the church hall").tags).toEqual(["games"]); });
  it("never takes a person for a thing to bring, a price for a time or a distance for an hour", () => {
    expect(read("Family day Saturday, bring the kids and a friend").bring).toBeUndefined();
    const run = read("Trail run Saturday 6 km, R120");
    expect(run.time).toBeUndefined();
    expect(run).toMatchObject({ name: "Trail run", costWords: "R120" });
    expect(read("Quiz on 31 April").date).toBeUndefined();
  });
  it("nothing typed says nothing", () => { expect(read("")).toEqual({ kind: "event" }); });
});

describe("the form it makes", () => {
  const fill = (text: string, mine: string[] = [], before = {}) => W.fillIn(read(text), known, new Set(mine), before, "Pretoria") as Any;
  it("guesses an end by how long such a thing usually runs, and says that it guessed", () => {
    const { patch, guess } = fill("Hike Saturday 6am at Olive Lane");
    expect(patch).toMatchObject({ title: "Hike", time: "06:00", endTime: "08:00", placeId: "p1", lat: -25.75, needsConfirm: false, category: "sport-recreation" });
    expect(guess).toContain("endTime");
    expect(W.later("23:00", 3)).toBe("");
  });
  it("leaves alone what somebody set by hand", () => {
    const { patch } = fill("Hike Saturday 6am at Olive Lane, free", ["title", "where", "details"]);
    expect(patch).not.toHaveProperty("title");
    expect(patch).not.toHaveProperty("location");
    expect(patch).not.toHaveProperty("details");
  });
  it("a place gets its hours as places keep them", () => { expect(fill("Our shop, open weekdays 8 to 5").patch).toMatchObject({ openHours: "Mon-Fri 08:00-17:00" }); });
  it("asks only what is left", () => {
    expect(W.stepsFor("event", { date: "2027-01-02", time: "08:00", lat: -25, needsConfirm: false }, [])).toEqual(["say", "photo", "words", "find", "extras", "ready"]);
    expect(W.stepsFor("event", { date: "2027-01-02", time: "" }, [])).toEqual(["say", "when", "where", "photo", "words", "find", "extras", "ready"]);
    expect(W.stepsFor("event", { date: "2027-01-02", time: "08:00", lat: -25 }, ["when"])).toContain("when");
  });
});
