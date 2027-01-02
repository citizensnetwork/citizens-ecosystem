/**
 * One listing, the same wherever it opens (`src/frontend/app/explore-listing.tsx`), and the panel of a pin on the map
 * (`explore-pin.tsx`). Founder, 2026-12-27: the map's cards and pull-up look and work as Explore's do, the row of cards still goes on
 * through every pin, and under a listing there is always more to go down to: nine lists, in his order, each only when it holds something.
 */
import React from "react";
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, act, within } from "@testing-library/react";
import { answers, loadExplore, setApp, setPopUps, setWide, appStub, NOW, places, events, contributors, w } from "./support/exploreScreens";
import type { AppStub, Any } from "./support/exploreScreens";

let app: AppStub;
const start = (over: Any = {}) => { app = appStub(over); setApp(app); };
const $ = (sel: string) => document.querySelector<HTMLElement>(sel);
const $$ = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const settle = async () => { for (let i = 0; i < 8; i++) await act(async () => { await Promise.resolve(); }); };
const HOUR = 3600000;
const iso = (ms: number) => new Date(ms).toISOString();
const PTA = { lat: -25.7479, lng: 28.2293 };

beforeAll(() => loadExplore());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  vi.setSystemTime(NOW);
  window.localStorage.clear();
  window.sessionStorage.clear();
  Object.keys(answers).forEach((k) => delete answers[k]);
  loadExplore();
  setPopUps([]);
  setWide(false);
  start();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const calls = { onIndex: vi.fn(), onRaise: vi.fn(), onBack: vi.fn(), onClose: vi.fn(), returnFocus: vi.fn(), onPick: vi.fn() };
const pin = (l: Any) => ({ id: l.id, type: l.type, title: l.title || l.name, lat: l.lat, lng: l.lng });
/** The panel of a pin, raised on one listing unless told otherwise. */
async function peek(list: Any[], over: Any = {}) {
  Object.values(calls).forEach((f) => f.mockClear());
  const Peek = (w.ExplorePin as { Peek: React.ComponentType<Any> }).Peek;
  const r = render(React.createElement(Peek, { items: list.map(pin), index: 0, raised: true, hidden: false, focusCard: 0, stacked: false, view: { centre: PTA, user: null }, ...calls, ...over }));
  await settle();
  return r;
}
const acts = () => $$(".ex-acts > *").map((a) => a.dataset.act || "wait");
const lists = () => $$(".ex-below > [data-card]").map((c) => c.dataset.card);
const list = (id: string) => within($(`.ex-below [data-card='${id}']`)!);

describe("a pin's cards", () => {
  it("are the very cards of Explore's pull-up, one for each pin, the chosen one pressed", async () => {
    await peek([places[0], events[0]], { raised: false });
    expect($$("[data-mv2='pinpeek'] .ex-ncard").map((c) => [c.dataset.near, c.getAttribute("aria-pressed")])).toEqual([["place:p-cafe", "true"], ["event:e-today", "false"]]);
    expect($(".ex-ncard")!.textContent).toBe("Open until 16:00Olive CafeHospitality & Cafés, Hatfield, press again to open");
    fireEvent.click($$(".ex-ncard")[1]);
    expect(calls.onIndex).toHaveBeenCalledWith(1);
    fireEvent.click($$(".ex-ncard")[0]);
    expect(calls.onRaise).toHaveBeenCalled();
    expect($(".ex-below")).toBeNull();                         // nothing under a card until it is opened
  });

  it("put the picture first: an event wears its day in gold, then its time and its area (founder, 2026-12-27)", async () => {
    await peek([events[1], events[0]], { raised: false });
    const [run, today] = $$("[data-mv2='pinpeek'] .ex-ncard");
    expect(run.querySelector(".ex-ncard-day")!.textContent).toBe("28 Dec");
    expect(run.querySelector(".ex-ncard-when")!.textContent).toMatch(/^10:00/);
    expect(run.querySelectorAll(".ex-ncard-when svg").length).toBe(1);
    expect(within(run).getByText("Saturday run")).toBeTruthy();
    expect(run.getAttribute("aria-label")).toBeNull();          // what it shows is what is heard
    expect(today.querySelector(".ex-ncard-when")!.textContent).toMatch(/^Today, 15:00/);
    expect(run.querySelector(".ex-ncard-stat")).toBeNull();
  });

  it("carry the profile picture of whoever runs it beside the name, and the ring of their Moment on it (founder, 2026-12-27)", async () => {
    const logo = "https://pics.test/hillside.png";
    const people = contributors.map((c) => (c.id === "c-church" ? { ...c, profilePhoto: logo } : c));
    start({ contributors: people, events: [{ ...events[0], moment: "new" }, events[1]] });
    await peek([events[0], places[0]], { raised: false });
    const [ringed, plain] = $$("[data-mv2='pinpeek'] .ex-ncard");
    expect(ringed.querySelector(".ex-ncard-face img")!.getAttribute("src")).toBe(logo);
    expect(ringed.querySelector(".ex-portrait")!.getAttribute("data-ring")).toBe("new");
    expect(plain.querySelector(".ex-ncard-face")).toBeNull();       // no picture is made up
    fireEvent.click(ringed.querySelector(".ex-ncard-face")!);
    expect((w.MomentView as { face: ReturnType<typeof vi.fn> }).face).toHaveBeenCalledWith("event", "e-today", "c-church");
    expect(calls.onRaise).not.toHaveBeenCalled();                    // the picture opens the Moment, not the listing
  });

  it("wear the gold calendar only where something is coming up", async () => {
    const quiet = { ...places[0], id: "p-quiet", name: "Quiet Books", organizerId: "c-church" };
    start({ places: [places[0], quiet], events: [{ ...events[0], placeId: "p-cafe" }] });
    await peek([places[0], quiet], { raised: false });
    const [cafe, other] = $$("[data-mv2='pinpeek'] .ex-ncard");
    expect(cafe.querySelector(".ex-ncard-soon svg")).not.toBeNull();
    expect(within(cafe).getByRole("img", { name: "Events coming up" })).toBeTruthy();
    expect(other.querySelector(".ex-ncard-soon")).toBeNull();
  });

  it("say how far it is only when that is measured from the person", async () => {
    await peek([places[0]], { raised: false, view: { centre: PTA, user: PTA } });
    expect($(".ex-ncard")!.textContent).toContain("1 km");
  });

  it("keep a card for a pin Explore does not list, so the row and the map never lose count", async () => {
    start({ events: [{ ...events[0], id: "e-mine", visibility: "private", title: "Only mine" }, events[1]] });
    await peek([{ ...events[0], id: "e-mine", title: "Only mine" }, events[1]], { raised: false });
    expect($$(".ex-ncard").map((c) => c.dataset.near)).toEqual(["event:e-mine", "event:e-run1"]);
  });
});

describe("a listing in the panel of a pin", () => {
  it("has a profile picture beside its name that opens: whoever runs it, else its own photo, else the icon of what it is", async () => {
    const logo = "https://pics.test/hillside.png";
    start({ contributors: contributors.map((c) => (c.id === "c-church" ? { ...c, profilePhoto: logo } : c)) });
    await peek([events[0]]);
    expect($(".ex-sheet-top .ex-portrait img")!.getAttribute("src")).toBe(logo);
    fireEvent.click(screen.getByRole("button", { name: "See the picture of Hillside Church" }));
    expect((w.MomentView as { face: ReturnType<typeof vi.fn> }).face).toHaveBeenCalledWith("event", "e-today", "c-church");
    cleanup();
    start();
    await peek([places[0]]);                                         // its Contributor has none
    expect($(".ex-sheet-top .ex-portrait img")!.getAttribute("src")).toBe(places[0].coverPhoto);
    cleanup();
    start({ places: [{ ...places[0], coverPhoto: "" }] });
    await peek([places[0]]);
    expect($(".ex-sheet-top .ex-portrait img")).toBeNull();
    expect($(".ex-sheet-top .ex-portrait svg")).not.toBeNull();
    expect($(".ex-portrait-go")).toBeNull();                         // nothing to open
  });

  it("has the same colour behind its cover as its card, for a see-through one (founder, 2026-12-29)", async () => {
    await peek([places[0]], { raised: false });
    const card = $(".ex-ncard")!.style.getPropertyValue("--who");
    expect(card).toMatch(/^var\(--/);
    cleanup();
    await peek([places[0]]);
    expect($(".ex-hero-pic")!.style.backgroundColor).toBe(card);
    // a page takes it by category, and an organisation in business with none is a business on its card too
    const { toneOf, colourOf } = w.ExploreKit as { toneOf: (x: Any) => string; colourOf: (r: Any) => string };
    expect(toneOf(places[0])).toBe(card);
    expect(toneOf({ kind: "business" })).toBe(colourOf({ group: "business" }));
    expect(toneOf({ kind: "ministry" })).toBe(colourOf({ group: "" }));
  });

  it("opens with its cover, sharp; a place without one shows its organisation's; a logo is no cover (founder, 2026-12-28)", async () => {
    const cover = "https://pics.test/hall.jpg";
    const pic = () => $(".ex-hero-pic img")?.getAttribute("src") || "";
    await peek([places[0]]);
    expect(pic()).toBe(places[0].coverPhoto);
    expect($("[data-row-kind='gallery']")).toBeNull();              // one photo is the cover, not a row as well
    cleanup();
    const bare = { ...places[0], coverPhoto: "" };
    const runs = (over: Any) => contributors.map((c) => (c.id === places[0].organizerId ? { ...c, ...over } : c));
    start({ places: [bare], contributors: runs({ coverPhoto: cover }) });
    await peek([bare]);
    expect(pic()).toBe(cover);
    cleanup();
    await peek([bare], { raised: false });                          // its card shows the very same one
    expect($(".ex-ncard .ex-fill")!.getAttribute("src")).toBe(cover);
    expect($(".ex-ncard-none")).toBeNull();
    cleanup();
    start({ places: [bare], contributors: runs({ coverPhoto: "", profilePhoto: "https://pics.test/logo.png" }) });
    await peek([bare]);
    expect(pic()).toBe("");
    cleanup();
    await peek([bare], { raised: false });
    expect($(".ex-ncard-none")).not.toBeNull();                     // a logo is no cover on the card either
    cleanup();
    await peek([bare]);
    expect($(".ex-hero")!.hasAttribute("data-cover")).toBe(false);
  });

  it("says no distance on the map while nobody knows where the person is, and from them when they share it", async () => {
    await peek([places[0]], { view: { centre: { lat: -33.9, lng: 18.4 }, user: null } });
    expect($(".ex-sheet-top p")!.textContent).toBe("Hospitality & Cafés, Hatfield");
    cleanup();
    await peek([places[0]], { view: { centre: { lat: -33.9, lng: 18.4 }, user: PTA } });
    expect($(".ex-sheet-top p")!.textContent).toMatch(/1 km away$/);
  });

  it("has the top of a sheet: its name takes the focus, and the way out closes it all, or goes back to the listing it came from", async () => {
    await peek([places[0]]);
    const name = screen.getByRole("heading", { level: 2, name: "Olive Cafe" });
    expect(document.activeElement).toBe(name);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(calls.onClose).toHaveBeenCalledTimes(1);
    cleanup();
    await peek([places[0]], { stacked: true });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(calls.onBack).toHaveBeenCalledTimes(1);
    expect(calls.onClose).not.toHaveBeenCalled();
  });

  it("says the same, in the same order, as Explore's own sheet of that listing", async () => {
    const said = () => ({ acts: acts().filter((a) => a !== "map" && a !== "directions"), lines: $$(".ex-pin-in > .ex-lines [data-line], .ex-sheet-in > .ex-lines [data-line]").map((l) => l.dataset.line), lists: lists() });
    await peek([places[0]]);
    const onMap = said();
    expect(acts()).toContain("directions");
    cleanup();
    await act(async () => { render(React.createElement((w.ConnectExplore as { Page: React.ComponentType }).Page)); });
    fireEvent.change(screen.getByRole("searchbox", { name: "Search everything in Connect" }), { target: { value: "olive" } });
    fireEvent.click(screen.getAllByRole("button", { name: /Olive Cafe/ })[0]);
    await settle();
    expect(acts()).toContain("map");
    expect(said()).toEqual(onMap);
  });

  it("opens who runs it, and anything under it, in this same panel", async () => {
    await peek([places[0]]);
    fireEvent.click($("[data-line='host']")!);
    expect(calls.onPick).toHaveBeenCalledWith("c-cafe", "contributor");
    fireEvent.click(list("next").getAllByRole("button")[0]);
    expect(calls.onPick).toHaveBeenLastCalledWith("e-today", "event");
    expect($("[data-sheet]")).toBeNull();
    // what is not a listing opens as a sheet over it, and Escape is that sheet's
    fireEvent.click(screen.getByRole("button", { name: "Message" }));
    expect(within($("[data-sheet]")!).getByRole("heading", { name: "Message Olive Cafe" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect($("[data-sheet]")).toBeNull();
    expect(calls.onBack).not.toHaveBeenCalled();
  });

  it("says once that a Contributor is out right now, with their own card for it", async () => {
    setPopUps([{ id: "x1", contributorId: "c-church", lat: PTA.lat, lng: PTA.lng, spot: "Church Square", endsAt: iso(NOW + 2 * HOUR) }]);
    await peek([contributors[0]]);
    expect($("[data-here-now='x1']")).not.toBeNull();
    expect($("[data-line='hours']")).toBeNull();
    expect($("[data-act='directions']")).not.toBeNull();
  });
});

describe("its buttons", () => {
  const site = { ...places[0], website: "https://olive.test", phone: "+27 12 555 0100" };
  const chosen = (keys: string[]) => ({ data: { display: { place: { section: { show: ["gallery"], chosen: false }, button: { show: keys, most: 2, chosen: true } } } } });

  it("are the drawing's four, then every other one that has something behind it, sideways", async () => {
    start({ places: [site] });
    await peek([site]);
    expect(acts()).toEqual(["follow", "save", "directions", "share", "contact", "website"]);
    expect($(".ex-acts")!.classList.contains("ex-hs")).toBe(true);
    expect($("[data-act='website']")!.getAttribute("rel")).toBe("noopener noreferrer");
    await act(async () => { fireEvent.click($("[data-act='contact']")!); });
    expect($$("[data-mv2='la-row']").map((r) => r.getAttribute("href"))).toContain("tel:+27125550100");
  });

  it("put the two their Contributor chose right after the first", async () => {
    answers["/contributors/olive"] = chosen(["website", "contact"]);
    start({ places: [site] });
    await peek([site]);
    expect(acts()).toEqual(["follow", "website", "contact", "save", "directions", "share"]);
  });

  it("hold their places while that choice is on its way, so nothing moves under a finger", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    start({ places: [site], contributors: [contributors[0], { ...contributors[1], slug: "olive-slow" }] });
    await peek([site]);
    expect(acts()).toEqual(["follow", "wait", "wait", "wait"]);
  });
});

describe("under a listing", () => {
  const near = (km: number) => ({ lat: PTA.lat + km / 111.2, lng: PTA.lng });
  const cafe2 = { ...places[0], id: "p-second", name: "Second Cup", ...near(3), organizerId: "c-church" };
  const far = { ...places[0], id: "p-cape", name: "Cape Coffee", lat: -33.92, lng: 18.42, organizerId: "x" };
  const lets = { ...events[1], id: "e-lets", title: "Let's walk", seriesId: "", letsStarter: "", startsAt: iso(NOW + 30 * HOUR), endsAt: iso(NOW + 31 * HOUR) };

  it("stand the founder's lists in his order, and only those that hold something", async () => {
    const starter = ((w.LETS as { STARTERS?: { id: string }[] }).STARTERS || [])[0];
    start({
      places: [places[0], cafe2, far], events: [...events, { ...lets, letsStarter: starter ? starter.id : "" }],
      newsPosts: [{ id: "n1", contributorId: "c-church", title: "New roof", body: "Up at last", createdAt: iso(NOW - 24 * HOUR) }, { id: "n-old", contributorId: "c-church", title: "Last year", body: "", createdAt: iso(NOW - 90 * 24 * HOUR) }],
      ideas: [{ id: "i1", title: "Community garden", votes: 12, status: "voting" }, { id: "i2", title: "Already built", votes: 90, status: "done" }],
    });
    await peek([places[0]]);
    expect(lists()).toEqual(["like", "next", "needs", "biz", "fresh", "news", "lets"]);
    expect($$(".ex-below h2").map((t) => t.textContent)).toEqual(["More like this", "Coming up", "What do you need?", "Business", "New this week", "Updates from organisations", "Let\u2019s and community projects"]);
    // the same kind of place, never the listing itself, and nothing from another city
    expect($$("[data-card='like'] .ex-ncard").map((c) => c.dataset.near)).toEqual(["place:p-second"]);
    // soonest first, a run of dates once, and a Let's only in its own list
    expect(list("next").getAllByRole("button").map((b) => b.querySelector(".ex-t b")!.textContent)).toEqual(["Carols in the park", "Saturday run"]);
    expect($("[data-card='news']")!.textContent).toContain("New roof");
    expect($("[data-card='news']")!.textContent).not.toContain("Last year");
    expect(list("lets").getAllByRole("button").map((b) => b.querySelector("b")!.textContent)).toEqual(["Let's walk", "Community garden"]);
    expect($("[data-card='lets']")!.textContent).toContain("12 votes");
    fireEvent.click(list("lets").getByRole("button", { name: /Community garden/ }));
    expect(app.go).toHaveBeenLastCalledWith("community");
    const opened = vi.spyOn(w.CitizensPosts as { open: () => void }, "open");
    fireEvent.click(list("news").getByRole("button", { name: /New roof/ }));
    expect(opened).toHaveBeenCalledWith(expect.objectContaining({ id: "n1", body: "Up at last" }));      // where every post of theirs opens (citizensPosts.test.tsx)
    fireEvent.click(screen.getByRole("button", { name: "All of Explore" }));
    expect(app.go).toHaveBeenLastCalledWith("explore");
  });

  it("with nothing else listed there is only the way to all of Explore", async () => {
    start({ places: [{ ...places[0], category: "", organizerId: "" }], events: [], contributors: [] });
    await peek([places[0]]);
    expect(lists()).toEqual([]);
    expect(screen.getByRole("button", { name: "All of Explore" })).toBeTruthy();
  });

  it("a need opens where it stands, as a room, and folds back to its bubble", async () => {
    await peek([places[0]]);
    const bubbles = () => $$("[data-card='needs'] [data-bubble]").map((b) => b.dataset.bubble);
    const before = bubbles();
    fireEvent.click($(`[data-bubble='${before[0]}']`)!);
    expect(bubbles()).toEqual(before.slice(1));
    expect(lists()).toContain(before[0]);
    fireEvent.click(within($(`[data-card='${before[0]}']`)!).getByRole("button", { name: /a bubble again/ }));
    expect(bubbles()).toEqual(before);
  });

  it("asks who serves the area online by the area it worked out itself, and lists only those who do", async () => {
    const area = "22222222-2222-4222-8222-222222222222";
    const person = (id: string, name: string, presence: string) => ({ id, name, category: "media-broadcasting", presence, served: { id: area, name: "Pretoria", level: "place" } });
    answers["/service-areas"] = { data: [{ id: area, parent_id: null, level: "place", name: "Pretoria", slug: "pretoria", bbox_south: -26, bbox_west: 28, bbox_north: -25.5, bbox_east: 28.5, centroid_lat: -25.75, centroid_lng: 28.23 }] };
    answers["/serving?area=" + area] = { data: { area: { id: area, name: "Pretoria", level: "place" }, main: [person("33333333-3333-4333-8333-333333333333", "Radio Hope", "online"), person("44444444-4444-4444-8444-444444444444", "Soup on wheels", "no_fixed_place")], also_served_by: [] } };
    await peek([places[0]]);
    await settle();
    expect(list("online").getAllByRole("button").map((b) => b.querySelector("b")!.textContent)).toEqual(["Radio Hope"]);
    fireEvent.click(list("online").getByRole("button", { name: /Radio Hope/ }));
    expect(app.go).toHaveBeenLastCalledWith("profile", { id: "33333333-3333-4333-8333-333333333333" });
  });
});

describe("Back, one listing at a time", () => {
  it("every sheet that is open is a step of its own", async () => {
    let guards: (() => void)[] = [];
    const useGuard = (on: boolean, back: () => void) => {
      const last = React.useRef(back);
      last.current = back;
      React.useEffect(() => { if (!on) return undefined; const g = () => last.current(); guards.push(g); return () => { guards = guards.filter((o) => o !== g); }; }, [on]);
    };
    w.useBackGuard = useGuard;
    await act(async () => { render(React.createElement((w.ConnectExplore as { Page: React.ComponentType }).Page)); });
    fireEvent.click(within($("[data-card='biz']")!).getByRole("button", { name: /See/ }));
    fireEvent.click(within($("[data-sheet]")!).getByRole("button", { name: /Olive Cafe/ }));
    await settle();
    expect(guards.length).toBe(2);
    await act(async () => { guards[guards.length - 1](); });
    expect($("[data-sheet]")!.dataset.sheet).toBe("biz");
    expect(guards.length).toBe(1);
    await act(async () => { guards[0](); });
    expect($("[data-sheet]")).toBeNull();
    w.useBackGuard = () => {};
  });
});
