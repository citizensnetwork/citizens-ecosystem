/**
 * Connected accounts (migration 209): storing what was read, for the owner's route
 * (/api/contributor/[handle]/social-accounts) and the daily refresh (/api/cron/social-sync).
 *
 * Both tables are written ONLY here, with the service-role client, and only after the caller has
 * been checked (the listing's owner, or the cron secret). Nothing a client sends is stored: the
 * channel and its items always come from the YouTube Data API.
 *
 * Status lines shown on the owner's card are fixed phrases and numbers, never platform text.
 */

import type { createAdminClient } from "@/lib/supabase/admin";
import {
  YouTubeError,
  latestItems,
  resolveChannel,
  type YouTubeChannel,
  type YouTubeErrorCode,
  type YouTubeItem,
  type YouTubeRef,
} from "@/lib/social/youtube";

type Admin = ReturnType<typeof createAdminClient>;
type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

export const SOCIAL_PLATFORMS = ["youtube", "instagram", "facebook", "tiktok"] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

/** Columns of contributor_social_accounts that anyone may see (no secrets exist in the table). */
export const ACCOUNT_COLUMNS =
  "id, contributor_id, platform, external_id, handle, display_name, profile_url, method, verified, status, last_synced_at, last_status";
export const POST_COLUMNS = "external_id, kind, title, url, thumbnail_url, published_at, starts_at";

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
  external_id: string;
  kind: "video" | "live_upcoming" | "live_now" | "post";
  title: string;
  url: string;
  thumbnail_url: string | null;
  published_at: string | null;
  starts_at: string | null;
};

export type SyncFailure = YouTubeErrorCode | "store_failed";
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

function postRowsFor(accountId: string, contributorId: string, items: readonly YouTubeItem[], fetchedAt: string) {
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
    fetched_at: fetchedAt,
  }));
}

/** Write the channel and replace its cached items. The account row is upserted first, so a refresh never empties a listing. */
async function store(
  admin: Admin,
  contributorId: string,
  channel: YouTubeChannel,
  items: readonly YouTubeItem[],
  now: Date,
): Promise<SyncResult> {
  const at = now.toISOString();
  const { data: account, error: accountErr } = await admin
    .from("contributor_social_accounts")
    .upsert(
      {
        contributor_id: contributorId,
        platform: "youtube",
        external_id: channel.id,
        handle: channel.handle,
        display_name: channel.title,
        profile_url: channel.url,
        method: "public",
        verified: false,
        status: "active",
        last_synced_at: at,
        last_status: syncStatusLine(items),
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
    const { error } = await admin
      .from("contributor_social_posts")
      .upsert(postRowsFor(row.id, contributorId, items, at), { onConflict: "account_id,external_id" });
    if (error) {
      console.error("[social] posts upsert", error.code);
      return { ok: false, code: "store_failed" };
    }
  }
  // Drop what is no longer among the latest (or everything, for a channel with nothing public).
  // Video ids are [A-Za-z0-9_-]{11} (youtube.ts), so the list needs no quoting.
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
    return await store(admin, contributorId, channel, items, now);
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
  const { error } = await admin
    .from("contributor_social_accounts")
    .update({
      last_status: FAILURE_STATUS[result.code],
      ...(result.code === "not_found" ? { status: "needs_attention" } : {}),
      updated_at: now.toISOString(),
    })
    .eq("id", account.id);
  if (error) console.error("[social] refresh status", error.code);
  return result;
}

/** The public shape of a connected YouTube channel on a listing (v1 detail and the owner's card). */
export function publicYouTube(account: AccountRow | null | undefined, posts: readonly PostRow[]) {
  if (!account || account.platform !== "youtube") return null;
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
    })),
  };
}

/** Upcoming livestreams first (soonest), then live, then videos (newest). The same order the API produced. */
export function orderPosts(posts: readonly PostRow[]): PostRow[] {
  const rank: Record<PostRow["kind"], number> = { live_now: 0, live_upcoming: 1, video: 2, post: 3 };
  const t = (p: PostRow) => Date.parse((p.kind === "live_now" || p.kind === "live_upcoming" ? p.starts_at : p.published_at) ?? "") || 0;
  return [...posts].sort((a, b) => rank[a.kind] - rank[b.kind] || (rank[a.kind] <= 1 ? t(a) - t(b) : t(b) - t(a)));
}
