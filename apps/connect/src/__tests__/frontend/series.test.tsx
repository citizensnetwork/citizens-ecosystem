/**
 * Courses, playlists and recordings as people meet them (series-lib, -cards, -sound and -pages.tsx; founder, 2027-01-01; migration 240).
 *
 * What this pins down: nothing is there where there is nothing; a YouTube player exists only after a press, alone, and no lesson is locked
 * behind another; where somebody is, is kept only for whoever is signed in; and a recording goes on while they look at something else.
 */
import React from "react";
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { appStub, setApp, w, type Any } from "./support/exploreScreens";
import { KINDS, ORG, Tape, card, db, id, loadSeries, part, reset, sound, whole } from "./support/seriesWorld";

const C = (name: string) => w[name] as React.ComponentType<Record<string, unknown>>;
type Lib = { span: (n?: number | null) => string; clock: (n: number) => string; standing: (p: { id: string }[], m: Record<string, { done: boolean; at: number; when: string }>) => Record<string, unknown>; mark: (me: string, item: string, at: number, done?: boolean) => Promise<boolean>; useShelf: (of: string | null) => { cards: Any[]; ready: boolean } };
let S: Lib;
type Sound = { play: (a: unknown, i: number, at?: number) => void; stop: () => void; sleepy: () => void; use: () => { on: boolean; i: number; at: number; album: unknown } };
const go = vi.fn();
const app = (params: Any, over: Any = {}) => { const a = appStub({ nav: { page: "series", params: { slug: "open-your-table-0000", ...params } }, go, goBack: vi.fn(), ...over }); setApp(a); return a; };
const show = () => render(React.createElement(C("SeriesPage")));
const open = async (items: Any[], over: Any = {}, params: Any = {}, appOver: Any = {}) => {
  db.tables.series = whole(items, over);
  db.calls.series_cards = [card({ kind: over.kind || "course", title: over.title || "Open your table", parts: items.length })];
  app(params, appOver);
  show();
  await screen.findByRole("heading", { level: 1 });
};
const marks = () => db.writes.filter((x) => x[0] === "series_progress").map((x) => x[2] as Any);

beforeAll(() => { loadSeries(); S = w.CCSeries as Lib; });
beforeEach(() => { reset(); go.mockReset(); });
afterEach(() => { act(() => (w.SeriesSound as Sound).stop()); cleanup(); });

describe("the sums", () => {
  it("how long something is", () => {
    expect([0, null, 20, 720, 3600, 4200, 7500].map((n) => S.span(n))).toEqual(["", "", "Under a minute", "12 min", "1 h", "1 h 10", "2 h 05"]);
    expect([0, 65, 3729].map(S.clock)).toEqual(["0:00", "1:05", "1:02:09"]);
  });
  it("how far somebody is: the first part that isn't done comes next, whatever they skipped", () => {
    const parts = [1, 2, 3].map((n) => ({ id: id(n) }));
    const m = (done: boolean) => ({ done, at: 0, when: "" });
    expect(S.standing(parts, {})).toMatchObject({ done: 0, begun: false, next: 0, all: false });
    expect(S.standing(parts, { [id(1)]: m(true), [id(3)]: m(true) })).toMatchObject({ done: 2, pct: 67, next: 1, begun: true });
    expect(S.standing(parts, Object.fromEntries(parts.map((p) => [p.id, m(true)])))).toMatchObject({ all: true, next: -1, pct: 100 });
  });
  it("keeps nothing for a guest, and a place alone never undoes a finished part", async () => {
    expect(await S.mark("", id(1), 5, true)).toBe(false);
    expect(db.writes).toEqual([]);
    await S.mark("me", id(1), 5.7);
    await S.mark("me", id(1), 0, true);
    expect(marks()[0]).toEqual({ user_id: "me", item_id: id(1), at_seconds: 5, updated_at: expect.any(String) });
    expect(marks()[1]).toMatchObject({ done_at: expect.any(String) });
  });
});

describe("where people come across them", () => {
  it("a list that can't be read is simply not there", async () => {
    db.fail.add("series_cards");
    let seen: { cards: Any[]; ready: boolean } | null = null;
    const Probe = () => { seen = S.useShelf(ORG); return null; };
    render(React.createElement(Probe));
    await waitFor(() => expect(seen).toMatchObject({ cards: [], ready: true }));
  });
  it("an organisation's row says what each is and how much is in it, and See all is there from two", async () => {
    app({});
    const { rerender } = render(React.createElement(C("SeriesShelf"), { name: "Hillside", cards: [card()], kinds: KINDS }));
    expect(screen.queryByRole("button", { name: "See all" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Open your table/ }));
    expect(go).toHaveBeenCalledWith("series", { slug: "open-your-table-0000" });
    rerender(React.createElement(C("SeriesShelf"), { name: "Hillside", cards: [card(), card({ id: id(2), slug: "real-talk-1", title: "Real talk", kind: "playlist", live: false })], kinds: KINDS }));
    expect(screen.getByRole("button", { name: /Real talk/ }).textContent).toContain("Draft");
    fireEvent.click(screen.getByRole("button", { name: "See all" }));
    const sheet = screen.getByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: "Playlists" }));
    expect(within(sheet).queryByRole("button", { name: /Open your table/ })).toBeNull();
  });
  it("in Explore, the ones with a date to come say so", () => {
    app({});
    render(React.createElement(C("SeriesLearn"), { cards: [card({ next: "2027-01-23T08:00:00Z" }), card({ id: id(2), slug: "b", title: "Real talk", kind: "playlist" })], kinds: KINDS }));
    expect(screen.getByRole("heading", { name: /Meets in person/ })).toBeTruthy();
    expect(screen.getByText(/Next on Sat 23 Jan/)).toBeTruthy();
  });
  it("Me goes on where they stopped, and says it is theirs alone", () => {
    w.MeIdentity = { Part: ({ title, children }: { title: string; children: React.ReactNode }) => React.createElement("section", { "aria-label": title }, children) };
    app({});
    const going = [
      { card: card(), parts: [part(1), part(2)], marks: { [id(1)]: { done: true, at: 0, when: "b" } }, events: {}, last: id(1) },
      { card: card({ id: id(7), slug: "john", title: "John", kind: "audio" }), parts: [sound(3), sound(4)], marks: { [id(3)]: { done: false, at: 60, when: "a" } }, events: {}, last: id(3) },
      { card: card({ id: id(8), slug: "talk", title: "Real talk", kind: "playlist" }), parts: [part(5), part(6)], marks: { [id(5)]: { done: false, at: 0, when: "a" } }, events: {}, last: id(5) },
    ];
    render(React.createElement(C("SeriesGoing"), { going, kept: [card({ id: id(9), slug: "kept", title: "Later on" })], kinds: KINDS }));
    expect(screen.getByText("Next: Part 2")).toBeTruthy();
    expect(screen.getByText("Chapter 3, 4:00 left")).toBeTruthy();
    expect(screen.getByText("Last: Part 5")).toBeTruthy();
    expect(screen.getAllByRole("progressbar")).toHaveLength(2);      // YouTube doesn't say how far a playlist is, so it has no bar
    expect(screen.getByText("Only you see this")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /John/ }));
    expect(go).toHaveBeenCalledWith("series", { slug: "john", item: id(3) });
    expect(within(screen.getByRole("region", { name: "Kept for later" })).getByText("Later on")).toBeTruthy();
  });
});

describe("a course", () => {
  const LESSONS = [part(1, { section: "Start here", title: "Why we eat" }), part(2, { kind: "text", youtube_id: null, yt_title: "", body: "Bring bread.", title: "Who is missing?", refs: ["Luke 14:12-14"] }), part(3, { title: "Listening well" })];
  it("shows its lessons in their sections, and starts at the first", async () => {
    await open(LESSONS, { learn: ["Host without the stress"] });
    expect(screen.getByRole("heading", { name: "Start here" })).toBeTruthy();
    expect(screen.getByText("Host without the stress")).toBeTruthy();
    expect(screen.getByText("3 lessons")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(go).toHaveBeenCalledWith("series", { slug: "open-your-table-0000", item: id(1) }, expect.anything());
  });
  it("carries on at the first lesson that isn't done, and every lesson still opens", async () => {
    db.tables.series_progress = [{ item_id: id(1), at_seconds: 0, done_at: "2027-01-01T00:00:00Z", updated_at: "2027-01-01T00:00:00Z" }];
    await open(LESSONS);
    expect(await screen.findByRole("button", { name: "Carry on, lesson 2" })).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("33");
    expect(screen.getByRole("button", { name: "Why we eat, done" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Listening well/ }));
    expect(go).toHaveBeenLastCalledWith("series", { slug: "open-your-table-0000", item: id(3) }, expect.anything());
  });
  it("a video is a picture until it is pressed, then YouTube's own player with nothing over it", async () => {
    await open(LESSONS, {}, { item: id(1) });
    expect(document.querySelector("iframe")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Play Why we eat" }));
    const frame = document.querySelector("iframe")!;
    expect(frame.src).toBe("https://www.youtube-nocookie.com/embed/v0000000001?autoplay=1&playsinline=1&rel=0");
    expect(frame.parentElement!.children).toHaveLength(1);
  });
  it("one that YouTube took away says so", async () => {
    await open([part(1, { yt_gone: true })], {}, { item: id(1) });
    expect(screen.getByText(/isn’t on YouTube any more/)).toBeTruthy();
    expect(document.querySelector("iframe")).toBeNull();
  });
  it("Mark as done is kept for them, and can be taken back; a guest is asked to sign in", async () => {
    await open(LESSONS, {}, { item: id(2) });
    expect(screen.getByText("Bring bread.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Luke 14:12-14" }).getAttribute("href")).toContain("Luke%2014%3A12-14");
    fireEvent.click(screen.getByRole("button", { name: "Mark as done" }));
    fireEvent.click(await screen.findByRole("button", { name: "Done", pressed: true }));
    await screen.findByRole("button", { name: "Mark as done" });
    expect(marks().map((m) => !!m.done_at)).toEqual([true, false]);
    cleanup();
    db.writes = [];
    const showSignIn = vi.fn();
    await open(LESSONS, {}, { item: id(2) }, { realUser: null, showSignIn });
    fireEvent.click(screen.getByRole("button", { name: "Mark as done" }));
    expect(showSignIn).toHaveBeenCalled();
    expect(db.writes).toEqual([]);
  });
  it("only its team sees a draft, and it says so; one that is gone says so too", async () => {
    await open(LESSONS, { live: false });
    expect(screen.getByText(/Only your team sees this/)).toBeTruthy();
    cleanup();
    db.tables.series = null;
    app({});
    show();
    expect(await screen.findByText("This isn’t here any more.")).toBeTruthy();
  });
});

describe("a playlist", () => {
  it("opens at the one they pressed last, and the next one plays at once in the same single player", async () => {
    db.tables.series_progress = [{ item_id: id(2), at_seconds: 0, done_at: null, updated_at: "2027-01-01T00:00:00Z" }];
    await open([part(1), part(2), part(3)], { kind: "playlist" });
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Part 2"));
    expect(document.querySelectorAll("iframe")).toHaveLength(0);
    expect(screen.queryByText("Playing now")).toBeNull();      // nothing plays until it is pressed
    fireEvent.click(screen.getByRole("button", { name: "Play Part 2" }));
    expect(screen.getByText("Playing now")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Part 3/ }));
    expect(go).toHaveBeenLastCalledWith("series", { slug: "open-your-table-0000", item: id(3) }, expect.objectContaining({ replace: true }));
    await waitFor(() => expect(marks().map((m) => m.item_id)).toEqual([id(2), id(3)]));
  });
});

describe("a recording", () => {
  const CHAPTERS = [sound(1), sound(2)];
  const tape = () => Tape.all[Tape.all.length - 1];
  const openIt = (over: Any = {}) => open(CHAPTERS, { kind: "audio", title: "John", source: "kjv", who: "Stephen", ...over });
  it("says whose words it holds and who reads, and plays nothing by itself", async () => {
    await openIt();
    expect(screen.getByText("King James Version")).toBeTruthy();
    expect(screen.getByText("Read by Stephen")).toBeTruthy();
    expect(Tape.all.every((t) => t.paused)).toBe(true);
    cleanup();
    await openIt({ source: "permission", source_who: "A publisher" });
    expect(screen.getByText("With permission from A publisher")).toBeTruthy();
  });
  it("starts where they stopped, and keeps their place on a pause", async () => {
    db.tables.series_progress = [{ item_id: id(1), at_seconds: 96, done_at: null, updated_at: "2027-01-01T00:00:00Z" }];
    await openIt();
    await screen.findByText("1:36");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Play Chapter 1" })); });
    const t = tape();
    expect(t.src).toContain(`/series-media/${ORG}/${id(1)}.mp3`);
    expect(t.currentTime).toBe(96);
    await act(async () => { t.at(120); fireEvent.click(screen.getByRole("button", { name: "On 30 seconds" })); });
    expect(t.currentTime).toBe(150);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Pause" })); });
    expect(marks().at(-1)).toMatchObject({ item_id: id(1), at_seconds: 150 });
    expect(marks().at(-1)).not.toHaveProperty("done_at");
  });
  it("finishes a chapter and goes on with the next, unless the sleep timer says to stop there", async () => {
    await openIt();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Play Chapter 1" })); });
    const t = tape();
    await act(async () => { t.at(299); t.over(); });
    expect(marks().at(-1)).toMatchObject({ item_id: id(1), done_at: expect.any(String), at_seconds: 0 });
    expect(t.src).toContain(id(2));
    expect(t.paused).toBe(false);
    act(() => { for (let i = 0; i < 3; i++) (w.SeriesSound as Sound).sleepy(); });
    expect(screen.getByRole("button", { name: "Sleep timer, At the end" })).toBeTruthy();
    await act(async () => { t.over(); });
    expect(t.paused).toBe(true);
  });
  it("goes on over another screen in a small bar, which leads back and can be closed", async () => {
    await openIt();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Play Chapter 1" })); });
    cleanup();
    setApp(appStub({ nav: { page: "explore", params: {} }, go }));
    render(React.createElement(C("SeriesBar")));
    const bar = screen.getByRole("region", { name: "Playing" });
    expect(tape().paused).toBe(false);
    fireEvent.click(within(bar).getByRole("button", { name: "Open John" }));
    expect(go).toHaveBeenLastCalledWith("series", { slug: "open-your-table-0000", item: id(1) });
    await act(async () => { fireEvent.click(within(bar).getByRole("button", { name: "Stop and close" })); });
    expect(tape().paused).toBe(true);
    expect(screen.queryByRole("region", { name: "Playing" })).toBeNull();
  });
  it("says so when a file doesn't play", async () => {
    await openIt();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Play Chapter 1" })); tape().dispatchEvent(new Event("error")); });
    expect(screen.getByRole("status").textContent).toContain("didn’t play");
  });
});
