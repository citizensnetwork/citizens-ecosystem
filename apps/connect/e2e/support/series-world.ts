import type { Page, Route } from "@playwright/test";
import { FAKE_PROJECT, FAKE_PROJECT_CORS } from "./fake-project";
import { OWNER, SLUG } from "./portal-world";

// ════════════════════════════════════════════════════════════════════
//  Courses, playlists and recordings (migration 240) in the fake project, on top of openPortalWorld: the lists, three series that are
//  there from the start, and what is written. Invented names only.
// ════════════════════════════════════════════════════════════════════

type Row = Record<string, unknown>;
export const uuid = (n: number) => `d0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const KINDS = [
  { key: "playlist", label: "Playlist", plural: "Playlists", part: "video", parts: "videos", icon: "ListVideo", item_kinds: ["video"], needs_source: false },
  { key: "course", label: "Course", plural: "Courses", part: "lesson", parts: "lessons", icon: "GraduationCap", item_kinds: ["video", "text", "audio", "file", "event"], needs_source: false },
  { key: "audio", label: "Audio", plural: "Audio", part: "chapter", parts: "chapters", icon: "Headphones", item_kinds: ["audio"], needs_source: true },
];
const SOURCES = [
  { key: "web", label: "World English Bible", hint: "Free to record", credit: "World English Bible", asks_who: false },
  { key: "permission", label: "Another Bible or book", hint: "You have permission", credit: "With permission from", asks_who: true },
];
const part = (n: number, over: Row): Row => ({ id: uuid(n), position: n, section: "", kind: "video", title: "", seconds: 760, youtube_id: null, yt_title: "", yt_channel: "", yt_gone: false, file_path: null, event_id: null, body: "", refs: [], transcript: "", ...over });
const series = (n: number, slug: string, kind: string, title: string, items: Row[], over: Row = {}): Row => ({ id: uuid(n), slug, kind, title, about: "", who: "", learn: [], source: null, source_who: "", talk: false, live: true, items, ...over });
const video = (n: number, title: string, over: Row = {}) => part(n, { title, youtube_id: "fixture" + String(n).padStart(4, "0"), yt_title: title, ...over });
const chapter = (n: number, title: string, words = "") => part(n, { kind: "audio", title, seconds: 2, file_path: `${OWNER.id}/${uuid(n)}.mp3`, transcript: words });

export const COURSE = "open-your-table-0001";
export const PLAYLIST = "real-talk-0002";
export const RECORDING = "john-0003";
const start = () => [
  series(900, COURSE, "course", "Open your table", [
    video(1, "Why we eat together", { section: "Start here", body: "Write down three names.", transcript: "Good evening. Put the kettle on." }),
    part(2, { kind: "text", title: "Who is missing?", body: "Look at your street before your contacts.", refs: ["Luke 14:12-14"], seconds: null }),
    video(3, "Listening well", { section: "At the table" }),
  ], { about: "Make a meal a place where neighbours meet.", who: "Naledi Example", learn: ["Host without the stress", "Ask questions people like answering"] }),
  series(901, PLAYLIST, "playlist", "Real talk", [video(11, "Rest is not a reward"), video(12, "Money without shame"), video(13, "Forgive, or pretend?")]),
  series(902, RECORDING, "audio", "John", [chapter(21, "Chapter 1", "1 In the beginning was the Word. 2 The same was in the beginning with God."), chapter(22, "Chapter 2")], { source: "web", who: "Ann Baker" }),
];

/** Two seconds of silence, as a sound file a browser can play. */
function silence(seconds: number) {
  const rate = 8000, size = rate * seconds, b = Buffer.alloc(44 + size, 128);
  b.write("RIFF", 0); b.writeUInt32LE(36 + size, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(size, 40);
  return b;
}

export type SeriesWorld = { series: Row[]; marks: Row[]; saved: Row[] };
export async function seriesWorld(page: Page, patch: Partial<SeriesWorld> = {}): Promise<SeriesWorld> {
  const world: SeriesWorld = { series: start(), marks: [], saved: [], ...patch };
  const card = (s: Row) => {
    const items = s.items as Row[];
    return {
      id: s.id, slug: s.slug, kind: s.kind, title: s.title, about: s.about, who: s.who, live: s.live, cover: null, video: items.find((i) => i.youtube_id)?.youtube_id ?? null, contributor: OWNER.id, by: OWNER.fullName,
      by_slug: SLUG, by_logo: null, by_category: "food-hospitality", parts: items.length, seconds: items.reduce((t, i) => t + Number(i.seconds ?? 0), 0), next: null, at: "2026-12-01T00:00:00Z",
    };
  };
  const on = (path: string, answer: (r: { url: URL; body: Row; one: boolean; method: string }) => unknown) => page.route(`${FAKE_PROJECT}/rest/v1/${path}`, (route: Route) => {
    const r = route.request();
    if (r.method() === "OPTIONS") return route.fallback();
    return route.fulfill({ headers: FAKE_PROJECT_CORS, json: answer({ url: new URL(r.url()), body: (r.postData() ? r.postDataJSON() : {}) as Row, one: (r.headers().accept ?? "").includes("vnd.pgrst.object"), method: r.method() }) ?? null });
  });
  const is = (url: URL, key: string) => url.searchParams.get(key)?.replace(/^eq\./, "");
  const all = () => world.series.flatMap((s) => (s.items as Row[]).map((i): Row => ({ ...i, series_id: s.id })));
  // maybeSingle() asks for a list and takes its one row
  await on("series?**", ({ url }) => world.series.filter((s) => s.slug === is(url, "slug")));
  await on("series_items**", ({ url }) => all().filter((i) => (is(url, "id") ? i.id === is(url, "id") : is(url, "series_id") ? i.series_id === is(url, "series_id") : true)));
  await on("series_kinds**", () => KINDS);
  await on("series_sources**", () => SOURCES);
  await on("series_keeps**", () => []);
  await on("series_progress**", ({ method, body }) => {
    if (method === "GET") return world.marks.map((m) => ({ at_seconds: 0, done_at: null, updated_at: "2027-01-01T00:00:00Z", ...m, item: { series_id: all().find((i) => i.id === m.item_id)?.series_id } }));
    world.marks = world.marks.filter((m) => m.item_id !== body.item_id).concat(body);
    return [];
  });
  await on("rpc/series_cards", ({ body }) => world.series.filter((s) => (body._ids ? (body._ids as string[]).includes(String(s.id)) : true)).map(card));
  await on("rpc/series_numbers", () => world.series.map((s) => ({ series_id: s.id, started: 12, finished: 4 })));
  await on("rpc/series_has_room", () => true);
  await on("rpc/save_series", ({ body }) => {
    world.saved.push(body);
    const said = body._series as Row;
    const made = series(950, "a-new-one-0950", String(said.kind), String(said.title), (body._items as Row[]).map((i, n) => part(50 + n, i)), { live: said.live });
    world.series.unshift(made);
    return made.slug;
  });
  await page.route(`${FAKE_PROJECT}/storage/v1/object/public/series-media/**`, (route: Route) => route.fulfill({ contentType: "audio/wav", body: silence(2), headers: { ...FAKE_PROJECT_CORS, "Accept-Ranges": "none" } }));
  await page.route("**/i.ytimg.com/**", (route: Route) => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#57708f"/><circle cx="240" cy="60" r="26" fill="#f3d9a4"/></svg>' }));
  await page.route("https://www.youtube-nocookie.com/embed/**", (route: Route) => route.fulfill({ contentType: "text/html", body: "<p>The player</p>" }));
  await page.route(/\/api\/contributor\/[^/]+\/series\/youtube$/, (route: Route) => route.fulfill({ json: { title: "Kitchen stories", left_out: 0, more: false, videos: [{ id: "pasted00001", title: "The first pot", channel: "Fixture TV", seconds: 300 }, { id: "pasted00002", title: "The second pot", channel: "Fixture TV", seconds: 420 }] } }));
  return world;
}
