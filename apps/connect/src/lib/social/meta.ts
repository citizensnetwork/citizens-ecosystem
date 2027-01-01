/**
 * Connected accounts, Phase 2: a small, server-only client for Meta's Graph API (Facebook Pages and the Instagram
 * Business or Creator account linked to a Page), through Facebook Login.
 *
 * - The owner approves on Facebook; Connect then holds a Page access token (sealed, crypto.ts) and reads only that
 *   Page's own published posts and its linked Instagram account's own media. Nothing is posted, no messages or
 *   follower lists are read.
 * - Tokens travel in the Authorization header with an appsecret_proof (Meta's recommended hardening), never in a URL
 *   that could be logged. Only the one-time code exchange sends the app secret, server to server, as Meta requires.
 * - A Page's own video, and an Instagram video without licensed music, comes with the address of its file (good for a few days; the daily
 *   read brings the next one), so Connect can play it. Facebook's and Instagram's own players stand in where there is none.
 * - Every field from Meta is checked before it is kept: ids match a safe pattern (so they can be listed unquoted in a
 *   PostgREST filter), links must be on facebook.com or instagram.com, pictures and videos on Meta's media hosts (the same rule as
 *   migrations 210 and 239 and the CSP), text is clean: the first line as the title, all of it as the body. Anything else is dropped, not repaired.
 *
 * Facts checked against Meta's docs on 2026-12-16: Graph API v26.0 is current; Facebook Login for Business takes a
 * configuration id (config_id) instead of a scope list; a data-deletion callback gets a signed_request (HMAC-SHA256
 * with the app secret) and answers { url, confirmation_code }. Page events are not read: that access is unconfirmed.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { cleanText, HALF_EMOJI } from "@/lib/social/youtube";

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

export const GRAPH_VERSION = "v26.0";
export const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;
export const DIALOG_URL = `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`;
/** Used only when no Login-for-Business configuration id is set: the smallest read-only set. */
export const META_SCOPES = ["pages_show_list", "pages_read_engagement", "instagram_basic", "business_management"] as const;
export const MAX_ITEMS = 10;
const FETCH_TIMEOUT_MS = 8000;
const MAX_TITLE = 300;
/** What migration 239 holds: the words of a post, how many pictures, and how long an address may be. */
export const MAX_BODY = 3000;
export const MAX_PICTURES = 10;
const MAX_MEDIA_URL = 3000;
const MAX_PAGES = 50;

export const META_ID = /^[A-Za-z0-9_-]{1,128}$/;
/** An app-scoped user id: digits, and within migration 210's 64 characters. */
export const META_USER_ID = /^\d{1,64}$/;
const PAGE_ID = /^\d{1,32}$/;
const IG_USERNAME = /^[A-Za-z0-9._]{1,30}$/;
/** Same hosts as migrations 210 and 239, and next.config.ts img-src and media-src. */
export const META_IMAGE = /^https:\/\/([a-z0-9-]+\.)+(cdninstagram\.com|fbcdn\.net)\//;
const FACEBOOK_LINK = /^https:\/\/(www\.|m\.|web\.)?facebook\.com\//;
const INSTAGRAM_LINK = /^https:\/\/(www\.)?instagram\.com\//;

export type MetaConfig = { appId: string; appSecret: string; configId: string | null };

/** The Meta app's settings from the environment, or null when any is missing (Connect then says "Coming soon"). */
export function metaConfig(): MetaConfig | null {
  const appId = (process.env.META_APP_ID ?? "").trim();
  const appSecret = (process.env.META_APP_SECRET ?? "").trim();
  const configId = (process.env.META_LOGIN_CONFIG_ID ?? "").trim();
  if (!/^\d{5,32}$/.test(appId) || !/^[A-Za-z0-9]{16,128}$/.test(appSecret)) return null;
  return { appId, appSecret, configId: /^\d{5,32}$/.test(configId) ? configId : null };
}

export type MetaErrorCode = "token_invalid" | "rate_limited" | "permission" | "not_found" | "unavailable";

export class MetaError extends Error {
  constructor(public readonly code: MetaErrorCode) {
    super(code);
    this.name = "MetaError";
  }
}

/** Meta's error codes, grouped by what Connect does about them. */
export function metaErrorCode(status: number, body: unknown): MetaErrorCode {
  const err = obj(obj(body).error);
  const code = Number(err.code);
  const sub = Number(err.error_subcode);
  if (code === 190 || code === 102 || code === 463 || code === 467) return "token_invalid";
  if ([4, 17, 32, 613, 80001, 80002, 80005].includes(code)) return "rate_limited";
  if (code === 10 || (code >= 200 && code < 300)) return "permission";
  if ((code === 100 && sub === 33) || code === 803 || status === 404) return "not_found";
  return "unavailable";
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** Meta's recommended proof that a call comes from the app's own server. */
export const appSecretProof = (token: string, appSecret: string) => createHmac("sha256", appSecret).update(token).digest("hex");

async function call(
  path: string,
  params: Record<string, string>,
  opts: { token?: string; cfg: MetaConfig; fetcher: Fetcher },
): Promise<Record<string, unknown>> {
  const url = new URL(`${GRAPH_BASE}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const headers: Record<string, string> = { accept: "application/json" };
  if (opts.token) {
    headers.authorization = `Bearer ${opts.token}`;
    url.searchParams.set("appsecret_proof", appSecretProof(opts.token, opts.cfg.appSecret));
  }
  let res: Response;
  try {
    res = await opts.fetcher(url.toString(), { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), cache: "no-store" });
  } catch {
    throw new MetaError("unavailable");
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok || obj(body).error) throw new MetaError(metaErrorCode(res.status, body));
  if (!body || typeof body !== "object") throw new MetaError("unavailable");
  return body as Record<string, unknown>;
}

/** Facebook's login dialog for this app. With a Login-for-Business configuration the permissions come from it. */
export function dialogUrl(cfg: MetaConfig, redirectUri: string, state: string): string {
  const url = new URL(DIALOG_URL);
  url.searchParams.set("client_id", cfg.appId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("response_type", "code");
  if (cfg.configId) url.searchParams.set("config_id", cfg.configId);
  else url.searchParams.set("scope", META_SCOPES.join(","));
  return url.toString();
}

export type MetaToken = { token: string; expiresAt: string | null };

const tokenOf = (body: Record<string, unknown>, nowMs: number): MetaToken => {
  const token = str(body.access_token);
  if (!token || token.length > 2048) throw new MetaError("unavailable");
  const secs = Number(body.expires_in);
  return { token, expiresAt: Number.isFinite(secs) && secs > 0 ? new Date(nowMs + secs * 1000).toISOString() : null };
};

/** Trade the one-time code for a user token, then for a long-lived one (about 60 days). */
export async function exchangeCode(
  cfg: MetaConfig,
  code: string,
  redirectUri: string,
  fetcher: Fetcher = fetch,
  nowMs: number = Date.now(),
): Promise<MetaToken> {
  if (!/^[A-Za-z0-9_.-]{1,1024}$/.test(code)) throw new MetaError("unavailable");
  const short = await call(
    "oauth/access_token",
    { client_id: cfg.appId, client_secret: cfg.appSecret, redirect_uri: redirectUri, code },
    { cfg, fetcher },
  );
  const long = await call(
    "oauth/access_token",
    { grant_type: "fb_exchange_token", client_id: cfg.appId, client_secret: cfg.appSecret, fb_exchange_token: tokenOf(short, nowMs).token },
    { cfg, fetcher },
  );
  return tokenOf(long, nowMs);
}

/** The app-scoped id of the person who logged in (what Meta's deletion callback names). */
export async function metaUserId(cfg: MetaConfig, token: string, fetcher: Fetcher = fetch): Promise<string> {
  const me = await call("me", { fields: "id" }, { token, cfg, fetcher });
  const id = str(me.id);
  if (!META_USER_ID.test(id)) throw new MetaError("unavailable");
  return id;
}

export type MetaInstagram = { id: string; username: string };
export type MetaPage = { id: string; name: string; link: string; accessToken: string; instagram: MetaInstagram | null };

function pageFrom(p: Record<string, unknown>): MetaPage | null {
  const id = str(p.id);
  const name = cleanText(p.name, 200);
  const accessToken = str(p.access_token);
  if (!PAGE_ID.test(id) || !name || !accessToken || accessToken.length > 2048) return null;
  const linkRaw = str(p.link);
  const link = FACEBOOK_LINK.test(linkRaw) && linkRaw.length <= 500 ? linkRaw : `https://www.facebook.com/${id}`;
  const ig = obj(p.instagram_business_account);
  const igId = str(ig.id);
  const username = str(ig.username);
  const instagram = META_ID.test(igId) && IG_USERNAME.test(username) ? { id: igId, username } : null;
  return { id, name, link, accessToken, instagram };
}

/** The Pages this login reaches, each with its own Page token and linked Instagram account (if any). */
export async function listPages(cfg: MetaConfig, userToken: string, fetcher: Fetcher = fetch): Promise<MetaPage[]> {
  const body = await call(
    "me/accounts",
    { fields: "id,name,link,access_token,instagram_business_account{id,username}", limit: String(MAX_PAGES) },
    { token: userToken, cfg, fetcher },
  );
  const data = Array.isArray(body.data) ? body.data : [];
  return data.map((p) => pageFrom(obj(p))).filter((p): p is MetaPage => p !== null).slice(0, MAX_PAGES);
}

export type MetaItem = { externalId: string; kind: "video" | "post"; title: string; url: string; thumbnailUrl: string | null; publishedAt: string | null;
  /** All of its words, with their line breaks. */
  body: string | null;
  /** Every picture of a post that has more than one. */
  pictures: string[] | null;
  /** The video's own file. */
  videoUrl: string | null;
};

const isoOrNull = (v: unknown): string | null => {
  const t = Date.parse(str(v));
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};
const picture = (v: unknown): string | null => {
  const u = str(v);
  return u && u.length <= 2000 && META_IMAGE.test(u) ? u : null;
};
const video = (v: unknown): string | null => {
  const u = str(v);
  return u && u.length <= MAX_MEDIA_URL && META_IMAGE.test(u) && !/\s/.test(u) ? u : null;
};
/** The pictures of a post that shows several, each once; null for one or none (thumbnailUrl holds that one). */
const several = (list: unknown[]): string[] | null => {
  const all = [...new Set(list.map(picture).filter((u): u is string => u !== null && !/\s/.test(u)))].slice(0, MAX_PICTURES);
  return all.length > 1 ? all : null;
};
const rows = (v: unknown): Record<string, unknown>[] => (Array.isArray(obj(v).data) ? (obj(v).data as unknown[]).map(obj) : []);
/** All the words, one clean line at a time, with at most one empty line between two. */
const words = (v: unknown): string | null =>
  str(v).split(/\r\n|\r|\n/).map((l) => cleanText(l, MAX_BODY)).join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_BODY).replace(HALF_EMOJI, "").trim() || null;
const firstLine = (v: unknown) => cleanText(str(v).split(/\r?\n/).find((l) => l.trim()) ?? "", MAX_TITLE);

/** A reel's or a video's own address on Facebook. */
const FACEBOOK_VIDEO = /^https:\/\/(www\.|m\.|web\.)?facebook\.com\/(reel\/|watch\/|[^/?#]+\/videos\/)/;
/** Whether a Page post is a video of the Page's own. A link to a video on another site is a post (Meta types it "..._share_..."). */
function isPageVideo(p: Record<string, unknown>, url: string): boolean {
  if (FACEBOOK_VIDEO.test(url)) return true;
  const first = obj(rows(p.attachments)[0]);
  return str(first.media_type) === "video" && !/share/.test(str(first.type));
}

/** One Facebook Page post, or null when it has nothing safe to show. */
export function itemFromPagePost(p: Record<string, unknown>): MetaItem | null {
  const id = str(p.id);
  const url = str(p.permalink_url);
  if (!META_ID.test(id) || !FACEBOOK_LINK.test(url) || url.length > 500) return null;
  const plays = isPageVideo(p, url);
  const attached = obj(rows(p.attachments)[0]);
  return {
    externalId: id,
    kind: plays ? "video" : "post",
    title: firstLine(p.message) || "A post on Facebook",
    url,
    thumbnailUrl: picture(p.full_picture),
    publishedAt: isoOrNull(p.created_time),
    body: words(p.message),
    pictures: plays ? null : several(rows(attached.subattachments).map((s) => obj(obj(s.media).image).src)),
    videoUrl: plays ? video(obj(attached.media).source) : null,
  };
}

/** One Instagram post (a video shows its cover picture), or null when it has nothing safe to show. */
export function itemFromMedia(m: Record<string, unknown>): MetaItem | null {
  const id = str(m.id);
  const url = str(m.permalink);
  if (!META_ID.test(id) || !INSTAGRAM_LINK.test(url) || url.length > 500) return null;
  const type = str(m.media_type);
  return {
    externalId: id,
    kind: type === "VIDEO" ? "video" : "post",
    title: firstLine(m.caption) || "A post on Instagram",
    url,
    thumbnailUrl: type === "VIDEO" ? picture(m.thumbnail_url) : picture(m.media_url),
    publishedAt: isoOrNull(m.timestamp),
    body: words(m.caption),
    pictures: type === "CAROUSEL_ALBUM" ? several(rows(m.children).map((c) => (str(c.media_type) === "VIDEO" ? c.thumbnail_url : c.media_url))) : null,
    videoUrl: type === "VIDEO" ? video(m.media_url) : null,
  };
}

const newestFirst = (items: MetaItem[]) =>
  items.sort((a, b) => (Date.parse(b.publishedAt ?? "") || 0) - (Date.parse(a.publishedAt ?? "") || 0)).slice(0, MAX_ITEMS);

/**
 * A list with the fields Connect needs and `more`, what makes a post look better. If Meta cannot answer all of that (a field it retires, a post it
 * will not describe), the posts are still read without it.
 */
async function latest(path: string, fields: string, more: string, opts: { token: string; cfg: MetaConfig; fetcher: Fetcher }): Promise<unknown[]> {
  const read = async (wanted: string) => { const { data } = await call(path, { fields: wanted, limit: String(MAX_ITEMS) }, opts); return Array.isArray(data) ? (data as unknown[]) : []; };
  try {
    return await read(more);
  } catch (e) {
    if (!(e instanceof MetaError) || e.code !== "unavailable") throw e;
    return read(fields);
  }
}

/** The Page's latest published posts. */
export async function pagePosts(cfg: MetaConfig, pageId: string, pageToken: string, fetcher: Fetcher = fetch): Promise<MetaItem[]> {
  if (!PAGE_ID.test(pageId)) throw new MetaError("not_found");
  const data = await latest(
    `${pageId}/published_posts`,
    "id,message,permalink_url,full_picture,created_time,attachments{media_type,type}",
    "id,message,permalink_url,full_picture,created_time,attachments{media_type,type,media{source},subattachments{media{image{src}}}}",
    { token: pageToken, cfg, fetcher },
  );
  return newestFirst(data.map((p) => itemFromPagePost(obj(p))).filter((i): i is MetaItem => i !== null));
}

/** The linked Instagram account's latest posts. */
export async function instagramMedia(cfg: MetaConfig, igId: string, pageToken: string, fetcher: Fetcher = fetch): Promise<MetaItem[]> {
  if (!META_ID.test(igId)) throw new MetaError("not_found");
  const data = await latest(
    `${igId}/media`,
    "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp",
    "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url,thumbnail_url}",
    { token: pageToken, cfg, fetcher },
  );
  return newestFirst(data.map((m) => itemFromMedia(obj(m))).filter((i): i is MetaItem => i !== null));
}

/** A Page's current name and link (the daily refresh keeps the card in step with a rename). */
export async function pageProfile(cfg: MetaConfig, pageId: string, pageToken: string, fetcher: Fetcher = fetch) {
  if (!PAGE_ID.test(pageId)) throw new MetaError("not_found");
  const p = await call(pageId, { fields: "id,name,link" }, { token: pageToken, cfg, fetcher });
  const name = cleanText(p.name, 200);
  const link = str(p.link);
  return { name: name || null, link: FACEBOOK_LINK.test(link) && link.length <= 500 ? link : `https://www.facebook.com/${pageId}` };
}

/** An Instagram account's current username (it can change). */
export async function instagramProfile(cfg: MetaConfig, igId: string, pageToken: string, fetcher: Fetcher = fetch) {
  if (!META_ID.test(igId)) throw new MetaError("not_found");
  const p = await call(igId, { fields: "id,username" }, { token: pageToken, cfg, fetcher });
  const username = str(p.username);
  return { username: IG_USERNAME.test(username) ? username : null };
}

export const instagramUrl = (username: string) => `https://www.instagram.com/${username}/`;

/**
 * Meta's signed_request (data-deletion and deauthorize callbacks): "<sig>.<payload>", both base64url, the signature an
 * HMAC-SHA256 of the payload with the app secret. Returns the app-scoped user id, or null if anything is off.
 */
export function parseSignedRequest(signed: unknown, appSecret: string): { userId: string } | null {
  if (typeof signed !== "string" || signed.length > 4096) return null;
  const parts = signed.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [sig, payload] = parts;
  let given: Buffer;
  try {
    given = Buffer.from(sig, "base64url");
  } catch {
    return null;
  }
  const want = createHmac("sha256", appSecret).update(payload).digest();
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  try {
    const data = obj(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
    if (str(data.algorithm).toUpperCase() !== "HMAC-SHA256") return null;
    const userId = str(data.user_id);
    return META_USER_ID.test(userId) ? { userId } : null;
  } catch {
    return null;
  }
}
