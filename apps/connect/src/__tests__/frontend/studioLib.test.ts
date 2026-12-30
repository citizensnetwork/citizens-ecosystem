/**
 * The rules of making and changing a listing (`src/frontend/app/studio-lib.tsx`): the form and the listing it makes, what a new one
 * still needs, dates that repeat, opening hours as text, and which part of a page was pressed. Pure functions, no React, no words.
 */
import { describe, it, expect } from "vitest";
import { loadFrontend } from "./support/loadFrontend";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const time = loadFrontend("map-v2-time.tsx").MapV2Time;
const L = loadFrontend("studio-lib.tsx", {
  MapV2Time: time,
  EventExtras: loadFrontend("event-extras.tsx").EventExtras,
  CCTags: loadFrontend("tags-lib.tsx").CCTags,
  CCDetails: loadFrontend("listing-details.tsx").CCDetails,
}).CCStudio as Any;

describe("the form", () => {
  it("a copy keeps everything but the day, the repeats and a Let's marker; a draft gives back only real fields of the right kind", () => {
    const event = { title: "Supper", category: "worship", date: "2027-01-05", time24: "18:00", letsStarter: "coffee", gallery: ["https://a.example/1.jpg"], bringItems: ["Salad"] };
    expect(L.copyOf("event", event)).toMatchObject({ title: "Supper", time: "18:00", date: "", letsStarter: "", bring: ["Salad"], every: "" });
    const back = L.fromDraft("event", { title: "Supper", lat: "1", lng: 28.2, bring: ["Salad", 4], volunteeringEnabled: "yes", evil: true, __proto__: { x: 1 } });
    expect(back).toMatchObject({ title: "Supper", lat: null, lng: 28.2, bring: ["Salad"], volunteeringEnabled: false });
    expect(back).not.toHaveProperty("evil");
    expect(L.fromDraft("place", null)).toEqual(L.formOf("place", null));
  });
  it("carries cost and good to know, empty for a new one, unknown (never emptied) for a saved one until they are read", () => {
    const none = { cost: "", costWords: "", booking: "", know: [] };
    expect(L.formOf("event", null).details).toMatchObject(none);
    expect(L.formOf("place", { id: "p1" }).details).toBeNull();
    expect(L.copyOf("event", { id: "e1", maxGuests: "40" })).toMatchObject({ copyId: "e1", details: null, maxGuests: "40" });
    expect(L.fromDraft("event", { details: { cost: "free", know: ["parking", 4], evil: 1 } }).details).toMatchObject({ ...none, cost: "free", know: ["parking"] });
    expect(L.itemOf("event", { ...L.formOf("event", null), maxGuests: "-3" }, {})).toMatchObject({ maxGuests: "", details: none });
    expect(L.filled("know", "place", { details: { know: ["wifi"] } })).toBe(true);
    expect(L.filled("cost", "event", { details: null })).toBe(false);
  });
  it("an event without a time has no instant: no hour is made up for it", () => {
    const form = { ...L.formOf("event", null), title: "Supper", date: "2027-01-05" };
    expect(L.itemOf("event", form, {})).toMatchObject({ startsAt: "", time: "" });
    expect(L.itemOf("event", { ...form, time: "18:00" }, {}).startsAt).toBe(new Date("2027-01-05T18:00").toISOString());
  });
  it("knows what is missing, in the order it is asked", () => {
    expect(L.missing("event", L.formOf("event", null))).toEqual(["name", "day", "time", "where", "kind"]);
    expect(L.missing("place", L.formOf("place", null))).toEqual(["name", "where", "kind"]);
    const ok = { ...L.formOf("event", null), title: "a", date: "2027-01-05", time: "18:00", endTime: "17:00", location: "b", category: "c" };
    expect(L.missing("event", ok)).toEqual(["end"]);
    expect(L.missing("event", { ...ok, endTime: "" })).toEqual([]);
  });
});

describe("dates that repeat", () => {
  const f = (more: Any) => ({ date: "2027-01-31", every: "", times: 4, dates: [], ...more });
  it("weekly, monthly on the last day a short month has, and chosen days without doubles", () => {
    expect(L.datesOf(f({}))).toEqual([]);
    expect(L.datesOf(f({ every: "week", times: 3 }))).toEqual(["2027-02-07", "2027-02-14"]);
    expect(L.datesOf(f({ every: "month" }))).toEqual(["2027-02-28", "2027-03-31", "2027-04-30"]);
    expect(L.datesOf(f({ every: "dates", dates: ["2027-03-02", "", "2027-03-02", "2027-01-31", "2027-02-01"] }))).toEqual(["2027-02-01", "2027-03-02"]);
  });
  it("never more than a year of months", () => {
    expect(L.datesOf(f({ every: "week", times: 500 }))).toHaveLength(L.MOST_DATES - 1);
  });
});

describe("opening hours", () => {
  it("go to the plain text places always had, and come back as days", () => {
    const week = [["08:00", "17:00"], ["08:00", "17:00"], ["08:00", "17:00"], ["08:00", "17:00"], ["08:00", "17:00"], ["09:00", "13:00"], null];
    const text = L.hoursOf(week);
    expect(L.weekOf(text)).toEqual(week);
    expect(L.hoursOf(L.weekOf(""))).toBe("");
  });
  it("leaves the owner's own words alone", () => {
    expect(L.weekOf("By appointment")).toBeNull();
    expect(L.weekOf("Mon to Fri 08:00-12:00 and 13:00-17:00")).toBeNull();
  });
});

describe("the page itself", () => {
  it("a press finds the narrowest part, and only one this kind of listing can change", () => {
    document.body.innerHTML = "<div data-mv2='cp-hero'><h1 data-mv2='cp-title'><span id='t'>x</span></h1></div><div data-fact='bring'><i id='b'></i></div><p id='n'></p>";
    const at = (id: string, type: string) => L.partAt(document.getElementById(id), type);
    expect(at("b", "event")).toBe("bring");
    expect(at("b", "place")).toBe("");
    expect(at("n", "event")).toBe("");
    expect(L.partAt(null, "event")).toBe("");
    expect(["name", "photos"]).toContain(at("t", "event"));
  });
  it("photos are one list with the cover first", () => {
    expect(L.withPhotos(["a", "b", "c"])).toEqual({ coverPhoto: "a", gallery: ["b", "c"] });
    expect(L.photosOf({ coverPhoto: "a", gallery: ["a", "b"] })).toEqual(["a", "b"]);
    expect(L.moved(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    expect(L.moved(["a"], 0, 1)).toEqual(["a"]);
  });
});
