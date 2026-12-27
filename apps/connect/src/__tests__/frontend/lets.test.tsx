/**
 * "Let's…" gatherings (issue #313). Starters preset a category, the citizen cap
 * skips a known starter and still blocks an ordinary event, and the page lists
 * only public upcoming Let's rows. The database rule is migration 202.
 */
import React from "react";
import ReactDOM from "react-dom";
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserJs } from "./support/browserJs";
import { citizensWorld } from "./support/loadFrontend";

type Starter = { id: string; label: string; category: string; icon: string };
type LetsApi = {
  STARTERS: Starter[];
  starterById: (id: unknown) => Starter | null;
  LETS_CAP: number;
  communityInsertBlocked: (input: { role?: string; letsStarter?: string; recentNonLets?: number; recentLets?: number; limit?: number; letsLimit?: number }) => boolean;
  letsUpdateBlocked: (input: { actor?: string; letsStarter?: string; nextLetsStarter?: string | null; category?: string; nextCategory?: string | null }) => boolean;
  upcomingLets: (events: unknown[], now?: number) => { id: string; title: string }[];
  fromApiRow: (row: unknown) => { id: string; letsStarter: string } | null;
  mergeActivities: (local: { id: string; title?: string }[], remote: { id: string; title?: string }[]) => { id: string; title?: string }[];
  letsFeedPath: (now?: Date) => string;
  whenChoices: (now: Date) => { id: string; date: string; every: string }[];
  areaAt: (areas: Area[], here: { lat: number; lng: number } | null, within: number) => Area | null;
  whereChoices: (city: Area | null, suburbs: Area[], near: Area | null) => { id: string; area: Area | null }[];
  presetOf: (starter: string, title: string, when: { id: string; date: string; every: string }, where: { id: string; area: Area | null }) => Record<string, unknown>;
  tierFor: (tiers: Tier[], people: number) => Tier | null;
  goalRanges: (tiers: Tier[]) => [number, number][];
};
type Area = {
  id: string;
  name: string;
  parent_id: string | null;
  level: string;
  centroid_lat: number | null;
  centroid_lng: number | null;
};
type Tier = { id: string; label: string; min: number; max: number };
const area = (id: string, name: string, lat: number | null, lng: number | null, level = "suburb"): Area => ({
  id,
  name,
  parent_id: null,
  level,
  centroid_lat: lat,
  centroid_lng: lng,
});
const CITY = area("city", "Pretoria", -25.7479, 28.2293, "place");
const NORTH = area("north", "North Side", -25.7, 28.2);
const SOUTH = area("south", "South Side", -25.85, 28.25);

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");
const load = (file: string) => new Function("window", "React", "ReactDOM", "document", browserJs(read("src/frontend/app/" + file)))(window, React, ReactDOM, document);

let L: LetsApi;
const showSignIn = vi.fn();
const openCreate = vi.fn();
const go = vi.fn();
const toggleIdeaVote = vi.fn();
const submitIdea = vi.fn();
const toggleConnect = vi.fn();
const toast = vi.fn();
const scheduleKingdomProject = vi.fn();
const confirmIdea = vi.fn();
/** who is going to a gathering, by its id: what people_attending_event would answer */
const going: Record<string, { id: string; name: string; photo: string }[]> = {};

beforeAll(() => {
  const w = window as unknown as Record<string, unknown>;
  w.Icon = function Icon({ name }: { name: string }) {
    return React.createElement("svg", { "data-icon": name });
  };
  w.MapV2Explore = {
    useNarrow: () => false,
    groupOf: (item: { category?: string }) => (item && item.category === "worship-prayer" ? "worship" : ""),
  };
  w.WORLD = citizensWorld;
  w.useBackGuard = () => {};
  w.ConnectChrome = { useArea: () => "" };
  w.CCServing = { fetchAreas: async (q: string) => ({ areas: q ? [NORTH, SOUTH] : [CITY] }) };
  w.CCServices = {
    Finder: () => React.createElement("div", { role: "dialog", "aria-label": "Finder" }),
  };
  w.UI = {
    SmartImage: ({ src }: { src: string }) => React.createElement("img", { src, alt: "" }),
    Avatar: ({ name }: { name: string }) => React.createElement("i", { "data-avatar": name }),
  };
  w.CCPeopleAttending = {
    loadPeople: async (_sb: unknown, id: string) => ({
      ok: true,
      people: going[id] || [],
      hasMore: false,
    }),
  };
  ["data.tsx", "location-lib.tsx", "kept-lib.tsx", "lets-lib.tsx", "map-v2-strings.tsx", "map-v2-time.tsx", "do-kit.tsx", "do.tsx", "lets.tsx", "projects.tsx"].forEach(load);
  L = w.LETS as LetsApi;
});

afterEach(() => {
  cleanup();
  showSignIn.mockClear();
  openCreate.mockClear();
  go.mockClear();
  toggleIdeaVote.mockClear();
  submitIdea.mockClear();
  [toggleConnect, toast, scheduleKingdomProject, confirmIdea].forEach((f) => f.mockClear());
  Object.keys(going).forEach((id) => delete going[id]);
  window.localStorage.clear();
  (window as unknown as { useKept: { clear: () => void } }).useKept.clear();
  vi.unstubAllGlobals();
});

function app(extra: Record<string, unknown> = {}) {
  (window as unknown as Record<string, unknown>).useApp = () => ({
    authed: true,
    events: [],
    isAdmin: false,
    realUser: null,
    contributors: [],
    connected: new Set(),
    nav: { page: "do", params: {} },
    toggleConnect,
    toast,
    scheduleKingdomProject,
    confirmIdea,
    shareLink: vi.fn(),
    ideas: [],
    toggleIdeaVote,
    submitIdea,
    showSignIn,
    openCreate,
    go,
    ...extra,
  });
}

describe("starters", () => {
  it("has the eight gatherings, each presetting an existing event category", () => {
    const data = loadFrontendData();
    expect(L.STARTERS.map((s) => s.id)).toEqual(["evangelise", "run", "pray", "worship", "social", "clean-up", "coffee", "flashmob"]);
    for (const s of L.STARTERS) {
      expect(s.label.startsWith("Let's "), s.id).toBe(true);
      expect(
        data.EVENT_CATEGORIES.some((c: { id: string }) => c.id === s.category),
        s.category,
      ).toBe(true);
    }
    expect(L.starterById("pray")).toMatchObject({ category: "worship-prayer" });
    expect(L.starterById("nope")).toBeNull();
    expect(L.starterById("")).toBeNull();
  });
});

describe("the citizen cap", () => {
  const blocked = (over: Record<string, unknown>) => L.communityInsertBlocked({ role: "citizen", recentNonLets: 1, limit: 1, ...over });

  it("keeps the ordinary cap at one and caps Let's rows at four", () => {
    expect(L.LETS_CAP).toBe(4);
    expect(L.communityInsertBlocked({ role: "citizen", recentNonLets: 0, limit: 1 })).toBe(false);
    expect(blocked({})).toBe(true);
    expect(blocked({ letsStarter: "pray", recentNonLets: 5, recentLets: 0 })).toBe(false);
    expect(blocked({ letsStarter: "pray", recentLets: 3 })).toBe(false);
    expect(blocked({ letsStarter: "flashmob", recentLets: 4 })).toBe(true);
    expect(L.communityInsertBlocked({ role: "citizen", letsStarter: "coffee", recentLets: 4 })).toBe(true);
  });

  it("does not treat an unknown marker as a Let's event, and does not cap a contributor", () => {
    expect(blocked({ letsStarter: "spam" })).toBe(true);
    expect(blocked({ letsStarter: "" })).toBe(true);
    expect(
      L.communityInsertBlocked({
        role: "contributor",
        recentNonLets: 9,
        recentLets: 9,
        letsStarter: "pray",
      }),
    ).toBe(false);
    expect(L.communityInsertBlocked({ role: "admin", recentNonLets: 9, recentLets: 9 })).toBe(false);
    expect(L.communityInsertBlocked({})).toBe(false);
  });

  it("does not let Let's rows consume the ordinary cap", () => {
    expect(
      L.communityInsertBlocked({
        role: "citizen",
        recentNonLets: 0,
        recentLets: 4,
        limit: 1,
        letsStarter: "",
      }),
    ).toBe(false);
  });

  it("rejects a category change or a cleared marker on a Let's row, and allows a title edit", () => {
    const row = { letsStarter: "pray", category: "worship-prayer" };
    expect(L.letsUpdateBlocked({ ...row, nextCategory: "sport-recreation" })).toBe(true);
    expect(L.letsUpdateBlocked({ ...row, nextLetsStarter: "" })).toBe(true);
    expect(L.letsUpdateBlocked({ ...row, nextLetsStarter: null })).toBe(true);
    expect(L.letsUpdateBlocked({ ...row })).toBe(false);
    expect(L.letsUpdateBlocked({ ...row, nextCategory: "sport-recreation", actor: "admin" })).toBe(false);
    expect(L.letsUpdateBlocked({ letsStarter: "", category: "church-services", nextCategory: "kids" })).toBe(false);
  });
});

describe("the list", () => {
  const NOW = Date.UTC(2026, 9, 10, 8, 0, 0);
  const event = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    title: id,
    category: "worship-prayer",
    letsStarter: "pray",
    status: "published",
    visibility: "public",
    startsAt: new Date(NOW + 86400000).toISOString(),
    location: "Church Square",
    ...extra,
  });

  it("keeps public upcoming Let's rows and drops ordinary, private, cancelled and finished ones", () => {
    const rows = L.upcomingLets(
      [
        event("soon"),
        event("ordinary", { letsStarter: "" }),
        event("private", { visibility: "private" }),
        event("cancelled", { status: "cancelled" }),
        event("done", {
          startsAt: new Date(NOW - 3 * 86400000).toISOString(),
          endsAt: new Date(NOW - 86400000).toISOString(),
        }),
      ],
      NOW,
    );
    expect(rows.map((r) => r.id)).toEqual(["soon"]);
  });

  it("reads a feed row only when the starter is known", () => {
    expect(
      L.fromApiRow({
        id: "a",
        title: "Pray",
        lets_starter: "pray",
        date: "2026-10-12T09:00:00.000Z",
        category: "worship-prayer",
      })?.letsStarter,
    ).toBe("pray");
    expect(L.fromApiRow({ id: "b", lets_starter: "nope" })).toBeNull();
    expect(L.fromApiRow(null)).toBeNull();
  });

  it("lets a just-created local row stay beside the feed, with the feed winning on the same id", () => {
    const merged = L.mergeActivities(
      [
        { id: "local", title: "Local" },
        { id: "both", title: "Old" },
      ],
      [
        { id: "both", title: "Fresh" },
        { id: "remote", title: "Remote" },
      ],
    );
    expect(merged.map((r) => r.id)).toEqual(["both", "local", "remote"]);
    expect(merged[0]).toMatchObject({ title: "Fresh" });
  });

  it("asks the events feed for Let's rows only", () => {
    const url = new URL(L.letsFeedPath(new Date(2026, 9, 10, 15, 0)), "https://x.example");
    expect(url.pathname).toBe("/api/v1/events");
    expect(url.searchParams.get("lets")).toBe("1");
    expect(url.searchParams.get("limit")).toBe("100");
    expect(url.searchParams.get("from")).toBeTruthy();
  });
});

describe("the sentence's choices", () => {
  it("has a word for every starter, and no word without one", () => {
    const words = (window as unknown as { MapV2Strings: { lets: { what: Record<string, string> } } }).MapV2Strings.lets.what;
    expect(Object.keys(words).sort()).toEqual(L.STARTERS.map((s) => s.id).sort());
  });

  const ids = (now: Date) => L.whenChoices(now).map((c) => c.id);
  it("offers real days: this Saturday, tomorrow, a named day only while it is near, and every week without a day", () => {
    const wednesday = L.whenChoices(new Date(2026, 9, 14, 22, 0));
    expect(wednesday).toEqual([
      { id: "saturday", date: "2026-10-17", every: "" },
      { id: "tomorrow", date: "2026-10-15", every: "" },
      { id: "weekly", date: "", every: "week" },
    ]);
    expect(ids(new Date(2026, 9, 16))).toEqual(["saturday", "weekly"]); // Friday: tomorrow is that Saturday
    const saturday = L.whenChoices(new Date(2026, 11, 26));
    expect(saturday[0]).toEqual({ id: "nextSaturday", date: "2027-01-02", every: "" });
    expect(saturday.map((c) => [c.id, c.date])).toContainEqual(["newYearsEve", "2026-12-31"]);
    expect(saturday.map((c) => [c.id, c.date])).toContainEqual(["newYear", "2027-01-01"]);
    expect(ids(new Date(2026, 11, 10))).toContain("christmasEve");
    expect(ids(new Date(2026, 11, 9))).not.toContain("christmasEve");
  });

  it("starts with the suburb they are in, else the city, and offers every listed area once", () => {
    expect(L.areaAt([NORTH, SOUTH], { lat: -25.71, lng: 28.2 }, 6)?.id).toBe("north");
    expect(L.areaAt([NORTH, SOUTH], { lat: -26.5, lng: 28.2 }, 6)).toBeNull();
    expect(L.areaAt([area("x", "No middle", null, null)], { lat: 0, lng: 0 }, 6)).toBeNull();
    expect(L.areaAt([NORTH], null, 6)).toBeNull();
    const list = (near: Area | null) => L.whereChoices(CITY, [NORTH, SOUTH], near).map((c) => c.id);
    expect(list(SOUTH)).toEqual(["south", "church", "park", "home", "city", "north"]);
    expect(list(null)).toEqual(["city", "church", "park", "home", "north", "south"]);
    expect(L.whereChoices(null, [], null).map((c) => c.id)).toEqual(["church", "park", "home"]);
  });

  it("hands the new event its name, kind and day, and a pin to start from only for an area", () => {
    const day = { id: "saturday", date: "2026-10-17", every: "" };
    expect(L.presetOf("run", "Let\u2019s run in North Side", day, { id: "north", area: NORTH })).toEqual({
      letsStarter: "run",
      title: "Let\u2019s run in North Side",
      date: "2026-10-17",
      every: "",
      near: { lat: -25.7, lng: 28.2 },
    });
    expect(L.presetOf("run", "Let\u2019s run in a park", day, { id: "park", area: null })).not.toHaveProperty("near");
  });

  it("reads a need's goal from the number of people it takes", () => {
    const tiers = (window as unknown as { WORLD: { configuration: { ideas: { tiers: Tier[] } } } }).WORLD.configuration.ideas.tiers;
    for (const t of tiers) {
      expect(L.tierFor(tiers, t.max)).toBeTruthy();
      expect(L.goalRanges(tiers).some(([from, till]) => t.min >= from && t.max <= till)).toBe(true);
    }
    for (const n of [0, -1, 2.5, NaN]) expect(L.tierFor(tiers, n)).toBeNull();
  });
});

describe("the page", () => {
  const show = () => render(React.createElement((window as unknown as { DoPage: React.ComponentType }).DoPage));
  const feed = (data: unknown[]) => vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data }) }));
  const slot = (name: string) => document.querySelector(`[data-slot='${name}']`)!;
  const need = {
    id: "n1",
    title: "A homework club",
    description: "A homework club on Saturdays",
    votes: 12,
    threshold: 20,
    status: "voting",
    votedByMe: false,
  };
  it("opens the new event with what the sentence says, and asks a guest to sign in", async () => {
    feed([]);
    app({ authed: false });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Put it on the map" }));
    expect(showSignIn).toHaveBeenCalledTimes(1);
    expect(openCreate).not.toHaveBeenCalled();
    cleanup();

    app();
    show();
    await screen.findByText("in Pretoria");
    fireEvent.click(slot("what"));
    fireEvent.click(screen.getByRole("button", { name: "have coffee" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(slot("where"));
    fireEvent.click(screen.getByRole("button", { name: "in North Side" }));
    fireEvent.click(slot("when"));
    fireEvent.click(screen.getByRole("button", { name: "every week" }));
    fireEvent.click(screen.getByRole("button", { name: "Put it on the map" }));
    expect(openCreate).toHaveBeenCalledWith("event", null, {
      letsStarter: "coffee",
      title: "Let\u2019s have coffee in North Side",
      date: "",
      every: "week",
      near: { lat: -25.7, lng: 28.2 },
    });
  });

  it("marks the word now chosen, and Escape closes the choices and gives the word its focus back", async () => {
    feed([]);
    app();
    show();
    (slot("what") as HTMLElement).focus();
    fireEvent.click(slot("what"));
    expect(screen.getByRole("dialog")).toHaveTextContent("Let\u2019s\u2026");
    expect(screen.getByRole("button", { name: "pray" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(slot("what"));
    await screen.findByText("in Pretoria");
  });

  it("lists a Let's event and hides an ordinary one", async () => {
    // a week ahead of the run: the page drops finished events against the real clock (a fixed date here went stale
    // on 2026-12-02 and failed every run after it)
    const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString();
    const id = "11111111-1111-4111-8111-111111111111";
    feed([
      {
        id,
        title: "A very long gathering name",
        lets_starter: "clean-up",
        category: "community-upliftment",
        date: nextWeek,
        location: "Church Square, Pretoria",
      },
    ]);
    app({
      events: [
        {
          id: "ordinary",
          title: "Sunday service",
          category: "church-services",
          letsStarter: "",
          status: "published",
          visibility: "public",
          startsAt: nextWeek,
        },
      ],
    });
    show();
    const line = await screen.findByRole("button", {
      name: /A very long gathering name.*Church Square$/,
    });
    expect(screen.queryByText("Sunday service")).toBeNull();
    fireEvent.click(line);
    expect(go).toHaveBeenLastCalledWith("event", { id });
    fireEvent.click(screen.getAllByRole("button", { name: "View all" })[0]);
    expect(go).toHaveBeenLastCalledWith("lets");
  });

  it("draws no gatherings section without gatherings, and says so with a retry when the feed fails", async () => {
    feed([]);
    app();
    show();
    await screen.findByText("in Pretoria");
    expect(screen.queryByText("Already happening")).toBeNull();
    cleanup();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load gatherings.");
    feed([]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await vi.waitFor(() => expect(screen.queryByText("Already happening")).toBeNull());
  });

  it("shows the needs people can still join, counts them in, and leads to what became of the others", async () => {
    feed([]);
    app({ ideas: [need, { ...need, id: "n2", title: "A finished one", status: "completed" }] });
    show();
    expect(screen.getByText("12 of 20 people")).toBeTruthy();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "12");
    expect(screen.queryByText("A finished one")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Count me in" }));
    expect(toggleIdeaVote).toHaveBeenCalledWith("n1");
    fireEvent.click(screen.getByRole("button", { name: "View all" }));
    expect(go).toHaveBeenLastCalledWith("community");
    fireEvent.click(screen.getByRole("button", { name: /See what became of others/ }));
    expect(go).toHaveBeenLastCalledWith("community", { tab: "process" });
    await screen.findByText("in Pretoria");
  });

  it("suggests a need with one line and a number, and only a number a goal can be", async () => {
    feed([]);
    app();
    show();
    fireEvent.click(screen.getByRole("button", { name: "Suggest one" }));
    const words = screen.getByLabelText("What is needed?");
    const people = screen.getByLabelText("How many people would it take?");
    fireEvent.change(words, { target: { value: "Club" } });
    fireEvent.change(people, { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Suggest it" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Say a little more");
    fireEvent.change(words, { target: { value: "  A homework   club " } });
    fireEvent.change(people, { target: { value: "0" } });
    expect(screen.getByRole("alert")).toHaveTextContent("How many people:");
    expect(submitIdea).not.toHaveBeenCalled();
    fireEvent.change(people, { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Suggest it" }));
    expect(submitIdea).toHaveBeenCalledTimes(1);
    expect(submitIdea.mock.calls[0][0]).toMatchObject({
      title: "A homework club",
      description: "A homework club",
      voteThreshold: 20,
    });
    React.act(() => submitIdea.mock.calls[0][1](true));
    expect(screen.queryByRole("dialog")).toBeNull();
    await screen.findByText("in Pretoria");
  });

  it("makes an event of any kind and finds help with it", async () => {
    feed([]);
    app();
    show();
    fireEvent.click(screen.getByRole("button", { name: /Post your own event/ }));
    expect(openCreate).not.toHaveBeenCalled(); // it explains itself first
    fireEvent.click(screen.getByRole("button", { name: "Make the event" }));
    expect(openCreate).toHaveBeenCalledWith("event");
    fireEvent.click(screen.getByRole("button", { name: /Gather helping hands/ }));
    fireEvent.click(screen.getByRole("button", { name: "Find help" }));
    expect(screen.getByRole("dialog", { name: "Finder" })).toBeTruthy();
    await screen.findByText("in Pretoria");
  });

  it("explains each thing there is to do in a block that opens, one at a time, with a way in", async () => {
    feed([]);
    app();
    show();
    const top = (name: RegExp) => screen.getByRole("button", { name });
    expect(top(/^Let\u2019sSmall/)).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(top(/^Let\u2019sSmall/));
    expect(top(/^Let\u2019sSmall/)).toHaveAttribute("aria-expanded", "true");
    expect(document.querySelectorAll("[data-block='lets'] ol li")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "See what\u2019s on" }));
    expect(go).toHaveBeenLastCalledWith("lets");
    fireEvent.click(top(/^Kingdom Projects/));
    expect(top(/^Let\u2019sSmall/)).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByRole("button", { name: "See the projects" }));
    expect(go).toHaveBeenLastCalledWith("community");
    fireEvent.click(screen.getByRole("button", { name: "Say what\u2019s needed" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("What is needed?");
    await screen.findByText("in Pretoria");
  });

  it("is wired into the nav, the shell and the build, and events still carry Report", () => {
    const html = read("src/frontend/index.html");
    const build = read("scripts/build-frontend.js");
    const shell = read("src/frontend/app/shell.tsx");
    expect(html.indexOf('src="app/lets-lib.tsx')).toBeGreaterThan(html.indexOf('src="app/data.tsx'));
    expect(html.indexOf('src="app/lets-lib.tsx')).toBeLessThan(html.indexOf('src="app/store.tsx'));
    expect(html.indexOf('src="app/lets.tsx')).toBeLessThan(html.indexOf('src="app/shell.tsx'));
    expect(build.indexOf("'lets-lib.tsx'")).toBeGreaterThan(build.indexOf("'data.tsx'"));
    expect(build.indexOf("'lets.tsx'")).toBeLessThan(build.indexOf("'shell.tsx'"));
    // Let's… and Kingdom Projects are one place, Do: a page of the nav, not a menu (founder's drawing, 2026-12-26)
    expect(shell).toContain("DO_PAGES = ['do', 'lets', 'community']");
    expect(shell).not.toContain("role: 'menu'");
    expect(shell).toContain("case 'do'");
    expect(shell).toContain("case 'lets'");
    for (const list of [html.replace(/src="app\//g, "'"), build]) {
      const at = ["pages.tsx", "do-kit.tsx", "do.tsx", "lets.tsx", "projects.tsx", "shell.tsx"].map((f) => list.indexOf("'" + f));
      expect(at).toEqual([...at].sort((a, b) => a - b));
      expect(at[0]).toBeGreaterThan(-1);
    }
    expect(shell).toContain("case 'community'");
    const profiles = read("src/frontend/app/listing-pages.tsx");
    expect(profiles).toContain("targetType: type, targetId: item.id");
    expect(profiles).not.toContain("letsStarter");
  });
});

describe("the Let\u2019s page", () => {
  const show = () => render(React.createElement((window as unknown as { LetsPage: React.ComponentType }).LetsPage));
  const feed = (data: unknown[]) => vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data }) }));
  const days = (n: number) => new Date(Date.now() + n * 86400000).toISOString();
  const row = (n: number, extra: Record<string, unknown> = {}) => ({
    id: `${n}${n}${n}${n}${n}${n}${n}${n}-1111-4111-8111-111111111111`,
    title: `Gathering ${n}`,
    lets_starter: "pray",
    category: "worship-prayer",
    date: days(n),
    location: "Church Square, Pretoria",
    ...extra,
  });
  const weekly = {
    is_recurring: true,
    recurring_pattern: { series: "s1", frequency: "weekly", count: 2 },
  };

  it("lists a weekly one once at its next date, apart from the ones that happen once, with who made it and who is going", async () => {
    const [a, b, c] = [row(1, { ...weekly, contributor_id: "c1" }), row(8, weekly), row(3, { community_contributor: true })];
    going[a.id] = [
      { id: "p1", name: "Grace", photo: "" },
      { id: "p2", name: "Thabo", photo: "" },
      { id: "p3", name: "Lindi", photo: "" },
    ];
    feed([a, b, c]);
    app({
      contributors: [{ id: "c1", name: "A church" }],
      connected: new Set([c.id]),
      realUser: { id: "me" },
    });
    show();
    const every = await screen.findByRole("region", { name: "Every week" });
    expect(every.querySelectorAll("[data-gathering]")).toHaveLength(1);
    expect(every).toHaveTextContent("Gathering 1");
    expect(every).toHaveTextContent("By A church");
    await vi.waitFor(() => expect(every).toHaveTextContent("Grace, Thabo and 1 more are going"));
    const once = screen.getByRole("region", { name: "Coming up" });
    expect(once).toHaveTextContent("Community-made");
    await vi.waitFor(() => expect(once).toHaveTextContent("You\u2019re going"));
    fireEvent.click(screen.getByRole("button", { name: "I\u2019m in" }));
    expect(toggleConnect).toHaveBeenCalledWith(a.id);
    expect(screen.queryByText("Nothing planned yet")).toBeNull();
  });

  it("has a tile and its own steps for every starter, and starts one with everything filled in", async () => {
    feed([]);
    app();
    show();
    expect(await screen.findByText("Nothing planned yet")).toBeTruthy();
    const words = (
      window as unknown as {
        MapV2Strings: { lets: { kinds: Record<string, { steps: string[] }> } };
      }
    ).MapV2Strings.lets.kinds;
    expect([...document.querySelectorAll("[data-kind]")].map((e) => e.getAttribute("data-kind")).sort()).toEqual(Object.keys(words).sort());
    expect(Object.keys(words).sort()).toEqual(L.STARTERS.map((s) => s.id).sort());
    fireEvent.click(document.querySelector("[data-kind='coffee']")!);
    expect(screen.getByRole("dialog")).toHaveTextContent(words.coffee.steps[0]);
    await vi.waitFor(() => {
      if (!screen.queryByRole("dialog")) fireEvent.click(document.querySelector("[data-kind='coffee']")!);
      openCreate.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Make it weekly" }));
      expect(openCreate).toHaveBeenCalledWith(
        "event",
        null,
        expect.objectContaining({
          letsStarter: "coffee",
          title: "Let\u2019s have coffee in Pretoria",
          every: "week",
        }),
      );
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says the number a personal account can start, from the rule itself", async () => {
    feed([]);
    app();
    show();
    expect(screen.getByText(`A personal account can start ${L.LETS_CAP} in 30 days.`)).toBeTruthy();
    await screen.findByText("Nothing planned yet");
  });
});

function loadFrontendData(): { EVENT_CATEGORIES: { id: string }[] } {
  return (window as unknown as { DATA: { EVENT_CATEGORIES: { id: string }[] } }).DATA;
}

describe("styles use tokens", () => {
  it("keeps the sentence's gold and its dark words the same in both looks, from the accent tokens", () => {
    const css = read("src/frontend/assets/connect-shell.css");
    const block = css.slice(css.indexOf("/* ── Do (app/do.tsx"), css.indexOf("/* ── end of Do ── */"));
    const say = block.slice(block.indexOf("[data-mv2='do-say'] {"), block.indexOf("[data-mv2='do-words'] {"));
    expect(say).toContain("linear-gradient(var(--accent) calc(100% - 110px), transparent)");
    expect(say).toContain("color: var(--accent-contrast);");
    expect(block).not.toContain("[data-theme=");
  });
});
