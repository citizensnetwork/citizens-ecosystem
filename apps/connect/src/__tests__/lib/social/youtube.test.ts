import { afterEach, describe, it, expect, vi } from "vitest";
import {
  MAX_ITEMS,
  YouTubeError,
  channelUrl,
  cleanText,
  errorCodeFor,
  googleReasons,
  itemFromVideo,
  latestItems,
  orderItems,
  parseYouTubeInput,
  resolveChannel,
  uploadsPlaylistOf,
  type YouTubeItem,
} from "@/lib/social/youtube";

const CH = "UCabcdefghijklmnopqrstuv"; // UC + 22
const VID = "dQw4w9WgXcQ";
const KEY = "AIzaTEST_key_0000000000000000000000";
const NOW = Date.parse("2026-12-16T10:00:00Z");
const hour = 3_600_000;

describe("parseYouTubeInput: whatever the organiser pastes", () => {
  it.each([
    ["@ChurchExample", { by: "handle", value: "ChurchExample" }],
    ["ChurchExample", { by: "handle", value: "ChurchExample" }],
    ["  @church.example-za  ", { by: "handle", value: "church.example-za" }],
    ["https://www.youtube.com/@ChurchExample", { by: "handle", value: "ChurchExample" }],
    ["youtube.com/@ChurchExample/videos", { by: "handle", value: "ChurchExample" }],
    ["http://m.youtube.com/@ChurchExample?si=x", { by: "handle", value: "ChurchExample" }],
    ["https://www.youtube.com/@Kerk%C3%A9", { by: "handle", value: "Kerké" }],
    [CH, { by: "id", value: CH }],
    [`https://www.youtube.com/channel/${CH}`, { by: "id", value: CH }],
    ["https://www.youtube.com/user/OldChurchName", { by: "username", value: "OldChurchName" }],
    ["https://www.youtube.com/c/ChurchExample", { by: "handle", value: "ChurchExample" }],
    ["https://www.youtube.com/ChurchExample", { by: "handle", value: "ChurchExample" }],
    [`https://www.youtube.com/watch?v=${VID}&t=30`, { by: "video", value: VID }],
    [`https://youtu.be/${VID}?si=abc`, { by: "video", value: VID }],
    [`https://www.youtube.com/live/${VID}`, { by: "video", value: VID }],
    [`https://www.youtube.com/shorts/${VID}`, { by: "video", value: VID }],
    [`music.youtube.com/watch?v=${VID}`, { by: "video", value: VID }],
  ])("%s", (input, expected) => {
    expect(parseYouTubeInput(input)).toEqual(expected);
  });

  it.each([
    "",
    "   ",
    "@x",
    "a b c",
    "https://www.youtube.com/",
    "https://www.youtube.com/watch",
    "https://www.youtube.com/watch?v=short",
    "https://www.youtube.com/playlist?list=PL123",
    "https://www.youtube.com/channel/notachannel",
    "https://www.youtube.com/results?search_query=church",
    "https://evil.example/@ChurchExample",
    "https://youtube.com.evil.example/@ChurchExample",
    "https://user:pass@www.youtube.com/@ChurchExample",
    "javascript:alert(1)",
    "ftp://www.youtube.com/@ChurchExample",
    "https://youtu.be/",
    `https://www.youtube.com/@${"a".repeat(31)}`,
    "x".repeat(501),
  ])("refuses %s", (input) => {
    expect(parseYouTubeInput(input)).toBeNull();
  });

  it("refuses anything that is not a string", () => {
    for (const v of [null, undefined, 42, {}, ["@a"]]) expect(parseYouTubeInput(v)).toBeNull();
  });
});

/** Google's answers as the API really sends them: a broad reason in errors[], the exact one in details[]. */
const refusal = (reason: string, exact: string) => ({
  error: { message: "Google's own sentence.", errors: [{ message: "Google's own sentence.", reason }], details: [{ reason: exact }, { locale: "en-US" }] },
});

afterEach(() => vi.restoreAllMocks());

describe("small helpers", () => {
  it("errorCodeFor: a key Google does not know, or whose settings block a server, is key_rejected", () => {
    expect(errorCodeFor(400, refusal("badRequest", "API_KEY_INVALID"))).toBe("key_rejected");
    expect(errorCodeFor(403, refusal("forbidden", "API_KEY_HTTP_REFERRER_BLOCKED"))).toBe("key_rejected");
    expect(errorCodeFor(403, refusal("forbidden", "API_KEY_SERVICE_BLOCKED"))).toBe("key_rejected");
    expect(errorCodeFor(403, refusal("rateLimitExceeded", "RATE_LIMIT_EXCEEDED"))).toBe("quota");
    expect(errorCodeFor(400, refusal("badRequest", "SOMETHING_ELSE"))).toBe("unavailable");
  });

  it("googleReasons: keeps reason codes only, never sentences or odd shapes", () => {
    expect(googleReasons(refusal("forbidden", "API_KEY_HTTP_REFERRER_BLOCKED"))).toEqual(["forbidden", "API_KEY_HTTP_REFERRER_BLOCKED"]);
    expect(googleReasons({ error: { errors: [{ reason: "two words" }, null], details: "text" } })).toEqual([]);
    expect(googleReasons(null)).toEqual([]);
  });

  it("errorCodeFor: Google's reasons become fixed codes", () => {
    expect(errorCodeFor(403, { error: { errors: [{ reason: "quotaExceeded" }] } })).toBe("quota");
    expect(errorCodeFor(403, { error: { errors: [{ reason: "dailyLimitExceeded" }] } })).toBe("quota");
    expect(errorCodeFor(400, { error: { errors: [{ reason: "keyInvalid" }] } })).toBe("key_rejected");
    expect(errorCodeFor(403, { error: { errors: [{ reason: "accessNotConfigured" }] } })).toBe("key_rejected");
    expect(errorCodeFor(404, { error: { errors: [{ reason: "playlistNotFound" }] } })).toBe("not_found");
    expect(errorCodeFor(500, null)).toBe("unavailable");
  });

  it("cleanText: one plain line, control and direction characters removed, capped", () => {
    expect(cleanText("  Sunday\n\tservice \u202Elive\u0000 ")).toBe("Sunday service live");
    expect(cleanText("x".repeat(400))).toHaveLength(300);
    expect(cleanText(undefined)).toBe("");
  });

  it("uploads playlist and channel address", () => {
    expect(uploadsPlaylistOf(CH)).toBe(`UU${CH.slice(2)}`);
    expect(channelUrl(CH, "@ChurchExample")).toBe("https://www.youtube.com/@ChurchExample");
    expect(channelUrl(CH, null)).toBe(`https://www.youtube.com/channel/${CH}`);
  });
});

describe("itemFromVideo and orderItems", () => {
  const video = (over: Record<string, unknown> = {}, snippet: Record<string, unknown> = {}, live: Record<string, unknown> | null = null) => ({
    id: VID,
    snippet: {
      title: "Sermon: hope",
      publishedAt: "2026-12-10T08:00:00Z",
      liveBroadcastContent: "none",
      thumbnails: { medium: { url: `https://i.ytimg.com/vi/${VID}/mqdefault.jpg` } },
      ...snippet,
    },
    ...(live ? { liveStreamingDetails: live } : {}),
    ...over,
  });

  it("a plain video", () => {
    expect(itemFromVideo(video(), NOW)).toEqual({
      externalId: VID,
      kind: "video",
      title: "Sermon: hope",
      url: `https://www.youtube.com/watch?v=${VID}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${VID}/mqdefault.jpg`,
      publishedAt: "2026-12-10T08:00:00.000Z",
      startsAt: null,
    });
  });

  it("an upcoming livestream keeps its scheduled start; an abandoned or far-off one is left out", () => {
    const at = (ms: number) => video({}, { liveBroadcastContent: "upcoming" }, { scheduledStartTime: new Date(ms).toISOString() });
    expect(itemFromVideo(at(NOW + 5 * hour), NOW)).toMatchObject({ kind: "live_upcoming", startsAt: new Date(NOW + 5 * hour).toISOString() });
    expect(itemFromVideo(at(NOW - 7 * hour), NOW)).toBeNull();
    expect(itemFromVideo(at(NOW + 200 * 24 * hour), NOW)).toBeNull();
    expect(itemFromVideo(video({}, { liveBroadcastContent: "upcoming" }), NOW)).toBeNull();
  });

  it("live now uses the actual start", () => {
    const v = video({}, { liveBroadcastContent: "live" }, { actualStartTime: "2026-12-16T09:30:00Z", scheduledStartTime: "2026-12-16T09:00:00Z" });
    expect(itemFromVideo(v, NOW)).toMatchObject({ kind: "live_now", startsAt: "2026-12-16T09:30:00.000Z" });
  });

  it("never keeps a thumbnail from another host, a bad id or an empty title", () => {
    expect(itemFromVideo(video({}, { thumbnails: { medium: { url: "https://evil.example/a.jpg" } } }), NOW)!.thumbnailUrl).toBeNull();
    expect(itemFromVideo(video({}, { thumbnails: { medium: { url: "https://i.ytimg.com/vi/x\"onerror=1" } } }), NOW)!.thumbnailUrl).toBeNull();
    expect(itemFromVideo(video({ id: "../../etc" }), NOW)).toBeNull();
    expect(itemFromVideo(video({}, { title: "   " }), NOW)).toBeNull();
  });

  it("orders live, then upcoming (soonest first), then videos (newest first), capped", () => {
    const item = (kind: YouTubeItem["kind"], t: string, id: string): YouTubeItem => ({
      externalId: id, kind, title: id, url: "", thumbnailUrl: null,
      publishedAt: kind === "video" ? t : null, startsAt: kind === "video" ? null : t,
    });
    const ordered = orderItems([
      item("video", "2026-12-01T00:00:00Z", "old"),
      item("live_upcoming", "2026-12-20T00:00:00Z", "later"),
      item("video", "2026-12-15T00:00:00Z", "new"),
      item("live_upcoming", "2026-12-17T00:00:00Z", "sooner"),
      item("live_now", "2026-12-16T09:00:00Z", "now"),
    ]);
    expect(ordered.map((i) => i.externalId)).toEqual(["now", "sooner", "later", "new", "old"]);
    const many = Array.from({ length: 20 }, (_, i) => item("video", `2026-12-${String(i + 1).padStart(2, "0")}T00:00:00Z`, `v${i}`));
    expect(orderItems(many)).toHaveLength(MAX_ITEMS);
  });
});

/** A fake Data API: answers by endpoint, records every URL (to check the key is only sent to Google). */
function fakeApi(answers: Record<string, { status?: number; body: unknown } | ((u: URL) => { status?: number; body: unknown })>) {
  const urls: URL[] = [];
  const fetcher = async (input: string) => {
    const u = new URL(input);
    urls.push(u);
    const name = u.pathname.split("/").pop() ?? "";
    const a = answers[name];
    const r = typeof a === "function" ? a(u) : a;
    if (!r) return new Response(JSON.stringify({ error: { errors: [{ reason: "notFound" }] } }), { status: 404 });
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  };
  return { fetcher, urls };
}

const channelBody = {
  items: [{ id: CH, snippet: { title: "Church Example", customUrl: "@churchexample" }, contentDetails: { relatedPlaylists: { uploads: `UU${CH.slice(2)}` } } }],
};

describe("resolveChannel", () => {
  it("by handle: one channels.list call to Google only, with the key as a query parameter", async () => {
    const api = fakeApi({ channels: { body: channelBody } });
    const ch = await resolveChannel({ by: "handle", value: "ChurchExample" }, KEY, api.fetcher);
    expect(ch).toEqual({ id: CH, title: "Church Example", handle: "@churchexample", url: "https://www.youtube.com/@churchexample", uploadsPlaylistId: `UU${CH.slice(2)}` });
    expect(api.urls).toHaveLength(1);
    expect(api.urls[0].origin + api.urls[0].pathname).toBe("https://www.googleapis.com/youtube/v3/channels");
    expect(api.urls[0].searchParams.get("forHandle")).toBe("@ChurchExample");
    expect(api.urls[0].searchParams.get("key")).toBe(KEY);
  });

  it("by video link: finds the channel through the video first", async () => {
    const api = fakeApi({ videos: { body: { items: [{ id: VID, snippet: { channelId: CH } }] } }, channels: { body: channelBody } });
    const ch = await resolveChannel({ by: "video", value: VID }, KEY, api.fetcher);
    expect(ch.id).toBe(CH);
    expect(api.urls.map((u) => u.pathname.split("/").pop())).toEqual(["videos", "channels"]);
    expect(api.urls[1].searchParams.get("id")).toBe(CH);
  });

  it("no such channel is not_found; quota and a refused key are told apart; a network failure is unavailable", async () => {
    await expect(resolveChannel({ by: "handle", value: "nobody" }, KEY, fakeApi({ channels: { body: { items: [] } } }).fetcher)).rejects.toMatchObject({ code: "not_found" });
    await expect(resolveChannel({ by: "id", value: CH }, KEY, fakeApi({ channels: { status: 403, body: { error: { errors: [{ reason: "quotaExceeded" }] } } } }).fetcher)).rejects.toMatchObject({ code: "quota" });
    await expect(resolveChannel({ by: "id", value: CH }, KEY, fakeApi({ channels: { status: 400, body: { error: { errors: [{ reason: "keyInvalid" }] } } } }).fetcher)).rejects.toMatchObject({ code: "key_rejected" });
    const offline = async () => { throw new TypeError("fetch failed"); };
    const err = await resolveChannel({ by: "id", value: CH }, KEY, offline).catch((e) => e);
    expect(err).toBeInstanceOf(YouTubeError);
    expect(err.code).toBe("unavailable");
    expect(String(err.message)).not.toContain(KEY);
  });

  it("a refusal is logged with Google's reason codes and never the key; a missing channel is not logged", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const blocked = fakeApi({ channels: { status: 403, body: refusal("forbidden", "API_KEY_HTTP_REFERRER_BLOCKED") } });
    await expect(resolveChannel({ by: "id", value: CH }, KEY, blocked.fetcher)).rejects.toMatchObject({ code: "key_rejected" });
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("[youtube] refused", {
      path: "channels", status: 403, code: "key_rejected", reasons: ["forbidden", "API_KEY_HTTP_REFERRER_BLOCKED"],
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain(KEY);

    log.mockClear();
    const missing = fakeApi({ channels: { status: 404, body: refusal("channelNotFound", "NOT_FOUND") } });
    await expect(resolveChannel({ by: "id", value: CH }, KEY, missing.fetcher)).rejects.toMatchObject({ code: "not_found" });
    expect(log).not.toHaveBeenCalled();
  });

  it("a channel without a handle gets its /channel/ address, and a missing uploads id is derived", async () => {
    const api = fakeApi({ channels: { body: { items: [{ id: CH, snippet: { title: "No handle" } }] } } });
    const ch = await resolveChannel({ by: "id", value: CH }, KEY, api.fetcher);
    expect(ch).toMatchObject({ handle: null, url: `https://www.youtube.com/channel/${CH}`, uploadsPlaylistId: `UU${CH.slice(2)}` });
  });
});

describe("latestItems", () => {
  it("reads the uploads playlist, then the videos in one call, and orders them", async () => {
    const ids = ["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"];
    const api = fakeApi({
      playlistItems: { body: { items: ids.map((videoId) => ({ contentDetails: { videoId } })).concat([{ contentDetails: { videoId: "bad" } }]) } },
      videos: (u) => {
        expect(u.searchParams.get("id")).toBe(ids.join(","));
        return {
          body: {
            items: [
              { id: ids[0], snippet: { title: "Old sermon", publishedAt: "2026-12-01T08:00:00Z", liveBroadcastContent: "none" } },
              { id: ids[1], snippet: { title: "Carols live", publishedAt: "2026-12-14T08:00:00Z", liveBroadcastContent: "upcoming" }, liveStreamingDetails: { scheduledStartTime: "2026-12-20T17:00:00Z" } },
              { id: ids[2], snippet: { title: "New sermon", publishedAt: "2026-12-15T08:00:00Z", liveBroadcastContent: "none" } },
            ],
          },
        };
      },
    });
    const items = await latestItems({ uploadsPlaylistId: `UU${CH.slice(2)}` }, KEY, api.fetcher, NOW);
    expect(items.map((i) => [i.kind, i.title])).toEqual([["live_upcoming", "Carols live"], ["video", "New sermon"], ["video", "Old sermon"]]);
    expect(api.urls).toHaveLength(2);
  });

  it("a channel with no uploads playlist, or an empty one, has no items (and spends no second call)", async () => {
    expect(await latestItems({ uploadsPlaylistId: "UUnone" }, KEY, fakeApi({}).fetcher, NOW)).toEqual([]);
    const empty = fakeApi({ playlistItems: { body: { items: [] } } });
    expect(await latestItems({ uploadsPlaylistId: "UUnone" }, KEY, empty.fetcher, NOW)).toEqual([]);
    expect(empty.urls).toHaveLength(1);
  });

  it("a quota refusal is not swallowed", async () => {
    const api = fakeApi({ playlistItems: { status: 403, body: { error: { errors: [{ reason: "quotaExceeded" }] } } } });
    await expect(latestItems({ uploadsPlaylistId: "UUx" }, KEY, api.fetcher, NOW)).rejects.toMatchObject({ code: "quota" });
  });
});
