/**
 * YouTube, read with Citizens' ONE server key (founder, 2026-12-16): an organiser never sees or
 * fetches an API key. They paste whatever YouTube link they have (a channel, an @handle, even
 * one of their videos) and the server finds the channel and its latest public items through the
 * official YouTube Data API v3. The Reader cannot read YouTube itself (youtube.com's robots.txt
 * disallows its feeds), so this is the sanctioned way in.
 *
 * Quota (10,000 units a day by default): channels.list, playlistItems.list and videos.list cost
 * 1 unit each, so a connect is 3 units (4 from a video link) and a daily refresh is 3. search.list
 * (100 units) is never used: upcoming livestreams and premieres already appear in the channel's
 * uploads playlist, and videos.list says which ones they are.
 *
 * The key travels only as the `key` query parameter to www.googleapis.com, and no URL that holds
 * it is ever logged or returned. Errors become fixed codes; no platform text reaches a caller. A
 * refusal is logged with Google's own reason codes, so a wrong key setting can be told from an outage.
 *
 * In Google Cloud the key needs "Application restrictions: None" and "API restrictions: YouTube Data
 * API v3". A website (HTTP referrer) restriction refuses every call: a server sends no referrer.
 */

export const YOUTUBE_API_BASE = "https://www.googleapis.com/youtube/v3";
/** Items kept per channel: the latest videos plus any upcoming or live streams. */
export const MAX_ITEMS = 10;
/** Items asked for (the playlist mixes uploads and scheduled streams, newest first). */
const PLAYLIST_PAGE = 15;
const FETCH_TIMEOUT_MS = 8_000;
/** An "upcoming" stream whose start passed this long ago was abandoned: not offered. */
const STALE_UPCOMING_MS = 6 * 3_600_000;
/** A stream scheduled further ahead than this is left out (a placeholder, a wrong year). */
const MAX_UPCOMING_AHEAD_MS = 120 * 86_400_000;
const MAX_TITLE = 300;
const MAX_INPUT = 500;

const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
/** YouTube handles: 3 to 30 letters (any script), digits, underscores, hyphens and full stops. */
const HANDLE = /^[\p{L}\p{N}._-]{3,30}$/u;
const USERNAME = /^[A-Za-z0-9]{1,40}$/;
const THUMB = /^https:\/\/i\.ytimg\.com\/[A-Za-z0-9_\-/.]+$/;
const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"]);
/** First path segments that are YouTube pages, never a legacy vanity name. */
const RESERVED = new Set([
  "watch", "feed", "results", "playlist", "channel", "user", "c", "shorts", "live", "embed",
  "about", "account", "premium", "gaming", "music", "kids", "tv", "redirect", "t", "hashtag", "post",
]);

/** How a pasted value names a channel. */
export type YouTubeRef =
  | { by: "handle"; value: string } // without the @
  | { by: "id"; value: string } // UC + 22
  | { by: "username"; value: string } // a legacy /user/ name
  | { by: "video"; value: string }; // one of the channel's videos

export type YouTubeErrorCode = "not_found" | "quota" | "key_rejected" | "unavailable";

export class YouTubeError extends Error {
  readonly code: YouTubeErrorCode;
  constructor(code: YouTubeErrorCode) {
    super(`youtube_${code}`);
    this.name = "YouTubeError";
    this.code = code;
  }
}

export type YouTubeChannel = {
  id: string;
  title: string;
  /** "@name", or null when the channel has none. */
  handle: string | null;
  url: string;
  uploadsPlaylistId: string;
};

export type YouTubeItem = {
  externalId: string;
  kind: "video" | "live_upcoming" | "live_now";
  title: string;
  url: string;
  thumbnailUrl: string | null;
  publishedAt: string | null;
  startsAt: string | null;
};

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

// ── parsing what the organiser pasted ─────────────────────────────────

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function handleRef(raw: string): YouTubeRef | null {
  const h = safeDecode(raw).replace(/^@/, "").trim();
  return HANDLE.test(h) ? { by: "handle", value: h } : null;
}

/**
 * The channel a pasted value names, or null when it is not a YouTube channel, handle or video.
 * Accepts "@name", "name", a channel id, and youtube.com / youtu.be links of every common shape.
 */
export function parseYouTubeInput(input: unknown): YouTubeRef | null {
  if (typeof input !== "string") return null;
  const raw = input.trim();
  if (!raw || raw.length > MAX_INPUT) return null;
  if (CHANNEL_ID.test(raw)) return { by: "id", value: raw };
  if (raw.startsWith("@")) return handleRef(raw);
  const looksLikeUrl = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) || /(^|\.)(youtube\.com|youtu\.be)(\/|$)/i.test(raw);
  if (!looksLikeUrl) return handleRef(raw);

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);

  if (host === "youtu.be") {
    return parts[0] && VIDEO_ID.test(parts[0]) ? { by: "video", value: parts[0] } : null;
  }
  if (!YOUTUBE_HOSTS.has(host)) return null;

  const [first = "", second = ""] = parts;
  if (first.startsWith("@")) return handleRef(first);
  if (first === "channel") return CHANNEL_ID.test(second) ? { by: "id", value: second } : null;
  if (first === "user") return USERNAME.test(second) ? { by: "username", value: second } : null;
  // A legacy custom URL (/c/name) usually became the channel's handle when handles arrived.
  if (first === "c") return second ? handleRef(second) : null;
  if (first === "watch") {
    const v = url.searchParams.get("v") ?? "";
    return VIDEO_ID.test(v) ? { by: "video", value: v } : null;
  }
  if (first === "shorts" || first === "live" || first === "embed") {
    return VIDEO_ID.test(second) ? { by: "video", value: second } : null;
  }
  if (first && !RESERVED.has(first.toLowerCase()) && parts.length === 1) return handleRef(first);
  return null;
}

// ── the API ───────────────────────────────────────────────────────────

/** Google's reason codes are single words; anything else in their place is not kept. */
const REASON = /^[A-Za-z_]{1,64}$/;

/**
 * Google's reason codes for a failure: error.errors[].reason (an old, broad one such as "forbidden" or
 * "badRequest") and error.details[].reason (the exact one, such as "API_KEY_INVALID" or
 * "API_KEY_HTTP_REFERRER_BLOCKED"). Codes only, never Google's sentences.
 */
export function googleReasons(body: unknown): string[] {
  const error = (body as { error?: { errors?: unknown; details?: unknown } } | null)?.error;
  return [error?.errors, error?.details]
    .flatMap((list) => (Array.isArray(list) ? list : []))
    .map((entry) => String((entry as { reason?: unknown } | null)?.reason ?? ""))
    .filter((reason) => REASON.test(reason));
}

/** Which fixed code an API failure is. */
export function errorCodeFor(status: number, body: unknown): YouTubeErrorCode {
  const reason = googleReasons(body).join(" ");
  if (/quota|dailyLimit|rate_?limit/i.test(reason)) return "quota";
  if (/keyInvalid|keyExpired|accessNotConfigured|forbidden|ipRefererBlocked|API_KEY/i.test(reason)) return "key_rejected";
  if (status === 400 && /key/i.test(reason)) return "key_rejected";
  if (status === 404) return "not_found";
  return "unavailable";
}

async function call(
  path: string,
  params: Record<string, string>,
  key: string,
  fetcher: Fetcher,
): Promise<Record<string, unknown>> {
  const url = new URL(`${YOUTUBE_API_BASE}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("key", key);
  let res: Response;
  try {
    res = await fetcher(url.toString(), {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new YouTubeError("unavailable");
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const code = errorCodeFor(res.status, body);
    // A channel or playlist that does not exist is an ordinary answer; every other refusal is ours to look into.
    if (code !== "not_found") console.error("[youtube] refused", { path, status: res.status, code, reasons: googleReasons(body) });
    throw new YouTubeError(code);
  }
  if (!body || typeof body !== "object") throw new YouTubeError("unavailable");
  return body as Record<string, unknown>;
}

const itemsOf = (body: Record<string, unknown>): Record<string, unknown>[] =>
  Array.isArray(body.items) ? (body.items.filter((i) => i && typeof i === "object") as Record<string, unknown>[]) : [];

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

/** What is left of an emoji cut in two by a length limit: the database refuses it, and with it the whole list. */
export const HALF_EMOJI = /[\uD800-\uDBFF]$/;
/** One line of plain text: no control characters, single spaces, at most `max` characters. */
export function cleanText(v: unknown, max: number = MAX_TITLE): string {
  return String(v ?? "")
    .replace(/[\u0000-\u001f\u007f-\u009f\u200B-\u200F\u2028-\u202E\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .replace(HALF_EMOJI, "")
    .trim();
}

/** The uploads playlist of a channel id: "UC…" becomes "UU…". */
export function uploadsPlaylistOf(channelId: string): string {
  return `UU${channelId.slice(2)}`;
}

/** The public address of a channel: its @handle page, or its /channel/ page. */
export function channelUrl(id: string, handle: string | null): string {
  return handle ? `https://www.youtube.com/${encodeURIComponent(handle).replace(/^%40/, "@")}` : `https://www.youtube.com/channel/${id}`;
}

/** The channel a reference names. Throws YouTubeError("not_found") when there is none. */
export async function resolveChannel(ref: YouTubeRef, key: string, fetcher: Fetcher = fetch): Promise<YouTubeChannel> {
  let filter: Record<string, string>;
  if (ref.by === "video") {
    const v = itemsOf(await call("videos", { part: "snippet", id: ref.value, maxResults: "1" }, key, fetcher))[0];
    const channelId = String(obj(v?.snippet).channelId ?? "");
    if (!CHANNEL_ID.test(channelId)) throw new YouTubeError("not_found");
    filter = { id: channelId };
  } else if (ref.by === "id") {
    filter = { id: ref.value };
  } else if (ref.by === "handle") {
    filter = { forHandle: `@${ref.value}` };
  } else {
    filter = { forUsername: ref.value };
  }

  const ch = itemsOf(await call("channels", { part: "snippet,contentDetails", maxResults: "1", ...filter }, key, fetcher))[0];
  const id = String(ch?.id ?? "");
  if (!ch || !CHANNEL_ID.test(id)) throw new YouTubeError("not_found");
  const snippet = obj(ch.snippet);
  const title = cleanText(snippet.title, 200) || "YouTube channel";
  const custom = cleanText(snippet.customUrl, 101);
  const handle = custom.startsWith("@") && HANDLE.test(custom.slice(1)) ? custom : null;
  const uploads = String(obj(obj(ch.contentDetails).relatedPlaylists).uploads ?? "");
  return {
    id,
    title,
    handle,
    url: channelUrl(id, handle),
    uploadsPlaylistId: /^UU[A-Za-z0-9_-]{22}$/.test(uploads) ? uploads : uploadsPlaylistOf(id),
  };
}

function thumbnailOf(snippet: Record<string, unknown>): string | null {
  const t = obj(snippet.thumbnails);
  for (const size of ["medium", "high", "default"]) {
    const u = String(obj(t[size]).url ?? "");
    if (THUMB.test(u) && u.length <= 500) return u;
  }
  return null;
}

const isoOrNull = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};

/**
 * One videos.list resource as an item, or null when it is not usable (no title, a stream that was
 * scheduled and never happened, or one too far ahead).
 */
export function itemFromVideo(v: Record<string, unknown>, nowMs: number): YouTubeItem | null {
  const id = String(v.id ?? "");
  if (!VIDEO_ID.test(id)) return null;
  const snippet = obj(v.snippet);
  const live = obj(v.liveStreamingDetails);
  const title = cleanText(snippet.title);
  if (!title) return null;
  const base = {
    externalId: id,
    title,
    url: `https://www.youtube.com/watch?v=${id}`,
    thumbnailUrl: thumbnailOf(snippet),
    publishedAt: isoOrNull(snippet.publishedAt),
  };
  const state = String(snippet.liveBroadcastContent ?? "none");
  if (state === "upcoming") {
    const start = isoOrNull(live.scheduledStartTime);
    if (!start) return null;
    const t = Date.parse(start);
    if (t < nowMs - STALE_UPCOMING_MS || t > nowMs + MAX_UPCOMING_AHEAD_MS) return null;
    return { ...base, kind: "live_upcoming", startsAt: start };
  }
  if (state === "live") {
    const start = isoOrNull(live.actualStartTime) ?? isoOrNull(live.scheduledStartTime);
    return start ? { ...base, kind: "live_now", startsAt: start } : null;
  }
  return { ...base, kind: "video", startsAt: null };
}

/** Live now first, then upcoming (soonest first), then videos (newest first); at most MAX_ITEMS. */
export function orderItems(items: YouTubeItem[]): YouTubeItem[] {
  const rank = { live_now: 0, live_upcoming: 1, video: 2 } as const;
  const time = (i: YouTubeItem) => Date.parse((i.kind === "video" ? i.publishedAt : i.startsAt) ?? "") || 0;
  return [...items]
    .sort((a, b) => rank[a.kind] - rank[b.kind] || (a.kind === "video" ? time(b) - time(a) : time(a) - time(b)))
    .slice(0, MAX_ITEMS);
}

/** The latest public items of a channel. An empty or missing uploads playlist is simply no items. */
export async function latestItems(
  channel: Pick<YouTubeChannel, "uploadsPlaylistId">,
  key: string,
  fetcher: Fetcher = fetch,
  nowMs: number = Date.now(),
): Promise<YouTubeItem[]> {
  let playlist: Record<string, unknown>;
  try {
    playlist = await call(
      "playlistItems",
      { part: "contentDetails", playlistId: channel.uploadsPlaylistId, maxResults: String(PLAYLIST_PAGE) },
      key,
      fetcher,
    );
  } catch (e) {
    // A channel that never uploaded has no uploads playlist: that is not an error.
    if (e instanceof YouTubeError && e.code === "not_found") return [];
    throw e;
  }
  const ids = [...new Set(itemsOf(playlist).map((i) => String(obj(i.contentDetails).videoId ?? "")))].filter((id) => VIDEO_ID.test(id));
  if (!ids.length) return [];
  const videos = itemsOf(await call("videos", { part: "snippet,liveStreamingDetails", id: ids.join(","), maxResults: String(ids.length) }, key, fetcher));
  return orderItems(videos.map((v) => itemFromVideo(v, nowMs)).filter((i): i is YouTubeItem => i !== null));
}

// ── a playlist or a single video, for a series (migration 240) ────────

/** A playlist somebody made or a channel's own. Not the endless mixes (RD…), watch later (WL) or likes (LL): the API doesn't give those. */
const PLAYLIST_ID = /^(?:PL|UU|FL|OL)[A-Za-z0-9_-]{10,62}$/;
/** As many videos as one series holds (series_items, migration 240). */
export const MAX_LIST = 200;
const PAGE = 50;

export type YouTubeListRef = { by: "playlist" | "video"; value: string };
/** seconds is null for a stream. plays = YouTube lets it play on other sites; false also for one that is gone or private. */
export type YouTubeVideo = { id: string; title: string; channel: string; seconds: number | null; plays: boolean };

/** The playlist or video a pasted link names. A video opened inside a playlist means the playlist. */
export function parseYouTubeList(input: unknown): YouTubeListRef | null {
  if (typeof input !== "string") return null;
  const raw = input.trim();
  if (!raw || raw.length > MAX_INPUT) return null;
  if (PLAYLIST_ID.test(raw)) return { by: "playlist", value: raw };
  let url: URL | null = null;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (host !== "youtu.be" && !YOUTUBE_HOSTS.has(host)) return null;
  const list = url.searchParams.get("list") ?? "";
  if (PLAYLIST_ID.test(list)) return { by: "playlist", value: list };
  const ref = parseYouTubeInput(raw);
  return ref && ref.by === "video" ? { by: "video", value: ref.value } : null;
}

/** "PT1H2M3S" in seconds; null for a stream ("P0D") or anything else. */
export function secondsOf(duration: unknown): number | null {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(duration ?? ""));
  if (!m) return null;
  const n = Number(m[1] ?? 0) * 86_400 + Number(m[2] ?? 0) * 3_600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0);
  return n > 0 && n <= 86_400 ? n : null;
}

/** What YouTube says of these videos now, by id. One it doesn't answer about is gone or private, and is not in the answer. 1 unit for every 50. */
export async function readVideos(ids: readonly string[], key: string, fetcher: Fetcher = fetch): Promise<Map<string, YouTubeVideo>> {
  const asked = [...new Set(ids)].filter((id) => VIDEO_ID.test(id));
  const found = new Map<string, YouTubeVideo>();
  for (let at = 0; at < asked.length; at += PAGE) {
    const some = asked.slice(at, at + PAGE);
    const body = await call("videos", { part: "snippet,contentDetails,status", id: some.join(","), maxResults: String(some.length) }, key, fetcher);
    for (const v of itemsOf(body)) {
      const id = String(v.id ?? "");
      const snippet = obj(v.snippet);
      const title = cleanText(snippet.title);
      if (!VIDEO_ID.test(id) || !title) continue;
      const status = obj(v.status);
      found.set(id, { id, title, channel: cleanText(snippet.channelTitle, 200), seconds: secondsOf(obj(v.contentDetails).duration), plays: status.embeddable !== false && status.privacyStatus !== "private" });
    }
  }
  return found;
}

/** The videos a pasted link stands for, in the playlist's own order. Throws not_found when there is no such playlist or video. */
export async function videosOf(ref: YouTubeListRef, key: string, fetcher: Fetcher = fetch): Promise<{ title: string; videos: YouTubeVideo[]; more: boolean }> {
  if (ref.by === "video") {
    const one = (await readVideos([ref.value], key, fetcher)).get(ref.value);
    if (!one) throw new YouTubeError("not_found");
    return { title: "", videos: [one], more: false };
  }
  const head = itemsOf(await call("playlists", { part: "snippet", id: ref.value, maxResults: "1" }, key, fetcher))[0];
  if (!head) throw new YouTubeError("not_found");
  const ids: string[] = [];
  let page = "";
  do {
    const body = await call("playlistItems", { part: "contentDetails", playlistId: ref.value, maxResults: String(PAGE), ...(page ? { pageToken: page } : {}) }, key, fetcher);
    for (const i of itemsOf(body)) {
      const id = String(obj(i.contentDetails).videoId ?? "");
      if (VIDEO_ID.test(id) && !ids.includes(id)) ids.push(id);
    }
    page = typeof body.nextPageToken === "string" && /^[A-Za-z0-9_-]{1,200}$/.test(body.nextPageToken) ? body.nextPageToken : "";
  } while (page && ids.length < MAX_LIST);
  const more = ids.length > MAX_LIST || !!page;
  const kept = ids.slice(0, MAX_LIST);
  const read = await readVideos(kept, key, fetcher);
  return { title: cleanText(obj(head.snippet).title, 80), videos: kept.map((id) => read.get(id)).filter((v): v is YouTubeVideo => !!v), more };
}
