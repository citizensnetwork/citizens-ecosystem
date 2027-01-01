/**
 * Connected accounts (migrations 209 and 210): storing what was read, for the owner's route
 * (/api/contributor/[handle]/social-accounts), the Meta and TikTok login callbacks (/api/social/meta/*,
 * /api/social/tiktok/*) and the daily refresh (/api/cron/social-sync).
 *
 * The tables are written ONLY here, with the service-role client, and only after the caller has been
 * checked (the listing's owner, the cron secret, or Meta's or TikTok's signed callback). Nothing a client
 * sends is stored: accounts and their items always come from the platform's own API. A Meta or TikTok token
 * is stored only sealed (crypto.ts) and is never returned by any function here.
 *
 * Status lines shown on the owner's card are fixed phrases and numbers, never platform text.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { createAdminClient } from "@/lib/supabase/admin";
import {
  YouTubeError,
  latestItems,
  resolveChannel,
  type YouTubeErrorCode,
  type YouTubeItem,
  type YouTubeRef,
} from "@/lib/social/youtube";
import {
  MetaError,
  instagramMedia,
  instagramProfile,
  instagramUrl,
  pagePosts,
  pageProfile,
  type MetaConfig,
  type MetaErrorCode,
  type MetaItem,
  type MetaPage,
} from "@/lib/social/meta";
import {
  REFRESH_MARGIN_MS,
  TikTokError,
  bundleOf,
  latestVideos,
  readBundle,
  refreshTokens,
  tiktokProfileUrl,
  userInfo,
  type TikTokConfig,
  type TikTokErrorCode,
  type TikTokItem,
  type TikTokTokens,
  type TikTokUser,
  type TokenBundle,
} from "@/lib/social/tiktok";
import { openToken, sealToken } from "@/lib/social/crypto";

type Admin = ReturnType<typeof createAdminClient>;
type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

export const SOCIAL_PLATFORMS = ["youtube", "instagram", "facebook", "tiktok"] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

/** Columns of contributor_social_accounts that anyone may see (no secrets exist in the table). */
export const ACCOUNT_COLUMNS =
  "id, contributor_id, platform, external_id, handle, display_name, profile_url, method, verified, status, last_synced_at, last_status";
export const POST_COLUMNS = "account_id, external_id, kind, title, url, thumbnail_url, published_at, starts_at";
/** Migration 213 adds the owner's choice of which items show in the Explore pull-up. */
export const POST_COLUMNS_EXPLORE = `${POST_COLUMNS}, show_in_explore`;
/** Migration 239 adds all the words of a post, its other pictures, and the file of a video that Connect may play itself. */
export const POST_COLUMNS_ALL = `${POST_COLUMNS_EXPLORE}, body, pictures, video_url`;

/** A row as a database without migration 239 takes it. */
function withoutWords(row: object): object {
  return Object.fromEntries(Object.entries(row).filter(([column]) => !["body", "pictures", "video_url"].includes(column)));
}

/** True when a read or a write failed only because the database has no `body`, `pictures` or `video_url` yet (migration 239 not applied). */
export function missingWordsColumn(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error || !/\b(body|pictures|video_url)\b/i.test(error.message || "")) return false;
  return error.code === "42703" || error.code === "PGRST204" || /does not exist|schema cache/i.test(error.message || "");
}

/** True when a read failed only because the database does not have `show_in_explore` yet (migration 213 not applied). */
export function missingExploreColumn(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const message = error.message || "";
  if (!/show_in_explore/i.test(message)) return false;
  return error.code === "42703" || error.code === "PGRST204" || /does not exist|schema cache/i.test(message);
}

/**
 * A Contributor's cached items, with their words and the Explore choice when the database has them. Before migration 239 or 213 is
 * applied the read asks again without those columns, so connected accounts keep working; every item then shows in Explore (the default).
 */
export async function readPosts(
  client: Pick<SupabaseClient, "from">,
  contributorId: string,
  limit: number,
): Promise<{ data: PostRow[] | null; error: { code?: string; message?: string } | null }> {
  const read = (columns: string) => client.from("contributor_social_posts").select(columns).eq("contributor_id", contributorId).limit(limit);
  const all = await read(POST_COLUMNS_ALL);
  const first = missingWordsColumn(all.error) ? await read(POST_COLUMNS_EXPLORE) : all;
  const res = missingExploreColumn(first.error) ? await read(POST_COLUMNS) : first;
  return { data: res.data as unknown as PostRow[] | null, error: res.error };
}
/** The platforms a listing shows (all four since Phase 3). */
export const SHOWN_PLATFORMS = ["youtube", "instagram", "facebook", "tiktok"] as const;
export type ShownPlatform = (typeof SHOWN_PLATFORMS)[number];

export type AccountRow = {
  id: string;
  contributor_id: string;
  platform: SocialPlatform;
  external_id: string;
  handle: string | null;
  display_name: string;
  profile_url: string;
  method: "public" | "oauth";
  verified: boolean;
  status: "active" | "needs_attention";
  last_synced_at: string | null;
  last_status: string | null;
};

export type PostRow = {
  /** Present when read with POST_COLUMNS; the rows store() hands back leave it out. */
  account_id?: string;
  external_id: string;
  kind: "video" | "live_upcoming" | "live_now" | "post";
  title: string;
  url: string;
  thumbnail_url: string | null;
  published_at: string | null;
  starts_at: string | null;
  /** Migration 213. Absent before it is applied; absent or true means the item shows in Explore. */
  show_in_explore?: boolean;
  /** Migration 239. Absent before it is applied. */
  body?: string | null;
  pictures?: string[] | null;
  video_url?: string | null;
};

export type SyncFailure = YouTubeErrorCode | MetaErrorCode | TikTokErrorCode | "store_failed" | "token_missing";
export type SyncResult = { ok: true; account: AccountRow; posts: PostRow[] } | { ok: false; code: SyncFailure };

/** The server's YouTube key, or null when it is not set (the feature then says "not available yet"). */
export function youtubeApiKey(): string | null {
  const k = (process.env.YOUTUBE_API_KEY ?? "").trim();
  return k.length >= 20 ? k : null;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The owner card's line after a read. Fixed phrases and numbers only. */
export function syncStatusLine(items: readonly Pick<YouTubeItem, "kind">[]): string {
  const videos = items.filter((i) => i.kind === "video").length;
  const upcoming = items.filter((i) => i.kind === "live_upcoming").length;
  const live = items.filter((i) => i.kind === "live_now").length;
  const parts: string[] = [];
  if (live) parts.push("live now");
  if (upcoming) parts.push(plural(upcoming, "upcoming livestream", "upcoming livestreams"));
  if (videos) parts.push(plural(videos, "recent video", "recent videos"));
  return parts.length ? parts.join(", ") : "no public videos yet";
}

/** What a failed read says on the owner's card. */
export const FAILURE_STATUS: Record<YouTubeErrorCode, string> = {
  not_found: "The channel could not be found on YouTube. Paste its link again.",
  quota: "YouTube is busy today. We will try again tomorrow.",
  key_rejected: "YouTube refused Citizens' key. We are looking into it.",
  unavailable: "YouTube could not be reached. We will try again tomorrow.",
};

function postRowsFor(accountId: string, contributorId: string, items: readonly StoreItem[], fetchedAt: string) {
  return items.map((i) => ({
    account_id: accountId,
    contributor_id: contributorId,
    external_id: i.externalId,
    kind: i.kind,
    title: i.title,
    url: i.url,
    thumbnail_url: i.thumbnailUrl,
    published_at: i.publishedAt,
    starts_at: i.startsAt,
    body: i.body ?? null,
    pictures: i.pictures ?? null,
    video_url: i.videoUrl ?? null,
    fetched_at: fetchedAt,
  }));
}

/** What one connected account is, as the platform says (never as a client says). */
type AccountRecord = {
  platform: SocialPlatform;
  external_id: string;
  handle: string | null;
  display_name: string;
  profile_url: string;
  method: "public" | "oauth";
  verified: boolean;
};

/** An item ready to cache, from any platform. */
type StoreItem = Pick<YouTubeItem, "externalId" | "title" | "url" | "thumbnailUrl" | "publishedAt" | "startsAt"> & { kind: PostRow["kind"]; body?: string | null; pictures?: string[] | null; videoUrl?: string | null };

const fromMeta = (i: MetaItem): StoreItem => ({ ...i, startsAt: null });
const fromTikTok = (i: TikTokItem): StoreItem => ({ ...i, kind: "video", startsAt: null });

/** Write the account and replace its cached items. The account row is upserted first, so a refresh never empties a listing. */
async function store(
  admin: Admin,
  contributorId: string,
  record: AccountRecord,
  items: readonly StoreItem[],
  statusLine: string,
  now: Date,
): Promise<SyncResult> {
  const at = now.toISOString();
  const { data: account, error: accountErr } = await admin
    .from("contributor_social_accounts")
    .upsert(
      {
        contributor_id: contributorId,
        ...record,
        status: "active",
        last_synced_at: at,
        last_status: statusLine,
        updated_at: at,
      },
      { onConflict: "contributor_id,platform" },
    )
    .select(ACCOUNT_COLUMNS)
    .single();
  if (accountErr || !account) {
    console.error("[social] account upsert", accountErr?.code);
    return { ok: false, code: "store_failed" };
  }
  const row = account as AccountRow;

  if (items.length) {
    const rows = postRowsFor(row.id, contributorId, items, at);
    const write = (list: object[]) => admin.from("contributor_social_posts").upsert(list as typeof rows, { onConflict: "account_id,external_id" });
    let { error } = await write(rows);
    if (missingWordsColumn(error)) ({ error } = await write(rows.map(withoutWords)));
    if (error) {
      console.error("[social] posts upsert", error.code);
      return { ok: false, code: "store_failed" };
    }
  }
  // Drop what is no longer among the latest (or everything, for an account with nothing public).
  // Ids are [A-Za-z0-9_-] only (youtube.ts, meta.ts META_ID, tiktok.ts: digits), so the list needs no quoting.
  let stale = admin.from("contributor_social_posts").delete().eq("account_id", row.id);
  if (items.length) stale = stale.not("external_id", "in", `(${items.map((i) => i.externalId).join(",")})`);
  const { error: staleErr } = await stale;
  if (staleErr) console.error("[social] stale posts delete", staleErr.code);

  return { ok: true, account: row, posts: postRowsFor(row.id, contributorId, items, at).map(toPostRow) };
}

const toPostRow = (r: ReturnType<typeof postRowsFor>[number]): PostRow => ({
  external_id: r.external_id,
  kind: r.kind,
  title: r.title,
  url: r.url,
  thumbnail_url: r.thumbnail_url,
  published_at: r.published_at,
  starts_at: r.starts_at,
  body: r.body,
  pictures: r.pictures,
  video_url: r.video_url,
});

/** The owner pasted a link: find the channel, read it, store it. Replaces any earlier YouTube channel. */
export async function connectYouTube(
  admin: Admin,
  contributorId: string,
  ref: YouTubeRef,
  key: string,
  opts: { fetcher?: Fetcher; now?: Date } = {},
): Promise<SyncResult> {
  const now = opts.now ?? new Date();
  try {
    const channel = await resolveChannel(ref, key, opts.fetcher);
    const items = await latestItems(channel, key, opts.fetcher, now.getTime());
    const record: AccountRecord = {
      platform: "youtube",
      external_id: channel.id,
      handle: channel.handle,
      display_name: channel.title,
      profile_url: channel.url,
      method: "public",
      verified: false,
    };
    return await store(admin, contributorId, record, items, syncStatusLine(items), now);
  } catch (e) {
    if (e instanceof YouTubeError) return { ok: false, code: e.code };
    console.error("[social] connect", e instanceof Error ? e.name : "error");
    return { ok: false, code: "unavailable" };
  }
}

/**
 * The daily refresh of one stored channel (3 units: the channel again, so a renamed channel or a
 * new handle shows, then its uploads). On a failure the card says why; a channel that no
 * longer exists is marked "needs attention" (it stays, with its last items, until the owner acts).
 * A failure does not move last_synced_at, so the next run tries it first.
 */
export async function refreshYouTube(
  admin: Admin,
  account: Pick<AccountRow, "id" | "contributor_id" | "external_id">,
  key: string,
  opts: { fetcher?: Fetcher; now?: Date } = {},
): Promise<SyncResult> {
  const now = opts.now ?? new Date();
  const result = await connectYouTube(admin, account.contributor_id, { by: "id", value: account.external_id }, key, opts);
  if (result.ok || result.code === "store_failed") return result;
  const code = result.code as YouTubeErrorCode; // connectYouTube fails only with a YouTube code or store_failed
  const { error } = await admin
    .from("contributor_social_accounts")
    .update({
      last_status: FAILURE_STATUS[code],
      ...(code === "not_found" ? { status: "needs_attention" } : {}),
      updated_at: now.toISOString(),
    })
    .eq("id", account.id);
  if (error) console.error("[social] refresh status", error.code);
  return result;
}

/** The public shape of a connected account on a listing (v1 detail and the owner's card). */
export function publicAccount(account: AccountRow | null | undefined, posts: readonly PostRow[], platform: SocialPlatform) {
  if (!account || account.platform !== platform) return null;
  return {
    title: account.display_name,
    handle: account.handle,
    url: account.profile_url,
    verified: account.verified,
    items: posts.map((p) => ({
      id: p.external_id,
      kind: p.kind,
      title: p.title,
      url: p.url,
      thumbnail: p.thumbnail_url,
      published_at: p.published_at,
      starts_at: p.starts_at,
      ...(p.body ? { text: p.body } : {}),
      ...(p.pictures && p.pictures.length ? { pictures: p.pictures } : {}),
      ...(p.video_url ? { video: p.video_url } : {}),
      ...(typeof p.show_in_explore === "boolean" ? { in_explore: p.show_in_explore } : {}),
    })),
  };
}

/** The public shape of a connected YouTube channel. */
export const publicYouTube = (account: AccountRow | null | undefined, posts: readonly PostRow[]) => publicAccount(account, posts, "youtube");

/** Every connected account of a listing in its public shape, by platform; each account gets only its own items. */
export function publicSocial(accounts: readonly AccountRow[], posts: readonly PostRow[]) {
  const out = {} as Record<ShownPlatform, ReturnType<typeof publicAccount>>;
  for (const platform of SHOWN_PLATFORMS) {
    const account = accounts.find((a) => a.platform === platform) ?? null;
    out[platform] = publicAccount(account, account ? orderPosts(posts.filter((p) => p.account_id === account.id)) : [], platform);
  }
  return out;
}

/** Live now first, then upcoming livestreams (soonest), then videos and posts together (newest). */
export function orderPosts(posts: readonly PostRow[]): PostRow[] {
  const rank: Record<PostRow["kind"], number> = { live_now: 0, live_upcoming: 1, video: 2, post: 2 };
  const t = (p: PostRow) => Date.parse((p.kind === "live_now" || p.kind === "live_upcoming" ? p.starts_at : p.published_at) ?? "") || 0;
  return [...posts].sort((a, b) => rank[a.kind] - rank[b.kind] || (rank[a.kind] <= 1 ? t(a) - t(b) : t(b) - t(a)));
}

// ── Meta (Facebook Pages and their linked Instagram account), migration 210 ──────────────────────

/** The owner card's line after a Meta read. */
export function postsStatusLine(n: number): string {
  return n ? plural(n, "recent post", "recent posts") : "no public posts yet";
}

/** The owner card's line after a TikTok read. */
export function videosStatusLine(n: number): string {
  return n ? plural(n, "recent video", "recent videos") : "no public videos yet";
}

/** What a failed Meta read says on the owner's card. */
export const META_FAILURE_STATUS: Record<MetaErrorCode | "token_missing", string> = {
  token_invalid: "Facebook asks you to connect again (the permission was removed or has expired).",
  token_missing: "Connect again to keep this up to date.",
  permission: "Facebook did not give Citizens permission to read this. Connect again and allow it.",
  not_found: "This account could not be found any more. Connect again.",
  rate_limited: "Facebook is busy today. We will try again tomorrow.",
  unavailable: "Facebook could not be reached. We will try again tomorrow.",
};

/** Keep (or replace) the sealed token of one account. */
async function storeToken(
  admin: Admin,
  account: Pick<AccountRow, "id" | "contributor_id">,
  sealed: string,
  providerUserId: string,
  now: Date,
  // A Page token from a long-lived Meta login does not expire (Meta's errors say when it stops working); a TikTok
  // entry records when its refresh token runs out.
  expiresAt: string | null = null,
): Promise<boolean> {
  const at = now.toISOString();
  const { error } = await admin.from("contributor_social_tokens").upsert(
    {
      account_id: account.id,
      contributor_id: account.contributor_id,
      provider_user_id: providerUserId,
      token_ciphertext: sealed,
      expires_at: expiresAt,
      updated_at: at,
    },
    { onConflict: "account_id" },
  );
  if (error) console.error("[social] token store", error.code);
  return !error;
}

const metaFail = (e: unknown): SyncResult => {
  if (e instanceof MetaError) return { ok: false, code: e.code };
  console.error("[social] meta", e instanceof Error ? e.name : "error");
  return { ok: false, code: "unavailable" };
};

export type MetaConnectResult =
  | { ok: true; facebook: SyncResult & { ok: true }; instagram: (SyncResult & { ok: true }) | null }
  | { ok: false; code: SyncFailure };

/**
 * The owner confirmed one Page: read the Page and its linked Instagram account, store both as verified (the owner proved
 * they manage them by logging in), keep the Page token sealed for each, and drop an Instagram account the new Page does
 * not link to. Replaces any earlier Facebook or Instagram connection of this listing.
 */
export async function connectMetaPage(
  admin: Admin,
  cfg: MetaConfig,
  key: Buffer,
  contributorId: string,
  page: MetaPage,
  providerUserId: string,
  opts: { fetcher?: Fetcher; now?: Date } = {},
): Promise<MetaConnectResult> {
  const now = opts.now ?? new Date();
  let fbItems: MetaItem[];
  let igItems: MetaItem[] = [];
  try {
    fbItems = await pagePosts(cfg, page.id, page.accessToken, opts.fetcher);
    if (page.instagram) igItems = await instagramMedia(cfg, page.instagram.id, page.accessToken, opts.fetcher);
  } catch (e) {
    const r = metaFail(e);
    return r.ok ? { ok: false, code: "unavailable" } : r;
  }
  const sealed = sealToken(page.accessToken, contributorId, key);

  const facebook = await store(
    admin,
    contributorId,
    { platform: "facebook", external_id: page.id, handle: null, display_name: page.name, profile_url: page.link, method: "oauth", verified: true },
    fbItems.map(fromMeta),
    postsStatusLine(fbItems.length),
    now,
  );
  if (!facebook.ok) return facebook;
  if (!(await storeToken(admin, facebook.account, sealed, providerUserId, now))) return { ok: false, code: "store_failed" };

  if (!page.instagram) {
    const { error } = await admin.from("contributor_social_accounts").delete().eq("contributor_id", contributorId).eq("platform", "instagram");
    if (error) console.error("[social] instagram drop", error.code);
    return { ok: true, facebook, instagram: null };
  }
  const ig = page.instagram;
  const instagram = await store(
    admin,
    contributorId,
    { platform: "instagram", external_id: ig.id, handle: `@${ig.username}`, display_name: `@${ig.username}`, profile_url: instagramUrl(ig.username), method: "oauth", verified: true },
    igItems.map(fromMeta),
    postsStatusLine(igItems.length),
    now,
  );
  if (!instagram.ok) return instagram;
  if (!(await storeToken(admin, instagram.account, sealed, providerUserId, now))) return { ok: false, code: "store_failed" };
  return { ok: true, facebook, instagram };
}

/**
 * The daily refresh of one Facebook or Instagram account with its sealed Page token. A failure leaves the last items and
 * says why on the owner's card; a token Meta no longer accepts (or one that will not open) marks the account "needs
 * attention" so the card offers Connect again. last_synced_at only moves on success.
 */
export async function refreshMeta(
  admin: Admin,
  cfg: MetaConfig,
  key: Buffer,
  account: Pick<AccountRow, "id" | "contributor_id" | "platform" | "external_id" | "handle" | "display_name" | "profile_url">,
  opts: { fetcher?: Fetcher; now?: Date } = {},
): Promise<SyncResult> {
  const now = opts.now ?? new Date();
  const fail = async (code: MetaErrorCode | "token_missing"): Promise<SyncResult> => {
    const attention = code === "token_invalid" || code === "token_missing" || code === "permission" || code === "not_found";
    const { error } = await admin
      .from("contributor_social_accounts")
      .update({ last_status: META_FAILURE_STATUS[code], ...(attention ? { status: "needs_attention" } : {}), updated_at: now.toISOString() })
      .eq("id", account.id);
    if (error) console.error("[social] meta refresh status", error.code);
    return { ok: false, code };
  };

  const { data: tokenRow, error: tokenErr } = await admin
    .from("contributor_social_tokens")
    .select("token_ciphertext, provider_user_id")
    .eq("account_id", account.id)
    .maybeSingle();
  if (tokenErr) {
    console.error("[social] token read", tokenErr.code);
    return { ok: false, code: "store_failed" };
  }
  const token = openToken((tokenRow as { token_ciphertext?: string } | null)?.token_ciphertext, account.contributor_id, key);
  if (!token) return fail("token_missing");

  try {
    let record: AccountRecord;
    let items: MetaItem[];
    if (account.platform === "facebook") {
      const profile = await pageProfile(cfg, account.external_id, token, opts.fetcher);
      items = await pagePosts(cfg, account.external_id, token, opts.fetcher);
      record = {
        platform: "facebook", external_id: account.external_id, handle: null,
        display_name: profile.name ?? account.display_name, profile_url: profile.link, method: "oauth", verified: true,
      };
    } else if (account.platform === "instagram") {
      const profile = await instagramProfile(cfg, account.external_id, token, opts.fetcher);
      items = await instagramMedia(cfg, account.external_id, token, opts.fetcher);
      const handle = profile.username ? `@${profile.username}` : account.handle;
      record = {
        platform: "instagram", external_id: account.external_id, handle,
        display_name: handle ?? account.display_name, profile_url: profile.username ? instagramUrl(profile.username) : account.profile_url,
        method: "oauth", verified: true,
      };
    } else {
      return { ok: false, code: "not_found" };
    }
    return await store(admin, account.contributor_id, record, items.map(fromMeta), postsStatusLine(items.length), now);
  } catch (e) {
    const r = metaFail(e);
    if (r.ok || r.code === "store_failed") return r;
    return fail(r.code as MetaErrorCode);
  }
}

/**
 * Meta's data-deletion or deauthorize callback for one person: delete every Facebook and Instagram account they
 * connected (their posts and tokens go with them, on delete cascade) and any connection still waiting for them.
 * Returns how many accounts were removed.
 */
export async function deleteMetaUser(admin: Admin, providerUserId: string): Promise<{ ok: boolean; removed: number }> {
  const { data: tokens, error } = await admin
    .from("contributor_social_tokens")
    .select("account_id")
    .eq("provider_user_id", providerUserId);
  if (error) {
    console.error("[social] deletion lookup", error.code);
    return { ok: false, removed: 0 };
  }
  const ids = ((tokens ?? []) as { account_id: string }[]).map((t) => t.account_id);
  let removed = 0;
  if (ids.length) {
    const { error: delErr, count } = await admin
      .from("contributor_social_accounts")
      .delete({ count: "exact" })
      .in("id", ids)
      .in("platform", ["facebook", "instagram"]);
    if (delErr) {
      console.error("[social] deletion accounts", delErr.code);
      return { ok: false, removed: 0 };
    }
    removed = count ?? ids.length;
  }
  const { error: pendErr } = await admin.from("contributor_social_pending").delete().eq("provider_user_id", providerUserId);
  if (pendErr) {
    console.error("[social] deletion pending", pendErr.code);
    return { ok: false, removed };
  }
  return { ok: true, removed };
}

// ── TikTok (Login Kit + Display API), Phase 3 ─────────────────────────────────────────────────────────

/** What a failed TikTok read says on the owner's card. */
export const TIKTOK_FAILURE_STATUS: Record<TikTokErrorCode | "token_missing", string> = {
  token_invalid: "TikTok asks you to connect again (the permission was removed or has expired).",
  token_missing: "Connect again to keep this up to date.",
  permission: "TikTok did not give Citizens permission to read your videos. Connect again and allow it.",
  rate_limited: "TikTok is busy today. We will try again tomorrow.",
  unavailable: "TikTok could not be reached. We will try again tomorrow.",
};

const tiktokFail = (e: unknown): { ok: false; code: SyncFailure } => {
  if (e instanceof TikTokError) return { ok: false, code: e.code };
  console.error("[social] tiktok", e instanceof Error ? e.name : "error");
  return { ok: false, code: "unavailable" };
};

const tiktokRecord = (user: TikTokUser): AccountRecord => ({
  platform: "tiktok",
  external_id: user.openId,
  handle: `@${user.username}`,
  display_name: user.displayName,
  profile_url: tiktokProfileUrl(user.username),
  method: "oauth",
  verified: true,
});

/**
 * The owner came back from TikTok's login: read the account and its latest public videos, store it as verified (the
 * owner proved it is theirs by logging in) and keep both tokens sealed. Replaces any earlier TikTok connection.
 */
export async function connectTikTok(
  admin: Admin,
  key: Buffer,
  contributorId: string,
  tokens: TikTokTokens,
  opts: { fetcher?: Fetcher; now?: Date } = {},
): Promise<SyncResult> {
  const now = opts.now ?? new Date();
  let user: TikTokUser;
  let items: TikTokItem[];
  try {
    user = await userInfo(tokens.access, opts.fetcher);
    if (user.openId !== tokens.openId) return { ok: false, code: "unavailable" };
    items = await latestVideos(tokens.access, user.username, opts.fetcher);
  } catch (e) {
    return tiktokFail(e);
  }
  const result = await store(admin, contributorId, tiktokRecord(user), items.map(fromTikTok), videosStatusLine(items.length), now);
  if (!result.ok) return result;
  const sealed = sealToken(JSON.stringify(bundleOf(tokens)), contributorId, key);
  if (!(await storeToken(admin, result.account, sealed, tokens.openId, now, tokens.refreshExpiresAt))) return { ok: false, code: "store_failed" };
  return result;
}

/** Read and open one account's sealed TikTok tokens (null when missing or unreadable). */
export async function readTikTokTokens(admin: Admin, key: Buffer, account: Pick<AccountRow, "id" | "contributor_id">): Promise<TokenBundle | null | "error"> {
  const { data, error } = await admin.from("contributor_social_tokens").select("token_ciphertext").eq("account_id", account.id).maybeSingle();
  if (error) {
    console.error("[social] token read", error.code);
    return "error";
  }
  return readBundle(openToken((data as { token_ciphertext?: string } | null)?.token_ciphertext, account.contributor_id, key));
}

/**
 * The daily refresh of one TikTok account. The access token lasts about a day, so it is renewed first when it is
 * close to expiry (TikTok may hand back a new refresh token too: both are sealed again at once, before anything else
 * can fail). A failure leaves the last items and says why on the owner's card; a token TikTok no longer accepts marks
 * the account "needs attention" so the card offers Connect again. last_synced_at only moves on success.
 */
export async function refreshTikTok(
  admin: Admin,
  cfg: TikTokConfig,
  key: Buffer,
  account: Pick<AccountRow, "id" | "contributor_id" | "external_id">,
  opts: { fetcher?: Fetcher; now?: Date } = {},
): Promise<SyncResult> {
  const now = opts.now ?? new Date();
  const fail = async (code: TikTokErrorCode | "token_missing"): Promise<SyncResult> => {
    const attention = code === "token_invalid" || code === "token_missing" || code === "permission";
    const { error } = await admin
      .from("contributor_social_accounts")
      .update({ last_status: TIKTOK_FAILURE_STATUS[code], ...(attention ? { status: "needs_attention" } : {}), updated_at: now.toISOString() })
      .eq("id", account.id);
    if (error) console.error("[social] tiktok refresh status", error.code);
    return { ok: false, code };
  };

  const bundle = await readTikTokTokens(admin, key, account);
  if (bundle === "error") return { ok: false, code: "store_failed" };
  if (!bundle) return fail("token_missing");

  let access = bundle.a;
  try {
    if (Date.parse(bundle.ae) - now.getTime() < REFRESH_MARGIN_MS) {
      const fresh = await refreshTokens(cfg, bundle.r, opts.fetcher, now.getTime());
      if (fresh.openId !== account.external_id) return fail("token_invalid");
      const sealed = sealToken(JSON.stringify(bundleOf(fresh)), account.contributor_id, key);
      if (!(await storeToken(admin, account, sealed, fresh.openId, now, fresh.refreshExpiresAt))) return { ok: false, code: "store_failed" };
      access = fresh.access;
    }
    const user = await userInfo(access, opts.fetcher);
    if (user.openId !== account.external_id) return fail("token_invalid");
    const items = await latestVideos(access, user.username, opts.fetcher);
    return await store(admin, account.contributor_id, tiktokRecord(user), items.map(fromTikTok), videosStatusLine(items.length), now);
  } catch (e) {
    const r = tiktokFail(e);
    if (r.code === "store_failed") return r;
    return fail(r.code as TikTokErrorCode);
  }
}

/**
 * TikTok's authorization.removed webhook for one person: delete every TikTok account they connected (their cached
 * videos and sealed tokens go with them, on delete cascade). Returns how many accounts were removed.
 */
export async function deleteTikTokUser(admin: Admin, openId: string): Promise<{ ok: boolean; removed: number }> {
  const { data: tokens, error } = await admin.from("contributor_social_tokens").select("account_id").eq("provider_user_id", openId);
  if (error) {
    console.error("[social] tiktok deletion lookup", error.code);
    return { ok: false, removed: 0 };
  }
  const ids = ((tokens ?? []) as { account_id: string }[]).map((t) => t.account_id);
  if (!ids.length) return { ok: true, removed: 0 };
  const { error: delErr, count } = await admin
    .from("contributor_social_accounts")
    .delete({ count: "exact" })
    .in("id", ids)
    .eq("platform", "tiktok");
  if (delErr) {
    console.error("[social] tiktok deletion accounts", delErr.code);
    return { ok: false, removed: 0 };
  }
  return { ok: true, removed: count ?? ids.length };
}
