/**
 * Explore drawn: the whole page (`connect-explore.tsx`), its sheets (`explore-sheets.tsx`) and the pull-up over the map
 * (`explore-near.tsx`), on listings shaped as the app holds them. The look itself is e2e/explore-look.spec.ts.
 */
import React from "react";
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, act, within } from "@testing-library/react";
import { answers, asked, loadExplore, setApp, setPopUps, setWide, appStub, NOW, places, contributors, events, w } from "./support/exploreScreens";
import type { AppStub, Any } from "./support/exploreScreens";

let app: AppStub;
const start = (over: Any = {}) => { app = appStub(over); setApp(app); };
/** Drawn, with whatever is read on the way in answered. The page keeps what is open while the app runs, so each test starts it afresh. */
const page = async () => { loadExplore(); setPopUps(popUps); setApp(app); await act(async () => { render(React.createElement((w.ConnectExplore as { Page: React.ComponentType }).Page)); }); };
const popUps: Any[] = [];
const section = (id: string) => document.querySelector(`[data-card='${id}'], [data-open='${id}'], [data-section='${id}']`);
const sheet = () => document.querySelector("[data-sheet]") as HTMLElement | null;

beforeAll(() => loadExplore());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  vi.setSystemTime(NOW);
  window.localStorage.clear();
  window.sessionStorage.clear();
  setPopUps([]);
  setWide(false);
  start();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("the page", () => {
  it("opens with the question, the city and the search, then only the sections that have something", async () => {
    await page();
    expect(screen.getByRole("heading", { level: 1, name: "What are you looking for?" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pretoria" })).toBeTruthy();
    const titles = [...document.querySelectorAll("h2")].map((t) => t.textContent);
    expect(titles).toEqual(["What do you need?", "What’s on", "Business", "More that’s new", "Join in", "Find it in the Kingdom", "Worth a visit", "More from Citizens", "The quiet corner"]);
    // no channel is connected, nobody is an artist, nothing near is a course: not one of those is drawn
    for (const gone of ["Watch and listen", "Artists", "Learn something"]) expect(document.body.textContent).not.toContain(gone);
  });

  it("holds no section for what Connect keeps no record of", async () => {
    await page();
    expect(document.body.textContent).not.toMatch(/Encouragement|Drops|Good news|Paid|News desks?|Needs\b|Offers\b/);
  });

  it("with nothing listed it says so, and shows only the way to list something and the family", async () => {
    start({ events: [], places: [], contributors: [] });
    await page();
    expect(screen.getByText("Nothing is listed near Pretoria yet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "List something" }));
    expect(app.go).toHaveBeenCalledWith("do");
    expect(screen.getByRole("link", { name: /Wear/ }).getAttribute("href")).toBe("https://219.co.za/citizens/wear");
  });

  it("says nothing about an empty country while the listings are still on their way", async () => {
    start({ events: [], places: [], contributors: [], feedsSettled: { events: false, places: true, contributors: true } });
    await page();
    expect(document.body.textContent).not.toContain("Nothing is listed");
  });

  it("a bubble opens as a card in the page, and the minus makes it a bubble again", async () => {
    await page();
    fireEvent.click(screen.getByRole("button", { name: /^Open Belong/ }));
    expect(screen.queryByRole("button", { name: /^Open Belong/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Build friendships" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Make Belong a bubble again" }));
    expect(screen.getByRole("button", { name: /^Open Belong/ })).toBeTruthy();
  });

  it("the business block holds its own list to scroll and choose from, and finds by name", async () => {
    await page();
    const find = screen.getByRole("searchbox", { name: "Find a business" });
    fireEvent.change(find, { target: { value: "zebra" } });
    expect(screen.getByText("No business here fits that yet.")).toBeTruthy();
    fireEvent.change(find, { target: { value: "olive" } });
    fireEvent.click(screen.getAllByRole("button", { name: /Olive Cafe/ }).pop()!);
    expect(within(sheet()!).getByRole("heading", { name: "Olive Cafe" })).toBeTruthy();
  });

  it("the search answers in the page, and an empty answer offers to keep looking", async () => {
    await page();
    const box = screen.getByRole("searchbox", { name: "Search everything in Connect" });
    fireEvent.change(box, { target: { value: "carols" } });
    expect(screen.getByText("Events, places and people")).toBeTruthy();
    fireEvent.change(box, { target: { value: "submarine" } });
    fireEvent.click(screen.getByRole("button", { name: "Let me know when someone does" }));
    expect(within(sheet()!).getByRole("button", { name: "submarine" })).toBeTruthy();
  });

  it("what is switched off stays off, on this device", async () => {
    await page();
    fireEvent.click(screen.getByRole("button", { name: "Choose" }));
    fireEvent.click(within(sheet()!).getByRole("switch", { name: /Business/ }));
    fireEvent.click(within(sheet()!).getByRole("button", { name: "Close" }));
    expect(section("biz")).toBeNull();
    expect(JSON.parse(window.localStorage.getItem("cc_explore")!).off).toEqual(["biz"]);
  });
});

describe("a listing's sheet", () => {
  const openCafe = async () => { await page(); fireEvent.change(screen.getByRole("searchbox", { name: "Search everything in Connect" }), { target: { value: "olive" } }); await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /Olive Cafe/ })[0]); }); for (let i = 0; i < 5; i++) await act(async () => { await Promise.resolve(); }); };

  it("on the page the way there is Show on map, never Directions (founder, 2026-12-26)", async () => {
    await openCafe();
    expect(within(sheet()!).queryByText("Directions")).toBeNull();
    fireEvent.click(within(sheet()!).getByRole("button", { name: "Show on map" }));
    expect(app.go).toHaveBeenCalledWith("home", {});
    expect(JSON.parse(window.sessionStorage.getItem("cc_ex_show")!)).toEqual({ key: "place:p-cafe", back: { page: "explore" } });
  });

  it("a Contributor with a spot of their own but no place has no pin, so no way to the map; out today, or with a place, they have (founder, 2026-12-28)", async () => {
    const [church] = contributors;
    const named = async (over: Any) => {
      cleanup();
      start({ contributors: [{ ...church, lat: -25.75, lng: 28.23 }], events: [], places: [], ...over });
      await page();
      fireEvent.change(screen.getByRole("searchbox", { name: "Search everything in Connect" }), { target: { value: "hillside" } });
      await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /Hillside Church/ })[0]); });
      for (let i = 0; i < 5; i++) await act(async () => { await Promise.resolve(); });
      return within(sheet()!).queryAllByText("Show on map");
    };
    expect(await named({})).toEqual([]);
    const theirs = await named({ places: [{ ...places[0], name: "Their hall", organizerId: church.id }] });
    expect(theirs).toHaveLength(1);
    fireEvent.click(theirs[0]);
    expect(JSON.parse(window.sessionStorage.getItem("cc_ex_show")!).key).toBe("place:p-cafe");
    popUps.push({ id: "x1", contributorId: church.id, lat: -25.75, lng: 28.23, spot: "Church Square", endsAt: new Date(NOW + 7200000).toISOString() });
    const [out] = await named({});
    popUps.length = 0;
    fireEvent.click(out);
    expect(JSON.parse(window.sessionStorage.getItem("cc_ex_show")!).key).toBe("contributor:" + church.id);
  });

  it("a listing with no pin has no way to the map", async () => {
    start({ places: [{ ...places[0], lat: null, lng: null }] });
    await openCafe();
    expect(within(sheet()!).queryByText("Show on map")).toBeNull();
  });

  it("a demo listing is marked, and nobody is asked to write to it", async () => {
    start({ places: [{ ...places[0], organizerId: "demo" }], contributors: [] });
    await openCafe();
    expect(sheet()!.textContent).toMatch(/demo/i);
    expect(within(sheet()!).queryByRole("button", { name: "Message" })).toBeNull();
  });

  it("sends what was written, as the person, and offers an organisation only towards a person", async () => {
    start({ ownListings: [{ id: "o1", name: "My Bakery", profilePhoto: "" }] });
    await openCafe();
    fireEvent.click(within(sheet()!).getByRole("button", { name: "Message" }));
    expect(within(sheet()!).queryByRole("button", { name: "Send as someone else" })).toBeNull();
    fireEvent.click(within(sheet()!).getByRole("button", { name: /Send as/ }));
    expect(app.writeMessage).not.toHaveBeenCalled();          // nothing written yet
    fireEvent.change(within(sheet()!).getByRole("textbox"), { target: { value: "  Hello  " } });
    await act(async () => { fireEvent.click(within(sheet()!).getByRole("button", { name: /Send as/ })); });
    expect(app.writeMessage).toHaveBeenCalledWith({ id: "c-cafe", name: "Olive Cafe", photo: "", isOrg: true }, "Hello", "");
    expect(sheet()).toBeNull();
  });

  it("towards a person, an organisation you run can send", async () => {
    start({ ownListings: [{ id: "o1", name: "My Bakery", profilePhoto: "" }] });
    await page();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search everything in Connect" }), { target: { value: "run" } });
    fireEvent.click(screen.getAllByRole("button", { name: /Saturday run/ })[0]);
    fireEvent.click(within(sheet()!).getByRole("button", { name: "Message" }));
    fireEvent.click(within(sheet()!).getByRole("button", { name: "Send as someone else" }));
    fireEvent.click(within(sheet()!).getByRole("button", { name: /My Bakery/ }));
    fireEvent.change(within(sheet()!).getByRole("textbox"), { target: { value: "Hi" } });
    await act(async () => { fireEvent.click(within(sheet()!).getByRole("button", { name: /Send as My Bakery/ })); });
    expect(app.writeMessage).toHaveBeenCalledWith({ id: "u-person", name: "Sam", photo: "", isOrg: false }, "Hi", "o1");
  });
});

describe("the founder's notes of 26 December 2026", () => {
  const block = () => within(document.querySelector("[data-card='biz']") as HTMLElement);

  it("the business block also finds coffee and other places to go, only the ones that are there", async () => {
    await page();
    const pills = within(block().getByRole("group", { name: "What kind" })).getAllByRole("button");
    expect(pills.map((p) => p.textContent)).toEqual(["Businesses", "Coffee", "Run"]);
    fireEvent.click(block().getByRole("button", { name: "Run" }));
    expect(block().getByRole("button", { name: /Saturday run/ })).toBeTruthy();
    expect(block().queryByRole("button", { name: /Olive Cafe/ })).toBeNull();
    fireEvent.click(block().getByRole("button", { name: "See Run" }));
    expect(within(sheet()!).getByRole("heading", { name: "Run" })).toBeTruthy();
    fireEvent.click(within(sheet()!).getByRole("button", { name: "Coffee" }));
    expect(within(sheet()!).getByRole("button", { name: /Olive Cafe/ })).toBeTruthy();
  });

  it("a listing's sheet carries what its owner added, and nothing where they added nothing", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    answers["/api/events/" + id + "/updates"] = { updates: [{ id: "u1", body: "Bring a torch, we start at dusk", created_at: new Date(NOW - 3600000).toISOString() }] };
    answers["/contributors/hillside"] = { data: { social: { youtube: { items: [{ id: "v1", kind: "video", title: "Last year's carols", url: "https://www.youtube.com/watch?v=abc", thumbnail: "https://pics.test/v1.jpg", published_at: new Date(NOW - 86400000).toISOString() }] } } } };
    start({ events: [{ ...events[0], id, description: "Songs under the trees.", bringItems: ["A blanket", "Something to drink"] }] });
    await page();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search everything in Connect" }), { target: { value: "carols" } });
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /Carols in the park/ })[0]); });
    for (let i = 0; i < 5; i++) await act(async () => { await Promise.resolve(); });
    const own = document.querySelector("[data-own='event']") as HTMLElement;
    expect(sheet()!.querySelector(".ex-hero [data-mv2='pull-words']")!.textContent).toBe("Songs under the trees.");      // on its cover photo
    expect(own.textContent).toContain("What to bring");
    expect(own.textContent).toContain("A blanket, Something to drink");
    expect(own.querySelector("[data-updates='strip']")!.textContent).toContain("Bring a torch");
    // its accounts come after all it says about itself, each folded away behind its icon and its name (founder, 2026-12-29)
    const tube = document.querySelector("[data-rows='all'] [data-social='youtube']")!;
    expect(own.compareDocumentPosition(tube) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(tube.textContent).not.toContain("Last year's carols");
    fireEvent.click(tube.querySelector("h3 button")!);
    expect(tube.textContent).toContain("Last year's carols");
    expect(tube.querySelector("h3 [data-mv2='row-brand'] svg")).not.toBeNull();
    // the way there is Show on map here, so the address is not a link to directions
    expect(own.querySelector("a[data-fact='where']")).toBeNull();
    cleanup();
    start({ events: [events[0]] });
    await page();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search everything in Connect" }), { target: { value: "carols" } });
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /Carols in the park/ })[0]); });
    expect(document.querySelector("[data-own='event']")!.textContent).not.toMatch(/What to bring|Updates/);
  });

  it("the page ends in the quiet corner: what somebody kept, and a word to the team that really goes out", async () => {
    start({ savedPlaces: new Set(["p-cafe"]) });
    await page();
    fireEvent.click(screen.getByRole("button", { name: /^Saved/ }));
    expect(within(sheet()!).getByRole("button", { name: /Olive Cafe/ })).toBeTruthy();
    fireEvent.click(within(sheet()!).getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: /^Suggest something/ }));
    expect(within(sheet()!).getByRole("heading", { name: "Suggest something" })).toBeTruthy();
    fireEvent.change(within(sheet()!).getByRole("textbox"), { target: { value: "A swimming club in Hatfield" } });
    answers["/api/suggestions"] = { id: null };
    await act(async () => { fireEvent.click(within(sheet()!).getByRole("button", { name: "Send it" })); });
    expect(asked[asked.length - 1]).toMatchObject({ path: "/api/suggestions", body: { body: "A swimming club in Hatfield" } });
    expect(sheet()).toBeNull();
  });
});

describe("the pull-up over the map", () => {
  const PTA = { lat: -25.7479, lng: 28.2293 };
  const api = { view: () => ({ centre: PTA, user: null }), onView: () => () => {}, frame: vi.fn(), revealSelected: vi.fn() };
  const calls = { onMode: vi.fn(), onShown: vi.fn(), onSelect: vi.fn(), onOpen: vi.fn(), onGo: vi.fn(), onLevelReset: vi.fn() };
  const markers = [...places.map((p) => ({ id: p.id, type: "place" })), ...events.filter((e) => e.status === "published").map((e) => ({ id: e.id, type: "event" }))];
  const props = { hidden: false, markers, apiRef: { current: api }, peek: false, level: 0, restSignal: 0, stripSignal: 0, ...calls };
  const Panel = () => (w.ExploreNear as { Panel: React.ComponentType<Any> }).Panel;
  const level = () => document.querySelector(".ex-near")!.getAttribute("data-level");
  const nav = (id: string) => document.querySelector(`[data-mv2='explore-nav'][data-nav='${id}']`) as HTMLElement;
  beforeEach(() => { w.__ccMap = {}; Object.values(calls).forEach((f) => f.mockClear()); [api.frame, api.revealSelected].forEach((f) => f.mockClear()); });

  it("rests on the nav; Explore raises it, Map puts it away, and Explore again opens the whole page", async () => {
    await act(async () => { render(React.createElement(Panel(), props)); });
    expect(level()).toBe("rest");
    fireEvent.click(nav("explore"));
    expect(level()).toBe("up");
    expect(nav("explore").getAttribute("aria-current")).toBe("page");
    fireEvent.click(nav("map"));
    expect(level()).toBe("rest");
    fireEvent.click(nav("explore"));
    fireEvent.click(nav("explore"));
    expect(calls.onGo).toHaveBeenCalledWith("explore", {});
  });

  it("offers only kinds that are near, and the map shows exactly the cards", async () => {
    await act(async () => { render(React.createElement(Panel(), props)); });
    fireEvent.click(nav("explore"));
    expect([...document.querySelectorAll("button[data-kind]")].map((k) => k.textContent)).toEqual(["Now", "Eat and coffee", "Worship", "Meet", "Business", "Run"]);
    expect(screen.getByText("2 open or on today")).toBeTruthy();
    expect(calls.onShown).toHaveBeenLastCalledWith(["place:p-cafe", "event:e-today"]);
    expect(calls.onSelect).toHaveBeenLastCalledWith("p-cafe");
    expect(api.frame).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Meet" }));
    expect(calls.onShown).toHaveBeenLastCalledWith(["event:e-run1"]);
    fireEvent.click(nav("map"));
    expect(calls.onShown).toHaveBeenLastCalledWith(null);
  });

  it("claims a distance only from where the person is: looking at the whole country, the nearest still show", async () => {
    const far = { ...api, view: () => ({ centre: { lat: -29, lng: 25 }, user: null }) };
    await act(async () => { render(React.createElement(Panel(), { ...props, apiRef: { current: far } })); });
    fireEvent.click(nav("explore"));
    expect(document.querySelectorAll(".ex-ncard").length).toBe(2);
    expect(document.querySelector(".ex-ncard")!.textContent).not.toMatch(/ km/);
    fireEvent.click(screen.getByRole("button", { name: "Eat and coffee" }));
    expect(screen.getByText("1 around here")).toBeTruthy();
    cleanup();
    const me = { ...api, view: () => ({ centre: PTA, user: PTA }) };
    await act(async () => { render(React.createElement(Panel(), { ...props, apiRef: { current: me } })); });
    fireEvent.click(nav("explore"));
    fireEvent.click(screen.getByRole("button", { name: "Eat and coffee" }));
    expect(screen.getByText("1 within 50 km")).toBeTruthy();
    expect(document.querySelector(".ex-ncard")!.textContent).toMatch(/1 km/);
  });

  it("a card chooses its pin, and pressed again opens the listing in the panel of a pin", async () => {
    await act(async () => { render(React.createElement(Panel(), props)); });
    fireEvent.click(nav("explore"));
    const card = () => [...document.querySelectorAll<HTMLElement>(".ex-ncard")][1];
    expect(card().getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(card());
    expect(card().getAttribute("aria-pressed")).toBe("true");
    expect(calls.onOpen).not.toHaveBeenCalled();
    fireEvent.click(card());
    expect(calls.onOpen).toHaveBeenLastCalledWith("e-today", "event", undefined);
    expect(sheet()).toBeNull();                               // one panel over the map, never a sheet beside it (founder, 2026-12-27)
  });

  it("steps aside while a listing is open, and is there again as it was once that closes", async () => {
    let view: ReturnType<typeof render>;
    await act(async () => { view = render(React.createElement(Panel(), props)); });
    fireEvent.click(nav("explore"));
    fireEvent.click(screen.getByRole("button", { name: "Meet" }));
    await act(async () => { view.rerender(React.createElement(Panel(), { ...props, peek: true })); });
    expect(level()).toBe("rest");
    expect(calls.onShown).toHaveBeenLastCalledWith(null);     // every pin is there to swipe through
    await act(async () => { view.rerender(React.createElement(Panel(), props)); });
    expect(level()).toBe("up");
    expect(calls.onShown).toHaveBeenLastCalledWith(["event:e-run1"]);
  });

  it("tucks down to its name and the kinds, so the map can be seen", async () => {
    await act(async () => { render(React.createElement(Panel(), props)); });
    fireEvent.click(nav("explore"));
    fireEvent.click(screen.getByRole("button", { name: /^Near you/ }));
    expect(level()).toBe("low");
    expect(document.querySelector(".ex-ncard")).toBeNull();
    expect(document.querySelectorAll("button[data-kind]").length).toBe(6);
  });

  it("shows a listing another screen asked for, with the way back to it", async () => {
    window.sessionStorage.setItem("cc_ex_show", JSON.stringify({ key: "event:e-today", back: { page: "event", params: { id: "e-today" } } }));
    await act(async () => { render(React.createElement(Panel(), props)); });
    expect(calls.onOpen).toHaveBeenCalledWith("e-today", "event", 14);     // close enough to see where it is
    expect(window.sessionStorage.getItem("cc_ex_show")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back" , hidden: true }));
    expect(calls.onGo).toHaveBeenCalledWith("event", { id: "e-today" });
  });

  it("with nothing near it says so, and offers no kinds", async () => {
    await act(async () => { render(React.createElement(Panel(), { ...props, markers: [] })); });
    fireEvent.click(nav("explore"));
    expect(screen.getByText("Nothing is listed near here yet")).toBeTruthy();
    expect(document.querySelector("button[data-kind]")).toBeNull();
  });

  it("on a wide screen it stands low beside the map, with no nav of its own", async () => {
    setWide(true);
    await act(async () => { render(React.createElement(Panel(), props)); });
    expect(level()).toBe("low");
    expect(document.querySelector("[data-mv2='explore-dock']")).toBeNull();
  });

  it("the pin carousel has the foot of the map to itself", async () => {
    await act(async () => { render(React.createElement(Panel(), { ...props, peek: true })); });
    expect(level()).toBe("rest");
  });
});
