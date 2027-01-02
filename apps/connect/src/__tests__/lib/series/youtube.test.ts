/** What a pasted link holds, for a playlist or a course, and the weekly look at the same videos (migration 240). */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MAX_LIST, YouTubeError, parseYouTubeList, readVideos, secondsOf, videosOf } from "@/lib/social/youtube";
import { GONE_TITLE, STALE_DAYS, refreshSeriesVideos } from "@/lib/series/refresh";

const KEY = "AIzaTEST_key_0000000000000000000000";
const LIST = "PLabcdefghijklmnop";
const vid = (n: number) => `v${String(n).padStart(10, "0")}`;
const video = (id: string, over: Record<string, unknown> = {}) => ({ id, snippet: { title: `Title ${id}`, channelTitle: "A channel" }, contentDetails: { duration: "PT4M5S" }, status: { embeddable: true, privacyStatus: "public" }, ...over });

/** YouTube with these videos in one list, 50 to a page. */
function youtube(ids: string[], answers: Record<string, unknown>[] = ids.map((id) => video(id))) {
  const calls: URL[] = [];
  const fetcher = async (input: string) => {
    const url = new URL(input);
    calls.push(url);
    const q = url.searchParams;
    if (url.pathname.endsWith("/playlists")) return Response.json({ items: q.get("id") === LIST ? [{ snippet: { title: "  Real\ntalk " } }] : [] });
    if (url.pathname.endsWith("/playlistItems")) {
      const at = Number(q.get("pageToken") || 0);
      return Response.json({ items: ids.slice(at, at + 50).map((videoId) => ({ contentDetails: { videoId } })), ...(at + 50 < ids.length ? { nextPageToken: String(at + 50) } : {}) });
    }
    const asked = (q.get("id") || "").split(",");
    return Response.json({ items: answers.filter((v) => asked.includes(String(v.id))) });
  };
  return { fetcher, calls };
}

describe("the link somebody pastes", () => {
  it.each([
    [`https://www.youtube.com/playlist?list=${LIST}`, { by: "playlist", value: LIST }],
    [`youtube.com/watch?v=${vid(1)}&list=${LIST}&index=3`, { by: "playlist", value: LIST }],
    [`https://youtu.be/${vid(1)}?list=${LIST}`, { by: "playlist", value: LIST }],
    [LIST, { by: "playlist", value: LIST }],
    [`https://www.youtube.com/watch?v=${vid(1)}&list=RD${vid(1)}`, { by: "video", value: vid(1) }],      // an endless mix: the video itself
    [`https://youtu.be/${vid(1)}`, { by: "video", value: vid(1) }],
    [`https://www.youtube.com/shorts/${vid(1)}`, { by: "video", value: vid(1) }],
  ])("%s", (input, ref) => expect(parseYouTubeList(input)).toEqual(ref));
  it.each(["", "  ", "@achannel", "https://www.youtube.com/@achannel", `https://elsewhere.example/playlist?list=${LIST}`, `https://youtube.com.elsewhere.example/?list=${LIST}`, "https://www.youtube.com/playlist?list=WL", 7, null])("is nothing we can read: %s", (input) => expect(parseYouTubeList(input)).toBeNull());
});

describe("how long it is", () => {
  it.each([["PT4M5S", 245], ["PT1H", 3600], ["PT59S", 59], ["P1DT1S", null], ["P0D", null], ["", null], [undefined, null], ["4:05", null]])("%s", (d, n) => expect(secondsOf(d)).toBe(n));
});

describe("the videos of a list", () => {
  it("come in the list's own order, over every page, each once", async () => {
    const ids = Array.from({ length: 70 }, (_, i) => vid(70 - i));
    const { fetcher, calls } = youtube([...ids, ids[0]]);
    const got = await videosOf({ by: "playlist", value: LIST }, KEY, fetcher);
    expect(got.title).toBe("Real talk");
    expect(got.videos.map((v) => v.id)).toEqual(ids);
    expect(got.videos[0]).toEqual({ id: ids[0], title: `Title ${ids[0]}`, channel: "A channel", seconds: 245, plays: true });
    expect(got.more).toBe(false);
    expect(calls).toHaveLength(5);      // the list, its two pages, its videos 50 at a time
    expect(calls.every((u) => u.origin === "https://www.googleapis.com")).toBe(true);
  });
  it("stop where a series stops, and say there is more", async () => {
    const got = await videosOf({ by: "playlist", value: LIST }, KEY, youtube(Array.from({ length: MAX_LIST + 20 }, (_, i) => vid(i))).fetcher);
    expect(got.videos).toHaveLength(MAX_LIST);
    expect(got.more).toBe(true);
  });
  it("leave out what YouTube says nothing about, and mark what it won't play here", async () => {
    const got = await videosOf({ by: "playlist", value: LIST }, KEY, youtube([vid(1), vid(2), vid(3)], [video(vid(1)), video(vid(3), { status: { embeddable: false } })]).fetcher);
    expect(got.videos.map((v) => [v.id, v.plays])).toEqual([[vid(1), true], [vid(3), false]]);
  });
  it("are not there when the list or the video isn't", async () => {
    await expect(videosOf({ by: "playlist", value: "PLanotherlistentirely" }, KEY, youtube([]).fetcher)).rejects.toMatchObject({ code: "not_found" });
    await expect(videosOf({ by: "video", value: vid(1) }, KEY, youtube([], []).fetcher)).rejects.toBeInstanceOf(YouTubeError);
  });
  it("are asked about only by ids that are ids", async () => {
    const { fetcher, calls } = youtube([]);
    expect((await readVideos(["nope", "x&key=1"], KEY, fetcher)).size).toBe(0);
    expect(calls).toHaveLength(0);
  });
});

describe("the weekly look", () => {
  const writes: [Record<string, unknown>, string][] = [];
  const asked: unknown[][] = [];
  let rows: { youtube_id: string }[] = [];
  const admin = { from: () => {
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "not", "lt", "order"]) chain[m] = (...a: unknown[]) => { asked.push([m, ...a]); return chain; };
    chain.limit = async () => ({ data: rows, error: null });
    chain.update = (row: Record<string, unknown>) => ({ eq: async (_: string, id: string) => { writes.push([row, id]); return { error: null }; } });
    return chain;
  } } as unknown as Parameters<typeof refreshSeriesVideos>[0];
  const NOW = Date.parse("2027-01-10T00:00:00Z");
  beforeEach(() => { writes.length = 0; asked.length = 0; });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("reads what wasn't looked at for a week, once for each video, and forgets YouTube's words about one that is gone", async () => {
    rows = [vid(1), vid(2), vid(1), vid(3)].map((youtube_id) => ({ youtube_id }));
    vi.stubGlobal("fetch", youtube([], [video(vid(1)), video(vid(3), { status: { embeddable: false } })]).fetcher);
    const tally = await refreshSeriesVideos(admin, KEY, Date.now() + 10_000, NOW);
    expect(tally).toEqual({ due: 3, refreshed: 1, gone: 2, stopped: null });
    expect(asked).toContainEqual(["lt", "checked_at", new Date(NOW - STALE_DAYS * 86_400_000).toISOString()]);
    const by = Object.fromEntries(writes.map(([row, id]) => [id, row]));
    expect(by[vid(1)]).toMatchObject({ yt_title: `Title ${vid(1)}`, yt_channel: "A channel", seconds: 245, yt_gone: false });
    for (const id of [vid(2), vid(3)]) expect(by[id]).toMatchObject({ yt_title: GONE_TITLE, yt_channel: "", yt_gone: true });
  });
  it("marks nothing as gone when YouTube itself can't be read", async () => {
    rows = [{ youtube_id: vid(1) }];
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", async () => Response.json({ error: { errors: [{ reason: "quotaExceeded" }] } }, { status: 403 }));
    expect(await refreshSeriesVideos(admin, KEY, Date.now() + 10_000, NOW)).toEqual({ due: 1, refreshed: 0, gone: 0, stopped: "quota" });
    expect(writes).toEqual([]);
  });
});
