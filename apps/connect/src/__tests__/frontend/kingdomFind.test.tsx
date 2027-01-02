/**
 * Find it in the Kingdom (`explore-kingdom.tsx`; founder, 2026-12-28): what a search finds, what is close to it, asking in public for
 * what isn't there, and the asks themselves as a bubble, a strip and a square. The database is migration 233, stood in for here.
 */
import React from "react";
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, act, within } from "@testing-library/react";
import { answers, loadExplore, setApp, appStub, NOW, events, w } from "./support/exploreScreens";
import type { AppStub, Any } from "./support/exploreScreens";

const PTA = { id: "11111111-1111-4111-8111-111111111111", name: "Pretoria", level: "place", parent_id: null, centroid_lat: -25.7479, centroid_lng: 28.2293 };
const HATFIELD = { id: "22222222-2222-4222-8222-222222222222", name: "Hatfield", level: "suburb", parent_id: PTA.id, centroid_lat: -25.75, centroid_lng: 28.24 };
const WORDS = [
  { id: "learning", icon: "book", words: ["teach", "tutor", "lesson", "course", "workshop", "learn"] },
  { id: "getting-there", icon: "bus", words: ["lift", "transport"] },
];
const ask = (id: string, what: string, over: Any = {}): Any => ({
  id, what, more: null, contributor_id: null, author_name: "Lerato", created_by: "other", closes_at: new Date(NOW + 20 * 86400000).toISOString(),
  area: { name: "Hatfield", centroid_lat: -25.75, centroid_lng: 28.24 }, ...over,
});
const COURSE = { id: "e-course", type: "event", title: "Budget basics", description: "A short course for beginners", category: "education-equipping", status: "published", location: "1 Park Street, Hatfield, Pretoria", lat: -25.75, lng: 28.23, startsAt: new Date(NOW + 48 * 3600000).toISOString(), endsAt: new Date(NOW + 50 * 3600000).toISOString() };

const db: { tables: Record<string, Any[]>; writes: [string, string, unknown][]; selects: [string, string][]; error: { code: string } | null } = { tables: {}, writes: [], selects: [], error: null };
const table = (name: string) => {
  let wrote = false;
  const chain: Record<string, unknown> = {};
  for (const step of ["eq", "neq", "gt", "in", "order", "limit", "or", "is", "not", "range"]) chain[step] = () => chain;
  chain.select = (cols: string) => { if (!wrote) db.selects.push([name, cols]); return chain; };
  for (const write of ["insert", "update"]) chain[write] = (row: unknown) => { wrote = true; db.writes.push([name, write, row]); return chain; };
  chain.single = () => chain;
  chain.then = (done: (v: unknown) => unknown) => Promise.resolve(wrote ? (db.error ? { data: null, error: db.error } : { data: { id: "new" }, error: null }) : { data: db.tables[name] || [], error: null }).then(done);
  return chain;
};

let app: AppStub;
const settle = async () => { for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve(); }); };
const page = async (over: Any = {}) => {
  loadExplore();
  app = appStub({ events: [...events, COURSE], ...over });
  setApp(app);
  w.CC_SUPABASE = { from: table };
  await act(async () => { render(React.createElement((w.ConnectExplore as { Page: React.ComponentType }).Page)); });
  await settle();
};
const kingdom = () => within(document.querySelector("[data-card='kingdom']") as HTMLElement);
const type = (words: string) => fireEvent.change(kingdom().getByRole("searchbox"), { target: { value: words } });
const shape = () => document.querySelector(".kd-asks")?.getAttribute("data-shape");

beforeAll(() => loadExplore());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  window.sessionStorage.clear();
  Object.assign(db, { tables: { search_words: WORDS, asks: [] }, writes: [], selects: [], error: null });
  answers["/api/v1/service-areas"] = { data: [PTA] };
  answers["/api/v1/service-areas?parent=" + PTA.id] = { data: [HATFIELD] };
});
afterEach(() => { cleanup(); vi.useRealTimers(); delete w.CC_SUPABASE; });

describe("the search", () => {
  it("grows its answers out of the bar and goes back into it", async () => {
    await page();
    expect(kingdom().getByRole("heading", { level: 2, name: "Find it in the Kingdom" })).toBeTruthy();
    expect(kingdom().queryByRole("region")).toBeNull();
    type("carols");
    const tray = within(kingdom().getByRole("region", { name: "What we found" }));
    fireEvent.click(tray.getByRole("button", { name: /Carols in the park/ }));
    expect(document.querySelector("[data-sheet]")!.textContent).toContain("Carols in the park");
    fireEvent.click(kingdom().getByRole("button", { name: "Clear" }));
    expect(kingdom().queryByRole("region")).toBeNull();
  });

  it("finds a word in a listing's own description", async () => {
    await page();
    type("beginner");
    expect(kingdom().getByRole("button", { name: /Budget basics/ })).toBeTruthy();
    expect(kingdom().queryByText(/here yet/)).toBeNull();
  });

  it("says when nothing answers, offers to ask, and shows what is close as close", async () => {
    await page();
    type("tutor");
    expect(kingdom().getByRole("heading", { name: "No tutor here yet" })).toBeTruthy();
    expect(kingdom().getByRole("button", { name: "Ask for it" })).toBeTruthy();
    expect(kingdom().getByRole("heading", { name: "Close to it" })).toBeTruthy();
    expect(kingdom().getByRole("button", { name: /Budget basics/ })).toBeTruthy();
    expect(kingdom().getByRole("button", { name: /Gain knowledge/ })).toBeTruthy();
  });

  it("with no word lists to read, it only leaves out what is close", async () => {
    db.tables.search_words = [];
    await page();
    type("tutor");
    expect(kingdom().getByRole("button", { name: "Ask for it" })).toBeTruthy();
    expect(kingdom().queryByText("Close to it")).toBeNull();
  });
});

describe("asking", () => {
  const fill = async (words = "maths tutor") => { type(words); fireEvent.click(kingdom().getByRole("button", { name: "Ask for it" })); await settle(); };

  it("posts the words, the area and who asks, then shows it", async () => {
    await page();
    await fill();
    expect(kingdom().getByRole("combobox", { name: "Where" })).toHaveProperty("value", PTA.id);
    fireEvent.change(kingdom().getByLabelText("Say a bit more"), { target: { value: " Twice  a week " } });
    fireEvent.change(kingdom().getByRole("combobox", { name: "Where" }), { target: { value: HATFIELD.id } });
    db.tables.asks = [ask("new", "maths tutor", { created_by: "me" })];
    fireEvent.click(kingdom().getByRole("button", { name: "Ask everyone as Stephen" }));
    await settle();
    expect(db.writes).toEqual([["asks", "insert", { created_by: "me", contributor_id: null, what: "maths tutor", more: "Twice a week", area_id: HATFIELD.id }]]);
    expect(app.toast).toHaveBeenCalledWith("It’s up. Answers come in your messages.", "gold");
    expect(kingdom().getByRole("button", { name: "What people are looking for, 1 open" })).toBeTruthy();
    expect(kingdom().queryByRole("region")).toBeNull();
  });

  it("as an organisation of yours, for anywhere", async () => {
    await page({ ownListings: [{ id: "c-mine", name: "Olive Cafe" }] });
    await fill("baker");
    fireEvent.change(kingdom().getByRole("combobox", { name: "Where" }), { target: { value: "" } });
    fireEvent.click(kingdom().getByRole("button", { name: "Send as someone else" }));
    fireEvent.click(kingdom().getByRole("button", { name: /^Olive Cafe/ }));
    fireEvent.click(kingdom().getByRole("button", { name: "Ask everyone as Olive Cafe" }));
    await settle();
    expect(db.writes[0][2]).toMatchObject({ created_by: "me", contributor_id: "c-mine", area_id: null });
  });

  it("keeps phone numbers and emails out, and says what went wrong", async () => {
    await page();
    await fill();
    const send = () => fireEvent.click(kingdom().getByRole("button", { name: /^Ask everyone/ }));
    const what = kingdom().getByLabelText("What are you looking for?");
    for (const [words, note] of [["ab", /first/], ["Tutor 082 555 0199", /Leave out/], ["Tutor me@home.test", /Leave out/]] as [string, RegExp][]) {
      fireEvent.change(what, { target: { value: words } });
      send();
      expect(kingdom().getByRole("alert").textContent).toMatch(note);
    }
    expect(db.writes).toEqual([]);
    fireEvent.change(what, { target: { value: "Maths tutor, grade 9" } });
    db.error = { code: "54000" };
    send();
    await settle();
    expect(kingdom().getByRole("alert").textContent).toMatch(/enough asks/);
    db.error = { code: "42501" };
    send();
    await settle();
    expect(kingdom().getByRole("alert").textContent).toBe("Not posted. Try again.");
  });

  it("a guest is asked to sign in, and nothing is posted", async () => {
    await page({ realUser: null });
    await fill();
    fireEvent.click(kingdom().getByRole("button", { name: /^Ask everyone/ }));
    expect(app.toast).toHaveBeenCalledWith("Sign in to ask.", "gold", expect.objectContaining({ onClick: app.showSignIn }));
    expect(db.writes).toEqual([]);
  });

  it("the search at the top of the page opens the same few words in a sheet", async () => {
    await page();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search everything in Connect" }), { target: { value: "maths tutor" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Ask for it" })[0]);
    await settle();
    const sheet = within(document.querySelector("[data-sheet]") as HTMLElement);
    expect(sheet.getByRole("heading", { name: "Kingdom Needs" })).toBeTruthy();
    expect(sheet.getByLabelText("What are you looking for?")).toHaveProperty("value", "maths tutor");
    fireEvent.click(sheet.getByRole("button", { name: "Ask everyone as Stephen" }));
    await settle();
    expect(db.writes).toHaveLength(1);
    expect(document.querySelector("[data-sheet]")).toBeNull();
  });
});

describe("what people are looking for", () => {
  const open = async (over: Any = {}) => { await page(over); fireEvent.click(kingdom().getByRole("button", { name: /^What people are looking for, / })); };

  it("is not there without an ask", async () => {
    await page();
    expect(document.querySelector(".kd-asks")).toBeNull();
    expect(document.body.textContent).not.toContain("What people are looking for");
  });

  it("opens from a bubble into a strip and a square, and back the same way", async () => {
    db.tables.asks = [ask("a1", "A lift on Sundays", { more: "From the station" }), ask("a2", "Somebody to fix a gate", { area: null })];
    await open();
    expect(shape()).toBe("strip");
    fireEvent.click(kingdom().getByRole("button", { name: /A lift on Sundays/ }));
    expect(shape()).toBe("square");
    expect(kingdom().getByRole("heading", { level: 3 }).textContent).toBe("A lift on Sundays");
    expect(kingdom().getByText("From the station")).toBeTruthy();
    expect(kingdom().getByText("Lerato, Hatfield, Until 15 Jan")).toBeTruthy();
    fireEvent.click(kingdom().getByRole("button", { name: "Somebody to fix a gate, Anywhere" }));
    expect(kingdom().getByRole("heading", { level: 3 }).textContent).toBe("Somebody to fix a gate");
    fireEvent.click(kingdom().getByRole("button", { name: "Make it smaller" }));
    expect(shape()).toBe("strip");
    fireEvent.click(kingdom().getByRole("button", { name: "Make it smaller" }));
    expect(shape()).toBe("bubble");
  });

  it("the search finds the needs of others too, and opens the one you can help with", async () => {
    db.tables.asks = [ask("a1", "A lift"), ask("a2", "A keyboard player")];
    await page();
    type("keyboard");
    const tray = within(kingdom().getByRole("region"));
    expect(tray.getByRole("heading", { name: "What people are looking for" })).toBeTruthy();
    expect(tray.queryByText("A lift")).toBeNull();
    fireEvent.click(tray.getByRole("button", { name: /A keyboard player/ }));
    expect(kingdom().queryByRole("region")).toBeNull();
    expect(shape()).toBe("square");
    expect(kingdom().getByRole("heading", { level: 3 }).textContent).toBe("A keyboard player");
    expect(kingdom().getByRole("button", { name: "I can help" })).toBeTruthy();
  });

  it("shows only what is near the chosen city, or for anywhere", async () => {
    db.tables.asks = [ask("a1", "A lift"), ask("far", "Somebody in Cape Town", { area: { name: "Cape Town", centroid_lat: -33.92, centroid_lng: 18.42 } })];
    await page();
    expect(kingdom().getByRole("button", { name: "What people are looking for, 1 open" })).toBeTruthy();
  });

  it("I can help is a real message to whoever asked", async () => {
    db.tables.asks = [ask("a1", "A lift")];
    await open();
    fireEvent.click(kingdom().getByRole("button", { name: /A lift/ }));
    fireEvent.click(kingdom().getByRole("button", { name: "I can help" }));
    const sheet = within(document.querySelector("[data-sheet]") as HTMLElement);
    fireEvent.click(sheet.getByRole("button", { name: "Send as Stephen" }));
    await settle();
    expect(app.writeMessage).toHaveBeenCalledWith({ id: "other", name: "Lerato", photo: "", isOrg: false }, "Hello! I can help with this: A lift", "");
  });

  it("a guest never reads who posted it, and signs in to help", async () => {
    db.tables.asks = [ask("a1", "A lift", { created_by: undefined })];
    await open({ realUser: null });
    expect(db.selects.filter(([t]) => t === "asks").map(([, cols]) => cols).join()).not.toContain("created_by");
    fireEvent.click(kingdom().getByRole("button", { name: /A lift/ }));
    fireEvent.click(kingdom().getByRole("button", { name: "I can help" }));
    expect(document.querySelector("[data-sheet]")).toBeNull();
    expect(app.toast).toHaveBeenCalledWith(expect.any(String), "gold", expect.objectContaining({ onClick: app.showSignIn }));
  });

  it("your own ask is closed by you, as found or taken down", async () => {
    db.tables.asks = [ask("a1", "A lift", { created_by: "me" }), ask("a2", "A gate")];
    await open();
    fireEvent.click(kingdom().getByRole("button", { name: /A lift/ }));
    expect(kingdom().getByText(/^Yours, Hatfield/)).toBeTruthy();
    expect(kingdom().queryByRole("button", { name: "I can help" })).toBeNull();
    db.tables.asks = [db.tables.asks[1]];
    fireEvent.click(kingdom().getByRole("button", { name: "Found it" }));
    await settle();
    expect(db.writes).toEqual([["asks", "update", { status: "answered" }]]);
    expect(kingdom().queryByText("A lift")).toBeNull();
    expect(shape()).toBe("strip");
  });

  it("somebody else's can be reported, and an admin can take it down", async () => {
    const report = vi.fn();
    db.tables.asks = [ask("a1", "A lift")];
    await page({ isAdmin: true });
    w.CCReport = { Action: (props: Any) => { report(props); return null; } };
    cleanup();
    await page({ isAdmin: true });
    fireEvent.click(kingdom().getByRole("button", { name: /^What people are looking for, / }));
    fireEvent.click(kingdom().getByRole("button", { name: /A lift/ }));
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ targetType: "ask", targetId: "a1", ownerId: "other" }));
    fireEvent.click(kingdom().getByRole("button", { name: "Take it down" }));
    await settle();
    expect(db.writes).toEqual([["asks", "update", { status: "closed" }]]);
    delete w.CCReport;
  });
});
