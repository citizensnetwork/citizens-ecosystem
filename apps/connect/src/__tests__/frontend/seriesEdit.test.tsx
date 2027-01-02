/**
 * Adding a course, a playlist or a recording from the portal (series-edit.tsx; founder, 2027-01-01; migration 240).
 *
 * What this pins down: a pasted link is enough to begin; what is missing is named, and only what is really missing stops it; a part that is
 * already saved keeps its id (so people keep their place); and a file nothing holds any more leaves the store.
 */
import React from "react";
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { appStub, setApp, w, type Any } from "./support/exploreScreens";
import { KINDS, ORG, SOURCES, card, db, id, loadSeries, part, removed, reset, sound, uploaded, whole } from "./support/seriesWorld";

type Api = { List: React.ComponentType<{ ctx: Any }>; gapOf: (d: Any, k: unknown, s: unknown, live: boolean) => string; asSent: (d: Any, live: boolean) => { series: Any; items: Any[] }; refsIn: (t: string) => string[]; empty: (k: string) => Any; piece: (k: string, over: Any) => Any };
let E: Api;
const [, COURSE, AUDIO] = KINDS;
const toast = vi.fn();
const go = vi.fn();
let lookedUp: unknown[] = [];
let answer: Any = {};
const soon = new Date(Date.now() + 5 * 86400000).toISOString();
const ctx = (over: Any = {}): Any => ({ app: { toast, go }, slug: "hillside", contributorId: ORG, contributor: { name: "Hillside Church", category: "churches-ministries" }, canEdit: true, events: [{ id: id(50), title: "The long table", startsAt: soon, status: "published" }, { id: id(51), title: "Long ago", startsAt: "2020-01-01T00:00:00Z" }], ...over });
const list = async (over: Any = {}) => { setApp(appStub({})); await act(async () => { render(React.createElement(E.List, { ctx: ctx(over) })); }); };
const openNew = async () => { await list(); fireEvent.click(await screen.findByRole("button", { name: "Add one" })); await screen.findByLabelText("Paste a YouTube link"); };
const paste = async (text: string) => { const box = screen.getByLabelText("Paste a YouTube link"); await act(async () => { fireEvent.change(box, { target: { value: text } }); }); await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Look it up" })); }); };
const saved = () => db.writes.filter((x) => x[0] === "save_series").map((x) => x[1] as Any);

beforeAll(() => {
  loadSeries(["map-v2-strings-later.tsx", "kept-lib.tsx", "photo-lib.tsx", "portal-lib.tsx", "portal-kit.tsx", "tool-frame.tsx", "arrange.tsx", "series-edit.tsx"]);
  E = w.SeriesEdit as unknown as Api;
});
beforeEach(() => {
  reset(); toast.mockReset(); go.mockReset(); lookedUp = [];
  (w.useKept as unknown as { clear: () => void }).clear();
  answer = { title: "Real talk", videos: [{ id: "aaaaaaaaaaa", title: "One", channel: "Hillside", seconds: 720 }, { id: "bbbbbbbbbbb", title: "Two", channel: "Hillside", seconds: null }], left_out: 1, more: false };
  w.authedFetch = vi.fn(async (_url: string, init: { body: string }) => { lookedUp.push(JSON.parse(init.body)); return { ok: true, json: async () => answer }; });
  db.calls.save_series = "real-talk-0001";
  URL.createObjectURL = () => "blob:x"; URL.revokeObjectURL = () => {};
});
afterEach(() => { cleanup(); document.body.innerHTML = ""; });

describe("what is missing", () => {
  const d = (kind: string, over: Any = {}) => ({ ...E.empty(kind), title: "John", ...over });
  const chapter = () => E.piece("audio", { title: "Chapter 1", file_path: ORG + "/a.mp3" });
  it("a draft needs only a name; on the page it needs something in it", () => {
    expect(E.gapOf(d("course"), COURSE, undefined, false)).toBe("");
    expect(E.gapOf(d("course", { title: " " }), COURSE, undefined, false)).toBe("name");
    expect(E.gapOf(d("course"), COURSE, undefined, true)).toBe("parts");
  });
  it("a file or a page of words has a name, and a page of words has words", () => {
    expect(E.gapOf(d("course", { items: [E.piece("text", {})] }), COURSE, undefined, false)).toBe("names");
    expect(E.gapOf(d("course", { items: [E.piece("text", { title: "Read" })] }), COURSE, undefined, false)).toBe("words");
    expect(E.gapOf(d("course", { items: [E.piece("video", { youtube_id: "aaaaaaaaaaa" })] }), COURSE, undefined, true)).toBe("");
  });
  it("a recording says whose words it holds before it goes on the page, and who said yes where that is asked", () => {
    expect(E.gapOf(d("audio", { items: [chapter()] }), AUDIO, undefined, true)).toBe("source");
    expect(E.gapOf(d("audio", { items: [chapter()] }), AUDIO, undefined, false)).toBe("");
    expect(E.gapOf(d("audio", { items: [chapter()] }), AUDIO, SOURCES[0], true)).toBe("");
    expect(E.gapOf(d("audio", { items: [chapter()] }), AUDIO, SOURCES[1], true)).toBe("source");
    expect(E.gapOf(d("audio", { items: [chapter()], source_who: "A publisher" }), AUDIO, SOURCES[1], true)).toBe("");
  });
});

describe("what is sent", () => {
  it("a part it knows keeps its id and says only what may change; a new one says what it is", () => {
    const d = { ...E.empty("course"), id: id(900), title: "  Open   your table ", learn: ["Host well", " "], items: [{ ...E.piece("video", { youtube_id: "aaaaaaaaaaa", title: "One" }), key: id(1), fresh: false }, E.piece("file", { title: "Notes", file_path: ORG + "/a.pdf" })] };
    const sent = E.asSent(d, true);
    expect(sent.series).toMatchObject({ id: id(900), title: "Open your table", learn: ["Host well"], live: true });
    expect(sent.series).not.toHaveProperty("kind");
    expect(sent.items[0]).toEqual({ id: id(1), section: "", title: "One", body: "", transcript: "", refs: [] });
    expect(sent.items[1]).toMatchObject({ kind: "file", file_path: ORG + "/a.pdf" });
    expect(sent.items[1]).not.toHaveProperty("id");
  });
  it("reads Bible references as people write them", () => {
    expect(E.refsIn("Luke 14:12-14, Romans 12:13")).toEqual(["Luke 14:12-14", "Romans 12:13"]);
    expect(E.refsIn("Luke 14:12,13; 1 John 4:7\nLuke 14:12,13")).toEqual(["Luke 14:12,13", "1 John 4:7"]);
    expect(E.refsIn("Luke 14:12, 1 John 4:7")).toEqual(["Luke 14:12", "1 John 4:7"]);
    expect(E.refsIn("")).toEqual([]);
  });
});

describe("in the portal", () => {
  it("is not there when its lists can't be read, nor for somebody who can't add while there is nothing", async () => {
    db.fail.add("series_kinds");
    await list();
    expect(document.body.textContent).toBe("");
    cleanup(); reset();
    await list({ canEdit: false });
    expect(document.body.textContent).toBe("");
  });
  it("counts who began and who finished, and nobody finishes a playlist", async () => {
    db.calls.series_cards = [card(), card({ id: id(2), slug: "talk", title: "Real talk", kind: "playlist", live: false })];
    db.calls.series_numbers = [{ series_id: id(900), started: 12, finished: 4 }, { series_id: id(2), started: 30, finished: 0 }];
    await list();
    expect(await screen.findByText("3 lessons, 12 started, 4 finished")).toBeTruthy();
    expect(screen.getByText("3 videos, 30 started")).toBeTruthy();
    expect(screen.getByText("Draft")).toBeTruthy();
  });

  it("a pasted playlist is enough: looked up, in order, named, and put on the page", async () => {
    await openNew();
    await paste("https://www.youtube.com/playlist?list=PLabcdefghijkl");
    expect(lookedUp).toEqual([{ input: "https://www.youtube.com/playlist?list=PLabcdefghijkl" }]);
    expect(screen.getByText(/2 videos found/).textContent).toContain("1 can’t play outside YouTube");
    expect(screen.getAllByRole("button", { name: /^Change (One|Two)$/ })).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: /Make it look great/ }).at(-1)!);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Put it on your page" })); });
    await waitFor(() => expect(saved()).toHaveLength(1));
    const sent = JSON.parse(JSON.stringify(saved()[0])) as Any;
    expect(JSON.stringify(sent)).toContain('"title":"Real talk"');
    expect(JSON.stringify(sent)).toContain('"youtube_id":"bbbbbbbbbbb"');
    expect(toast).toHaveBeenCalledWith("It’s on your page", "gold");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("says what was wrong with a link, in words of its own", async () => {
    await openNew();
    answer = { error: "not_found" };
    await paste("https://youtu.be/aaaaaaaaaaa");
    expect(screen.getByText("YouTube has nothing at that link. Is it private?")).toBeTruthy();
    answer = { error: "something new" };
    await paste("https://youtu.be/aaaaaaaaaaa");
    expect(screen.getByText("YouTube can’t be reached just now.")).toBeTruthy();
  });
  it("a recording is stopped at whose words it holds, and that line opens", async () => {
    await openNew();
    fireEvent.click(screen.getByRole("button", { name: "Audio" }));
    const mp3 = new File(["x"], "John_02.mp3", { type: "audio/mpeg" });
    await act(async () => { fireEvent.change(screen.getByLabelText("Sound file"), { target: { files: [mp3, new File(["x"], "clip.wav")] } }); });
    await screen.findByRole("button", { name: "Change John 02" });
    expect(uploaded).toEqual([expect.stringMatching(new RegExp(`^${ORG}/[0-9a-f-]{36}\\.mp3$`))]);
    expect(screen.getByRole("alert").textContent).toContain("doesn’t work here");
    fireEvent.click(screen.getAllByRole("button", { name: /Make it look great/ }).at(-1)!);
    fireEvent.click(screen.getByRole("button", { name: /A name and a picture/ }));
    fireEvent.change(screen.getByLabelText("What is it called?"), { target: { value: "John" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Put it on your page" })); });
    expect(saved()).toHaveLength(0);
    fireEvent.click(await screen.findByRole("button", { name: /King James Version/ }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Put it on your page" })); });
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(removed).toEqual([]);
  });
  it("a file that was sent and taken out again leaves the store", async () => {
    await openNew();
    fireEvent.click(screen.getByRole("button", { name: "Audio" }));
    for (const n of ["One", "Two"]) await act(async () => { fireEvent.change(screen.getByLabelText("Sound file"), { target: { files: [new File(["x"], n + ".mp3")] } }); });
    fireEvent.click(await screen.findByRole("button", { name: "Change One" }));
    fireEvent.change(within(screen.getByRole("dialog", { name: "One" })).getByLabelText("Name"), { target: { value: "First" } });
    fireEvent.click(screen.getByRole("button", { name: "Take it out" }));
    fireEvent.click(screen.getAllByRole("button", { name: /Make it look great/ }).at(-1)!);
    fireEvent.click(screen.getByRole("button", { name: /A name and a picture/ }));
    fireEvent.change(screen.getByLabelText("What is it called?"), { target: { value: "John" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save it" })); });
    await waitFor(() => expect(removed).toEqual([uploaded[0]]));
  });
  it("only events still to come can be a part of a course", async () => {
    await openNew();
    fireEvent.click(screen.getByRole("button", { name: "Course" }));
    fireEvent.click(screen.getByRole("button", { name: "Meet up" }));
    expect(screen.queryByText("Long ago")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /The long table/ }));
    expect(screen.getByRole("button", { name: "Change The long table" })).toBeTruthy();
  });
  it("opens one that is there as it stands, and takes it away with its files after asking", async () => {
    const words = (w.MapV2Strings as { seriesEdit: { remove: string; removeYes: string } }).seriesEdit;
    db.calls.series_cards = [card({ kind: "audio", title: "John", parts: 2, cover: ORG + "/c.jpg" })];
    db.tables.series = whole([sound(1), sound(2)], { kind: "audio", title: "John", source: "kjv" });
    db.tables.series_items = [{ id: id(1), transcript: "In the beginning" }];
    await list();
    fireEvent.click(await screen.findByRole("button", { name: /John/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Change Chapter 1" }));
    expect((screen.getByLabelText(/Every word of it/) as HTMLTextAreaElement).value).toBe("In the beginning");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getAllByRole("button", { name: /Make it look great/ }).at(-1)!);
    fireEvent.click(screen.getByRole("button", { name: words.remove }));
    expect(removed).toEqual([]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: words.removeYes })); });
    await waitFor(() => expect(removed).toHaveLength(3));
    expect(part(1).kind).toBe("video");
  });
});
