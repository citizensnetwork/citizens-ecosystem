/**
 * /api/contributor/[handle]/social-accounts — a listing's "Connected accounts" (migrations 209, 210; TikTok, Phase 3).
 *
 *   GET     anyone with dashboard access (owner, editor, viewer, admin with a grant): what is
 *           connected, its status line and latest items, and whether the caller may change it.
 *           The person who just logged in to Facebook also gets their Pages to choose from.
 *   POST    { platform: "youtube", input }  connect (or replace) the channel the pasted link names.
 *           { platform: "meta", action: "start" }  begin "Connect with Facebook" (lib/social/metaFlow.ts).
 *           { platform: "facebook", page_id }  connect the chosen Page and its linked Instagram account.
 *           { platform: "tiktok", action: "start" }  begin "Connect with TikTok" (lib/social/tiktokFlow.ts); TikTok's
 *           callback connects the account itself (there is nothing to choose).
 *   PATCH   { platform: "youtube", livestreams: boolean }  suggest upcoming livestreams as events.
 *           { platform, item, show_in_explore: boolean }  show or hide one item in the Explore pull-up (migration 213).
 *   DELETE  ?platform=youtube|facebook|instagram|tiktok  disconnect: the account, its items (and its token) go;
 *           a TikTok permission is also handed back to TikTok (best effort).
 *           ?platform=pending  drop the Pages still waiting for a choice.
 *
 * Changing anything is for the listing's OWNER (or an admin with an approved access grant):
 * founder decision 2026-12-16, because a connection speaks for the organisation. Editors see the
 * status. Organisers never handle a key: YouTube is read with Citizens' one server key
 * (YOUTUBE_API_KEY); without it the card says the feature is not available yet (503).
 *
 * Writes use the service-role client on purpose, after checkDashboardAccess: these tables have no
 * client write path, so what is stored always comes from YouTube, Meta or TikTok, never from the request.
 * Meta and TikTok tokens are only ever handled sealed (lib/social/crypto.ts) and never leave the server.
 * Livestream suggestions reuse Listing Automation: a `youtube` listing source, which needs the
 * owner's automatic-updates consent (level not 'off').
 */

import { NextRequest, NextResponse } from "next/server";
import { getRouteAuth } from "@/lib/supabase/route";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkDashboardAccess, type DashboardAccessResult } from "@/lib/dashboard/access";
import { canAdministerListing } from "@/lib/dashboard/permissions";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { parseYouTubeInput } from "@/lib/social/youtube";
import {
  ACCOUNT_COLUMNS,
  SHOWN_PLATFORMS,
  connectMetaPage,
  connectYouTube,
  missingExploreColumn,
  publicSocial,
  readPosts,
  readTikTokTokens,
  youtubeApiKey,
  type AccountRow,
  type ShownPlatform,
} from "@/lib/social/accounts";
import { nonce, openToken, signPayload } from "@/lib/social/crypto";
import { dialogUrl, listPages, MetaError } from "@/lib/social/meta";
import { authorizeUrl, revokeToken } from "@/lib/social/tiktok";
import { TIKTOK_NONCE_COOKIE, TIKTOK_STATE_TTL_MS, tiktokCallbackPath, tiktokReady, tiktokRedirectUri } from "@/lib/social/tiktokFlow";
import {
  META_NONCE_COOKIE,
  META_STATE_TTL_MS,
  metaCallbackPath,
  metaReady,
  metaRedirectUri,
  readPendingPages,
} from "@/lib/social/metaFlow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Connecting spends YouTube quota (3 to 4 units), so it is limited per listing as well as per person. */
const CONNECT_LIMIT = { limit: 10, windowMs: 3_600_000 };

type Granted = Extract<DashboardAccessResult, { hasAccess: true }>;
type Params = { params: Promise<{ handle: string }> };

const json = (body: unknown, status = 200, headers?: Record<string, string>) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

/** What a refused connect tells the owner. Fixed phrases; the card shows them as they are. */
const CONNECT_ERRORS: Record<string, { status: number; message: string }> = {
  not_found: { status: 422, message: "We could not find that YouTube channel. Paste the link of your channel or of one of your videos." },
  quota: { status: 503, message: "YouTube is busy right now. Please try again later today." },
  key_rejected: { status: 503, message: "YouTube is refusing Citizens' connection, so no channel can be connected at the moment. The problem is on our side, not with your channel." },
  unavailable: { status: 502, message: "YouTube could not be reached. Please try again in a minute." },
  store_failed: { status: 500, message: "Something went wrong while saving. Please try again." },
};

/** What a refused Facebook connection tells the owner. */
const META_ERRORS: Record<string, { status: number; message: string }> = {
  token_invalid: { status: 409, message: "Facebook's permission has expired. Press Connect with Facebook again." },
  token_missing: { status: 409, message: "Facebook's permission has expired. Press Connect with Facebook again." },
  permission: { status: 409, message: "Facebook did not give Citizens permission to read this Page. Connect again and allow it." },
  not_found: { status: 409, message: "Facebook no longer lists this Page for you. Connect again." },
  rate_limited: { status: 503, message: "Facebook is busy right now. Please try again later today." },
  unavailable: { status: 502, message: "Facebook could not be reached. Please try again in a minute." },
  store_failed: { status: 500, message: "Something went wrong while saving. Please try again." },
};
const PAGE_ID = /^\d{1,32}$/;
/** A platform item id: YouTube, Meta (digits and an underscore) and TikTok ids are all letters, digits, - and _. */
const ITEM_ID = /^[A-Za-z0-9_-]{1,128}$/;

async function authorise(request: NextRequest, handle: string, manage: boolean) {
  const access = await checkDashboardAccess(handle, request);
  if (!access.hasAccess) return { deny: json({ error: "Access denied" }, 403) } as const;
  if (manage && !canAdministerListing(access)) {
    return { deny: json({ error: "Only the listing's owner can change its connected accounts" }, 403) } as const;
  }
  const { user } = await getRouteAuth(request);
  if (!user) return { deny: json({ error: "Unauthorized" }, 401) } as const;
  return { access: access as Granted, userId: user.id } as const;
}

async function rateLimited(key: string, config: { limit: number; windowMs: number }) {
  const rl = await checkRateLimit(key, config);
  return rl.success ? null : json({ error: "Too many requests" }, 429, { "Retry-After": Math.ceil(rl.resetMs / 1000).toString() });
}

async function readBody(request: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The card's whole state, read with the service-role client (editors of a hidden listing still see it). */
async function cardState(admin: ReturnType<typeof createAdminClient>, contributorId: string, canManage: boolean, userId: string) {
  const [accountsRes, postsRes, sourcesRes, levelRes, pendingRes] = await Promise.all([
    admin.from("contributor_social_accounts").select(ACCOUNT_COLUMNS).eq("contributor_id", contributorId).in("platform", [...SHOWN_PLATFORMS]),
    readPosts(admin, contributorId, 12 * SHOWN_PLATFORMS.length),
    admin.from("listing_sources").select("id, enabled").eq("contributor_id", contributorId).eq("kind", "youtube"),
    // The consent level is private: only the people who may change the card learn whether it is on.
    canManage
      ? admin.from("contributors").select("auto_update_level").eq("id", contributorId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    // Pages waiting for a choice: only for the person who logged in to Facebook, and never the token.
    canManage
      ? admin
          .from("contributor_social_pending")
          .select("user_id, pages, expires_at")
          .eq("contributor_id", contributorId)
          .eq("provider", "meta")
          .gt("expires_at", new Date().toISOString())
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (accountsRes.error || postsRes.error || sourcesRes.error) return null;
  const accounts = (accountsRes.data ?? []) as AccountRow[];
  const social = publicSocial(accounts, (postsRes.data ?? []));
  const withStatus = (platform: ShownPlatform) => {
    const shown = social[platform];
    const account = accounts.find((a) => a.platform === platform);
    return shown && account ? { ...shown, status: account.status, last_status: account.last_status, last_synced_at: account.last_synced_at } : null;
  };
  const sources = (sourcesRes.data ?? []) as { id: string; enabled: boolean }[];
  const level = (levelRes.data as { auto_update_level?: string } | null)?.auto_update_level;
  const pending = pendingRes.data as { user_id?: string; pages?: unknown; expires_at?: string } | null;
  const youtube = withStatus("youtube");
  return {
    can_manage: canManage,
    configured: youtubeApiKey() !== null,
    youtube: youtube ? { ...youtube, livestreams: sources.some((s) => s.enabled) } : null,
    meta_configured: metaReady() !== null,
    facebook: withStatus("facebook"),
    instagram: withStatus("instagram"),
    tiktok_configured: tiktokReady() !== null,
    tiktok: withStatus("tiktok"),
    ...(canManage ? { automation_on: !!level && level !== "off" } : {}),
    ...(canManage && pending && pending.user_id === userId
      ? { meta_pending: { pages: readPendingPages(pending.pages), expires_at: pending.expires_at ?? null } }
      : {}),
  };
}

export async function GET(request: NextRequest, { params }: Params) {
  const { handle } = await params;
  const auth = await authorise(request, handle, false);
  if ("deny" in auth) return auth.deny;
  const state = await cardState(createAdminClient(), auth.access.contributorId, canAdministerListing(auth.access), auth.userId);
  return state ? json(state) : json({ error: "Failed to load connected accounts" }, 500);
}

export async function POST(request: NextRequest, { params }: Params) {
  const { handle } = await params;
  const auth = await authorise(request, handle, true);
  if ("deny" in auth) return auth.deny;
  const contributorId = auth.access.contributorId;

  const limited =
    (await rateLimited(`social-connect:${auth.userId}`, RATE_LIMITS.mutation)) ??
    (await rateLimited(`social-connect-listing:${contributorId}`, CONNECT_LIMIT));
  if (limited) return limited;

  const body = await readBody(request);
  if (!body) return json({ error: "Invalid request body" }, 400);
  if (body.platform === "meta" && body.action === "start") return startMeta(request, contributorId, auth.userId);
  if (body.platform === "facebook") return finishMeta(contributorId, auth.userId, body.page_id);
  if (body.platform === "tiktok" && body.action === "start") return startTikTok(request, contributorId, auth.userId);
  if (body.platform !== "youtube") return json({ error: "Invalid platform" }, 400);
  const ref = parseYouTubeInput(body.input);
  if (!ref) {
    return json({ error: "That does not look like a YouTube channel. Paste your channel's link, your @handle, or a link to one of your videos." }, 400);
  }
  const key = youtubeApiKey();
  if (!key) return json({ error: "Connecting YouTube is not available yet." }, 503);

  const admin = createAdminClient();
  const { data: before } = await admin
    .from("contributor_social_accounts")
    .select("profile_url")
    .eq("contributor_id", contributorId)
    .eq("platform", "youtube")
    .maybeSingle();

  const result = await connectYouTube(admin, contributorId, ref, key);
  if (!result.ok) {
    const e = CONNECT_ERRORS[result.code] ?? CONNECT_ERRORS.unavailable;
    return json({ error: e.message, code: result.code }, e.status);
  }

  // A different channel replaced the old one: its livestream source follows it.
  const oldUrl = (before as { profile_url?: string } | null)?.profile_url;
  if (oldUrl && oldUrl !== result.account.profile_url) {
    const { error } = await admin
      .from("listing_sources")
      .update({ url: result.account.profile_url, last_checked_at: null, last_status: null })
      .eq("contributor_id", contributorId)
      .eq("kind", "youtube")
      .eq("url", oldUrl);
    if (error) console.error("[social-accounts] source follow", error.code);
  }

  const state = await cardState(admin, contributorId, true, auth.userId);
  return state ? json(state, 201) : json({ error: "Connected, but the card could not be loaded. Refresh the page." }, 500);
}

/** Begin "Connect with Facebook": Facebook's login address, with a signed state bound to this browser by a cookie. */
function startMeta(request: NextRequest, contributorId: string, userId: string) {
  const ready = metaReady();
  if (!ready) return json({ error: "Connecting Facebook and Instagram is not available yet." }, 503);
  const n = nonce();
  const state = signPayload({ k: "meta", c: contributorId, u: userId, n, exp: Date.now() + META_STATE_TTL_MS }, ready.key);
  const res = json({ url: dialogUrl(ready.cfg, metaRedirectUri(request), state) });
  res.cookies.set(META_NONCE_COOKIE, n, {
    httpOnly: true,
    secure: true,
    sameSite: "lax", // sent on Facebook's top-level redirect back, never on a cross-site sub-request
    path: metaCallbackPath(),
    maxAge: META_STATE_TTL_MS / 1000,
  });
  return res;
}

/** Begin "Connect with TikTok": TikTok's login address, with a signed state bound to this browser by a cookie. */
function startTikTok(request: NextRequest, contributorId: string, userId: string) {
  const ready = tiktokReady();
  if (!ready) return json({ error: "Connecting TikTok is not available yet." }, 503);
  const n = nonce();
  const state = signPayload({ k: "tiktok", c: contributorId, u: userId, n, exp: Date.now() + TIKTOK_STATE_TTL_MS }, ready.key);
  const res = json({ url: authorizeUrl(ready.cfg, tiktokRedirectUri(request), state) });
  res.cookies.set(TIKTOK_NONCE_COOKIE, n, {
    httpOnly: true,
    secure: true,
    sameSite: "lax", // sent on TikTok's top-level redirect back, never on a cross-site sub-request
    path: tiktokCallbackPath(),
    maxAge: TIKTOK_STATE_TTL_MS / 1000,
  });
  return res;
}

/**
 * Connect the Page the owner picked. Only the person who logged in to Facebook may pick (the Pages are theirs), only
 * among the Pages Facebook listed, and the Page is read again with their token, so nothing comes from the request but an id.
 */
async function finishMeta(contributorId: string, userId: string, pageId: unknown) {
  if (typeof pageId !== "string" || !PAGE_ID.test(pageId)) return json({ error: "Choose one of your Pages." }, 400);
  const ready = metaReady();
  if (!ready) return json({ error: "Connecting Facebook and Instagram is not available yet." }, 503);
  const admin = createAdminClient();
  const { data: pendingRow, error } = await admin
    .from("contributor_social_pending")
    .select("user_id, provider_user_id, token_ciphertext, pages, expires_at")
    .eq("contributor_id", contributorId)
    .eq("provider", "meta")
    .maybeSingle();
  if (error) return json({ error: "Something went wrong. Please try again." }, 500);
  const pending = pendingRow as { user_id: string; provider_user_id: string; token_ciphertext: string; pages: unknown; expires_at: string } | null;
  const expired = !pending || pending.user_id !== userId || !(Date.parse(pending.expires_at) > Date.now());
  if (expired) return json({ error: "That choice has expired. Press Connect with Facebook again.", code: "pending_missing" }, 409);
  if (!readPendingPages(pending.pages).some((p) => p.id === pageId)) return json({ error: "Choose one of your Pages." }, 400);

  const token = openToken(pending.token_ciphertext, contributorId, ready.key);
  if (!token) return json({ error: META_ERRORS.token_missing.message, code: "token_missing" }, 409);
  let page;
  try {
    page = (await listPages(ready.cfg, token)).find((p) => p.id === pageId);
  } catch (e) {
    const code = e instanceof MetaError ? e.code : "unavailable";
    const m = META_ERRORS[code] ?? META_ERRORS.unavailable;
    return json({ error: m.message, code }, m.status);
  }
  if (!page) return json({ error: META_ERRORS.not_found.message, code: "not_found" }, 409);

  const result = await connectMetaPage(admin, ready.cfg, ready.key, contributorId, page, pending.provider_user_id);
  if (!result.ok) {
    const m = META_ERRORS[result.code] ?? META_ERRORS.unavailable;
    return json({ error: m.message, code: result.code }, m.status);
  }
  const { error: dropErr } = await admin.from("contributor_social_pending").delete().eq("contributor_id", contributorId).eq("provider", "meta");
  if (dropErr) console.error("[social-accounts] pending drop", dropErr.code);

  const state = await cardState(admin, contributorId, true, userId);
  return state ? json(state, 201) : json({ error: "Connected, but the card could not be loaded. Refresh the page." }, 500);
}

export async function PATCH(request: NextRequest, { params }: Params) {
  const { handle } = await params;
  const auth = await authorise(request, handle, true);
  if ("deny" in auth) return auth.deny;
  const contributorId = auth.access.contributorId;
  const limited = await rateLimited(`social-connect:${auth.userId}`, RATE_LIMITS.mutation);
  if (limited) return limited;

  const body = await readBody(request);
  if (body && typeof body.show_in_explore === "boolean") return setShowInExplore(auth.access.contributorId, auth.userId, body);
  if (!body || body.platform !== "youtube" || typeof body.livestreams !== "boolean") {
    return json({ error: "Invalid request body" }, 400);
  }

  const admin = createAdminClient();
  if (!body.livestreams) {
    const { error } = await admin.from("listing_sources").update({ enabled: false }).eq("contributor_id", contributorId).eq("kind", "youtube");
    if (error) return json({ error: "Failed to save" }, 500);
  } else {
    const [{ data: account }, { data: profile }] = await Promise.all([
      admin.from("contributor_social_accounts").select("profile_url").eq("contributor_id", contributorId).eq("platform", "youtube").maybeSingle(),
      admin.from("contributors").select("auto_update_level").eq("id", contributorId).maybeSingle(),
    ]);
    const url = (account as { profile_url?: string } | null)?.profile_url;
    if (!url) return json({ error: "Connect your YouTube channel first." }, 409);
    const level = (profile as { auto_update_level?: string } | null)?.auto_update_level;
    // Consent first (migration 181): automation cannot run for a listing whose owner has not switched it on.
    if (!level || level === "off") {
      return json({ error: "Turn on Automatic updates first (further down this page).", code: "automation_off" }, 409);
    }
    const { error } = await admin
      .from("listing_sources")
      .upsert({ contributor_id: contributorId, kind: "youtube", url, enabled: true }, { onConflict: "contributor_id,kind,url" });
    if (error) {
      // trg_listing_sources_cap (migration 181): at most 12 sources per listing.
      if (error.message?.includes("too_many_sources")) {
        return json({ error: "This listing already has the most sources it can have. Remove one under Automatic updates first." }, 409);
      }
      return json({ error: "Failed to save" }, 500);
    }
  }
  const state = await cardState(admin, contributorId, true, auth.userId);
  return state ? json(state) : json({ error: "Saved, but the card could not be loaded. Refresh the page." }, 500);
}

/**
 * { platform, item, show_in_explore }: the owner chooses whether one cached item shows in the Explore pull-up (migration 213).
 * The row is found by this listing's own account and the item's platform id, so a request can only ever change an item of the
 * listing the caller owns; the flag is the only thing written.
 */
async function setShowInExplore(contributorId: string, userId: string, body: Record<string, unknown>) {
  const platform = SHOWN_PLATFORMS.find((p) => p === body.platform);
  const item = typeof body.item === "string" ? body.item : "";
  if (!platform || !ITEM_ID.test(item)) return json({ error: "Invalid request body" }, 400);

  const admin = createAdminClient();
  const { data: account, error: accountErr } = await admin
    .from("contributor_social_accounts")
    .select("id")
    .eq("contributor_id", contributorId)
    .eq("platform", platform)
    .maybeSingle();
  if (accountErr) return json({ error: "Failed to save" }, 500);
  if (!account) return json({ error: "That account is not connected." }, 404);

  const { data, error } = await admin
    .from("contributor_social_posts")
    .update({ show_in_explore: body.show_in_explore })
    .eq("account_id", (account as { id: string }).id)
    .eq("contributor_id", contributorId)
    .eq("external_id", item)
    .select("external_id");
  if (error) {
    if (missingExploreColumn(error)) return json({ error: "Choosing what shows on the map is not available yet." }, 503);
    return json({ error: "Failed to save" }, 500);
  }
  if (!data || data.length === 0) return json({ error: "That item is no longer among the latest. Refresh the page." }, 404);

  const state = await cardState(admin, contributorId, true, userId);
  return state ? json(state) : json({ error: "Saved, but the card could not be loaded. Refresh the page." }, 500);
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const { handle } = await params;
  const auth = await authorise(request, handle, true);
  if ("deny" in auth) return auth.deny;
  const contributorId = auth.access.contributorId;
  const platform = new URL(request.url).searchParams.get("platform");
  if (platform !== "youtube" && platform !== "facebook" && platform !== "instagram" && platform !== "tiktok" && platform !== "pending") {
    return json({ error: "Invalid platform" }, 400);
  }
  const limited = await rateLimited(`social-connect:${auth.userId}`, RATE_LIMITS.mutation);
  if (limited) return limited;

  const admin = createAdminClient();
  if (platform === "pending") {
    const { error } = await admin.from("contributor_social_pending").delete().eq("contributor_id", contributorId).eq("provider", "meta");
    if (error) return json({ error: "Failed to cancel" }, 500);
  } else {
    if (platform === "youtube") {
      const { data: account } = await admin
        .from("contributor_social_accounts")
        .select("profile_url")
        .eq("contributor_id", contributorId)
        .eq("platform", "youtube")
        .maybeSingle();
      // Livestream suggestions stop with the connection: its own source goes, any other YouTube source is switched off.
      const url = (account as { profile_url?: string } | null)?.profile_url;
      if (url) await admin.from("listing_sources").delete().eq("contributor_id", contributorId).eq("kind", "youtube").eq("url", url);
      await admin.from("listing_sources").update({ enabled: false }).eq("contributor_id", contributorId).eq("kind", "youtube");
    }
    if (platform === "tiktok") await handBackTikTok(admin, contributorId);
    // The posts (and a Meta or TikTok account's sealed token) go with it: on delete cascade.
    const { error } = await admin.from("contributor_social_accounts").delete().eq("contributor_id", contributorId).eq("platform", platform);
    if (error) return json({ error: "Failed to disconnect" }, 500);
  }
  const state = await cardState(admin, contributorId, true, auth.userId);
  return state ? json(state) : json({ error: "Done, but the card could not be loaded. Refresh the page." }, 500);
}

/** Tell TikTok Citizens no longer holds this listing's permission. Best effort: the disconnect goes ahead regardless. */
async function handBackTikTok(admin: ReturnType<typeof createAdminClient>, contributorId: string) {
  const ready = tiktokReady();
  if (!ready) return;
  const { data: account } = await admin
    .from("contributor_social_accounts")
    .select("id, contributor_id")
    .eq("contributor_id", contributorId)
    .eq("platform", "tiktok")
    .maybeSingle();
  if (!account) return;
  const tokens = await readTikTokTokens(admin, ready.key, account as { id: string; contributor_id: string });
  if (tokens && tokens !== "error") await revokeToken(ready.cfg, tokens.a);
}
