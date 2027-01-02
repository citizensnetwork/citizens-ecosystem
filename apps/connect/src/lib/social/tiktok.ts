/**
 * Connected accounts, Phase 3: a small, server-only client for TikTok's Login Kit (web) and Display API.
 *
 * - The owner approves on TikTok; Connect then holds that account's access and refresh tokens (sealed together,
 *   crypto.ts) and reads only the account's own profile and its own public videos. Nothing is posted.
 * - Tokens travel in the Authorization header, never in a URL. Only the server-to-server token calls send the client
 *   secret, in a form body, as TikTok requires.
 * - Every field from TikTok is checked before it is kept: ids match a safe pattern (so they can be listed unquoted in
 *   a PostgREST filter), links are rebuilt on www.tiktok.com from the checked username and video id, text is one
 *   clean line. Anything else is dropped, not repaired.
 * - No pictures: TikTok's cover links expire after about six hours, so a day without the timer (migration 241) would show broken pictures
 *   most of the day. A TikTok card shows its title and date only, and no TikTok image host is allowed anywhere.
 *
 * Facts from TikTok's developer documentation (read through search excerpts on 2026-12-17; the docs site itself was
 * not reachable from the build session, so docs/TIKTOK_SETUP.md asks for a check in the app's sandbox first):
 * web login needs no PKCE (the state protects it); the authorize address is www.tiktok.com/v2/auth/authorize/;
 * tokens come from open.tiktokapis.com/v2/oauth/token/ (access about 24 hours, refresh about a year, and a refresh
 * may hand back a new refresh token); /v2/video/list/ is a POST with max_count up to 20; webhooks carry
 * "TikTok-Signature: t=<seconds>,s=<hex>", an HMAC-SHA256 of "<t>.<raw body>" with the client secret.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { cleanText } from "@/lib/social/youtube";

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

export const AUTHORIZE_URL = "https://www.tiktok.com/v2/auth/authorize/";
const API = "https://open.tiktokapis.com/v2";
export const TOKEN_URL = `${API}/oauth/token/`;
export const REVOKE_URL = `${API}/oauth/revoke/`;
/** user.info.basic: open id and display name; user.info.profile: the username (for links); video.list: public videos. */
export const TIKTOK_SCOPES = ["user.info.basic", "user.info.profile", "video.list"] as const;
const USER_FIELDS = "open_id,display_name,username";
const VIDEO_FIELDS = "id,title,video_description,create_time";
export const MAX_ITEMS = 10;
const FETCH_TIMEOUT_MS = 8000;
const MAX_TITLE = 300;

/** TikTok's open id: letters, digits and a few marks, within migration 210's 64 characters. */
export const TIKTOK_OPEN_ID = /^[A-Za-z0-9_.:-]{1,64}$/;
const USERNAME = /^[A-Za-z0-9._]{1,30}$/;
const VIDEO_ID = /^\d{1,32}$/;
const TOKEN = /^[\x21-\x7e]{1,1024}$/;

export type TikTokConfig = { clientKey: string; clientSecret: string };

/** The TikTok app's settings from the environment, or null when either is missing (Connect then says "Coming soon"). */
export function tiktokConfig(): TikTokConfig | null {
  const clientKey = (process.env.TIKTOK_CLIENT_KEY ?? "").trim();
  const clientSecret = (process.env.TIKTOK_CLIENT_SECRET ?? "").trim();
  if (!/^[A-Za-z0-9]{8,64}$/.test(clientKey) || !/^[A-Za-z0-9_-]{16,128}$/.test(clientSecret)) return null;
  return { clientKey, clientSecret };
}

export type TikTokErrorCode = "token_invalid" | "rate_limited" | "permission" | "unavailable";

export class TikTokError extends Error {
  constructor(public readonly code: TikTokErrorCode) {
    super(code);
    this.name = "TikTokError";
  }
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** TikTok's errors, grouped by what Connect does about them. */
export function tiktokErrorCode(status: number, body: unknown): TikTokErrorCode {
  const b = obj(body);
  // The API's envelope is { error: { code, message } }; the token endpoint answers { error: "<code>", error_description }.
  const code = typeof b.error === "string" ? b.error : str(obj(b.error).code);
  if (status === 429 || code === "rate_limit_exceeded") return "rate_limited";
  if (code === "scope_not_authorized" || code === "scope_permission_missed") return "permission";
  if (status === 401 || code === "access_token_invalid" || code === "invalid_grant" || code === "token_expired") return "token_invalid";
  return "unavailable";
}

async function send(url: string, init: RequestInit, fetcher: Fetcher): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetcher(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), cache: "no-store" });
  } catch {
    throw new TikTokError("unavailable");
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  const b = obj(body);
  const apiCode = str(obj(b.error).code);
  const failed = !res.ok || typeof b.error === "string" || (apiCode !== "" && apiCode !== "ok");
  if (failed) throw new TikTokError(tiktokErrorCode(res.status, body));
  if (!body || typeof body !== "object") throw new TikTokError("unavailable");
  return b;
}

/** TikTok's login page for this app. Scopes are comma-separated. */
export function authorizeUrl(cfg: TikTokConfig, redirectUri: string, state: string): string {
  const url = new URL(AUTHORIZE_URL);
  url.searchParams.set("client_key", cfg.clientKey);
  url.searchParams.set("scope", TIKTOK_SCOPES.join(","));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  return url.toString();
}

export type TikTokTokens = {
  openId: string;
  access: string;
  accessExpiresAt: string;
  refresh: string;
  refreshExpiresAt: string;
  scopes: string[];
};

function tokensOf(b: Record<string, unknown>, nowMs: number): TikTokTokens {
  const access = str(b.access_token);
  const refresh = str(b.refresh_token);
  const openId = str(b.open_id);
  if (!TOKEN.test(access) || !TOKEN.test(refresh) || !TIKTOK_OPEN_ID.test(openId)) throw new TikTokError("unavailable");
  const secs = (v: unknown, fallback: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : fallback);
  return {
    openId,
    access,
    accessExpiresAt: new Date(nowMs + secs(b.expires_in, 86_400) * 1000).toISOString(),
    refresh,
    refreshExpiresAt: new Date(nowMs + secs(b.refresh_expires_in, 86_400 * 365) * 1000).toISOString(),
    scopes: str(b.scope).split(/[,\s]+/).filter(Boolean),
  };
}

const form = (fields: Record<string, string>): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
  body: new URLSearchParams(fields).toString(),
});

/** Trade the one-time code for the account's tokens. */
export async function exchangeCode(
  cfg: TikTokConfig,
  code: string,
  redirectUri: string,
  fetcher: Fetcher = fetch,
  nowMs: number = Date.now(),
): Promise<TikTokTokens> {
  if (!TOKEN.test(code)) throw new TikTokError("unavailable"); // printable, no spaces; it travels form-encoded
  const b = await send(
    TOKEN_URL,
    form({ client_key: cfg.clientKey, client_secret: cfg.clientSecret, code, grant_type: "authorization_code", redirect_uri: redirectUri }),
    fetcher,
  );
  return tokensOf(b, nowMs);
}

/** A fresh access token (and possibly a new refresh token: always keep what comes back). */
export async function refreshTokens(cfg: TikTokConfig, refresh: string, fetcher: Fetcher = fetch, nowMs: number = Date.now()): Promise<TikTokTokens> {
  if (!TOKEN.test(refresh)) throw new TikTokError("token_invalid");
  const b = await send(
    TOKEN_URL,
    form({ client_key: cfg.clientKey, client_secret: cfg.clientSecret, grant_type: "refresh_token", refresh_token: refresh }),
    fetcher,
  );
  return tokensOf(b, nowMs);
}

/** Tell TikTok Citizens no longer holds this access (on disconnect). Best effort: a failure changes nothing here. */
export async function revokeToken(cfg: TikTokConfig, access: string, fetcher: Fetcher = fetch): Promise<boolean> {
  if (!TOKEN.test(access)) return false;
  try {
    await send(REVOKE_URL, form({ client_key: cfg.clientKey, client_secret: cfg.clientSecret, token: access }), fetcher);
    return true;
  } catch {
    return false;
  }
}

/** Has the owner allowed everything Connect reads? (TikTok lets them untick a permission.) */
export const hasAllScopes = (scopes: readonly string[]) => TIKTOK_SCOPES.every((s) => scopes.includes(s));

export type TikTokUser = { openId: string; username: string; displayName: string };

export const tiktokProfileUrl = (username: string) => `https://www.tiktok.com/@${username}`;

/** Who the account is. */
export async function userInfo(access: string, fetcher: Fetcher = fetch): Promise<TikTokUser> {
  const b = await send(`${API}/user/info/?fields=${USER_FIELDS}`, { headers: { authorization: `Bearer ${access}`, accept: "application/json" } }, fetcher);
  const u = obj(obj(b.data).user);
  const openId = str(u.open_id);
  const username = str(u.username);
  if (!TIKTOK_OPEN_ID.test(openId) || !USERNAME.test(username)) throw new TikTokError("unavailable");
  return { openId, username, displayName: cleanText(u.display_name, 200) || `@${username}` };
}

export type TikTokItem = { externalId: string; title: string; url: string; thumbnailUrl: null; publishedAt: string | null };

/** One public video, or null when it has nothing safe to show. */
export function itemFromVideo(v: Record<string, unknown>, username: string): TikTokItem | null {
  const id = String(v.id ?? "");
  if (!VIDEO_ID.test(id) || !USERNAME.test(username)) return null;
  const firstLine = (s: unknown) => cleanText(str(s).split(/\r?\n/).find((l) => l.trim()) ?? "", MAX_TITLE);
  const secs = Number(v.create_time);
  return {
    externalId: id,
    title: firstLine(v.title) || firstLine(v.video_description) || "A video on TikTok",
    url: `${tiktokProfileUrl(username)}/video/${id}`,
    thumbnailUrl: null,
    publishedAt: Number.isFinite(secs) && secs > 0 ? new Date(secs * 1000).toISOString() : null,
  };
}

/** The account's latest public videos, newest first. */
export async function latestVideos(access: string, username: string, fetcher: Fetcher = fetch): Promise<TikTokItem[]> {
  const b = await send(
    `${API}/video/list/?fields=${VIDEO_FIELDS}`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${access}`, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ max_count: MAX_ITEMS }),
    },
    fetcher,
  );
  const videos = obj(b.data).videos;
  const list = Array.isArray(videos) ? videos : [];
  return list
    .map((v) => itemFromVideo(obj(v), username))
    .filter((i): i is TikTokItem => i !== null)
    .sort((a, b) => (Date.parse(b.publishedAt ?? "") || 0) - (Date.parse(a.publishedAt ?? "") || 0))
    .slice(0, MAX_ITEMS);
}

/** Both tokens of one account, as sealed together in contributor_social_tokens. */
export type TokenBundle = { a: string; ae: string; r: string; re: string };
export const bundleOf = (t: TikTokTokens): TokenBundle => ({ a: t.access, ae: t.accessExpiresAt, r: t.refresh, re: t.refreshExpiresAt });
export function readBundle(plain: string | null): TokenBundle | null {
  if (!plain) return null;
  try {
    const b = obj(JSON.parse(plain));
    const ok = TOKEN.test(str(b.a)) && TOKEN.test(str(b.r)) && Number.isFinite(Date.parse(str(b.ae))) && Number.isFinite(Date.parse(str(b.re)));
    return ok ? { a: str(b.a), ae: str(b.ae), r: str(b.r), re: str(b.re) } : null;
  } catch {
    return null;
  }
}

/** How far ahead of its expiry an access token is replaced. */
export const REFRESH_MARGIN_MS = 60 * 60_000;
/** Webhook timestamps older (or further ahead) than this are refused, so a captured delivery cannot be replayed later. */
export const WEBHOOK_TOLERANCE_S = 5 * 60;

/**
 * A TikTok webhook delivery: the signature header must verify against the RAW body with the client secret and be
 * recent. Returns the event and whose it is, or null if anything is off.
 */
export function verifyWebhook(
  header: string | null,
  rawBody: string,
  cfg: TikTokConfig,
  nowMs: number = Date.now(),
): { event: string; openId: string } | null {
  if (!header || header.length > 512 || rawBody.length > 16_384) return null;
  const parts = Object.fromEntries(
    header.split(",").map((p) => {
      const i = p.indexOf("=");
      return i > 0 ? [p.slice(0, i).trim(), p.slice(i + 1).trim()] : ["", ""];
    }),
  );
  const t = Number(parts.t);
  const s = String(parts.s ?? "");
  if (!Number.isInteger(t) || !/^[0-9a-f]{64}$/i.test(s)) return null;
  if (Math.abs(nowMs / 1000 - t) > WEBHOOK_TOLERANCE_S) return null;
  const want = createHmac("sha256", cfg.clientSecret).update(`${t}.${rawBody}`).digest();
  const given = Buffer.from(s, "hex");
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  try {
    const b = obj(JSON.parse(rawBody));
    if (b.client_key !== undefined && b.client_key !== cfg.clientKey) return null;
    const event = str(b.event);
    const openId = str(b.user_openid);
    return event && TIKTOK_OPEN_ID.test(openId) ? { event, openId } : null;
  } catch {
    return null;
  }
}
