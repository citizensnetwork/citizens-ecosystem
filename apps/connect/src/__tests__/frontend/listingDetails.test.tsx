/**
 * Cost, booking, good to know, a guest limit and own row titles (`src/frontend/app/listing-details.tsx`, migration 227): nothing is
 * asked for, drawn or saved before the migration is live, the choices and their words are the database's, and a save never empties
 * what it did not read.
 */
import React from "react";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadFrontend } from "./support/loadFrontend";
import { browserJs } from "./support/browserJs";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const E1 = "11111111-1111-4111-8111-111111111111";
const CHOICES = [
  { kind: "event", part: "cost", key: "paid", label: "Costs money", sort: 2 }, { kind: "event", part: "cost", key: "free", label: "Free", sort: 1 },
  { kind: "event", part: "know", key: "parking", label: "Parking", sort: 1 }, { kind: "place", part: "know", key: "wifi", label: "Wi-Fi", sort: 1 },
];

function database(opts: { live?: boolean; code?: string; row?: Any | null; found?: boolean; unordered?: boolean; plain?: boolean }) {
  const calls: [string, string, unknown?][] = [];
  const from = (table: string) => {
    if (table === "listing_detail_options") {
      return { select: async () => { calls.push([table, "select"]); return opts.live === false ? { data: null, error: { code: opts.code ?? "PGRST205" } } : { data: CHOICES, error: null }; } };
    }
    return {
      select: () => ({ eq: (col: string, id: string) => ({ maybeSingle: async () => { calls.push([table, "select", [col, id]]); return { data: opts.row ?? null, error: null }; } }) }),
      update: (row: Any) => ({ eq: (col: string, id: string) => ({ select: async () => { calls.push([table, "update", [row, col, id]]); return (opts.unordered && "sections" in row) || (opts.plain && "colour" in row) ? { data: null, error: { code: "PGRST204" } } : { data: opts.found ? [{ id: "x" }] : [], error: null }; } }) }),
      insert: async (row: Any) => { calls.push([table, "insert", row]); return { error: null }; },
      delete: () => ({ eq: async (col: string, id: string) => { calls.push([table, "delete", [col, id]]); return { error: null }; } }),
    };
  };
  return { sb: { from }, calls };
}
const src = readFileSync(join(process.cwd(), "src/frontend/app/listing-details.tsx"), "utf8");
let D: Any;
const CCLook = loadFrontend("look.tsx").CCLook as Any;
const start = (win: Any) => { win.CCLook = CCLook; new Function("window", "React", browserJs(src))(win, React); D = win.CCDetails; };
beforeEach(() => start({}));
afterEach(cleanup);
function withDb(opts: Parameters<typeof database>[0]) {
  const db = database(opts);
  start({ CC_SUPABASE: db.sb });
  return db;
}
async function drawn(type: string, item: Any) {
  let says: Any = {};
  const Probe = () => { says = D.useDetails(type, item); return null; };
  await act(async () => { render(<Probe />); });
  return says;
}

describe("before migration 227 is live", () => {
  it("asks once whether it is, then draws nothing, reads nothing and saves nothing", async () => {
    const { calls } = withDb({ live: false });
    expect(await drawn("event", { id: E1 })).toEqual({ live: false, cost: "", costWords: "", booking: "", know: [] });
    expect(await D.save("event", E1, { cost: "free", costWords: "", booking: "", know: [] })).toBe(true);
    expect(calls).toEqual([["listing_detail_options", "select"]]);
  });
  it("asks again after a read that failed for another reason", async () => {
    const { calls } = withDb({ live: false, code: "500" });
    await drawn("event", { id: E1 });
    await drawn("event", { id: E1 });
    expect(calls.length).toBeGreaterThan(1);
  });
});

describe("what a listing says", () => {
  it("is drawn in the database's words and order, and a choice no longer offered is left out", async () => {
    withDb({ row: { cost: "paid", cost_words: "R50 at the door", booking_url: "https://tickets.example/one", know: ["gone", "parking"] } });
    expect(await drawn("event", { id: E1 })).toEqual({ live: true, cost: "Costs money", costWords: "R50 at the door", booking: "https://tickets.example/one", know: ["Parking"] });
    expect(D.choicesOf(CHOICES.slice().sort((a, b) => a.sort - b.sort), "event").cost.map((c: Any) => c.id)).toEqual(["free", "paid"]);
  });
  it("comes from the listing itself while it is being changed, and nothing is read for it", async () => {
    const { calls } = withDb({});
    expect(await drawn("place", { id: E1, details: { know: ["wifi"], booking: "tables.example" } })).toMatchObject({ know: ["Wi-Fi"], booking: "https://tables.example/" });
    expect(calls.map((c) => c[0])).toEqual(["listing_detail_options"]);
  });
  it("opens only a safe booking page", () => {
    expect(D.bookingUrl("tickets.example/one")).toBe("https://tickets.example/one");
    expect(D.bookingUrl("http://tickets.example")).toBe("https://tickets.example/");
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "https://me@evil.example", "tickets", ""]) expect(D.bookingUrl(bad), bad).toBe("");
  });
});

describe("saving", () => {
  it("changes the row where there is one, makes one where there is none, and never sends the listing's id as a change", async () => {
    const had = withDb({ found: true });
    expect(await D.save("event", E1, { cost: "free", costWords: "", booking: "", know: ["parking"], sections: null, buttons: null, rest: null })).toBe(true);
    expect(had.calls.at(-1)).toEqual(["listing_details", "update", [{ cost: "free", cost_words: "", booking_url: "", know: ["parking"], sections: null, buttons: null, rest: null, colour: null, accent: null, ground: null }, "event_id", E1]]);
    const none = withDb({ found: false });
    expect(await D.save("place", E1, { cost: "", costWords: "", booking: "", know: ["wifi"] })).toBe(true);
    expect(none.calls.at(-1)).toEqual(["listing_details", "insert", { place_id: E1, cost: "", cost_words: "", booking_url: "", know: ["wifi"] }]);
  });
  it("keeps an event's own order with it (migration 237), and before there is room for one still saves the rest", async () => {
    const says = { cost: "", costWords: "", booking: "", know: [], sections: ["details", "updates", "gallery"], buttons: ["message"], rest: null };
    const db = withDb({ found: true });
    expect(await D.save("event", E1, says)).toBe(true);
    expect(db.calls.at(-1)).toMatchObject(["listing_details", "update", [{ sections: says.sections, buttons: ["message"], rest: null }, "event_id", E1]]);
    const early = withDb({ found: true, unordered: true });
    expect(await D.save("event", E1, { ...says, know: ["parking"], sections: null, buttons: null })).toBe(true);
    expect(early.calls.at(-1)).toEqual(["listing_details", "update", [{ cost: "", cost_words: "", booking_url: "", know: ["parking"] }, "event_id", E1]]);
    // an order that can't be kept is not said to be
    expect(await D.save("event", E1, says)).toBe(false);
  });
  it("keeps an event's own colours with it (migration 241), never half a set or anything that is no colour, and says so when there is no room yet", async () => {
    const blue = { ...D.EMPTY, colour: "#1F5F66", accent: "#f2a33a", ground: "#1f5f66" };
    const db = withDb({ found: true });
    expect(await D.save("event", E1, blue)).toBe(true);
    expect(db.calls.at(-1)).toMatchObject(["listing_details", "update", [{ colour: "#1f5f66", accent: "#f2a33a", ground: "#1f5f66" }, "event_id", E1]]);
    expect(D.clean({ colour: "red;}", accent: "#f2a33a" })).toMatchObject({ colour: "", accent: "", ground: "" });
    expect(D.isEmpty(blue)).toBe(false);
    // a place keeps its colours in its look
    await D.save("place", E1, { ...blue, know: ["wifi"] });
    expect((db.calls.at(-1) as Any)[2][0]).not.toHaveProperty("colour");
    const early = withDb({ found: true, plain: true });
    expect(await D.save("event", E1, { ...D.EMPTY, sections: ["gallery"] })).toBe(true);
    expect(early.calls.at(-1)).toMatchObject(["listing_details", "update", [{ sections: ["gallery"] }, "event_id", E1]]);
    expect(await D.save("event", E1, blue)).toBe(false);
  });
  it("takes the row away when it says nothing, and leaves it alone when it was never read", async () => {
    const db = withDb({});
    expect(await D.save("event", E1, null)).toBe(true);
    expect(db.calls.filter((c) => c[0] === "listing_details")).toEqual([]);
    expect(await D.save("event", E1, D.EMPTY)).toBe(true);
    expect(db.calls.at(-1)).toEqual(["listing_details", "delete", ["event_id", E1]]);
  });
});

describe("a guest limit", () => {
  const X = loadFrontend("event-extras.tsx").EventExtras as Any;
  it("is a whole number from 1, or none, and is sent only when it changed", () => {
    expect(["40", 40, "40.9", "", "0", "-1", "abc", null].map(X.guestLimit)).toEqual(["40", "40", "40", "", "", "", "", ""]);
    expect(X.rowFor({ maxGuests: "40" }, { maxGuests: "" })).toEqual({ max_attendees: 40 });
    expect(X.rowFor({ maxGuests: "" }, { maxGuests: "40" })).toEqual({ max_attendees: null });
    expect(X.rowFor({ maxGuests: "40" }, { maxGuests: "40" })).toEqual({});
    expect(X.rowFor({}, { maxGuests: "40" })).toEqual({});
  });
});
