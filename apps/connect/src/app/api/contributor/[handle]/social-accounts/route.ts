/**
 * /api/contributor/[handle]/social-accounts — a listing's "Connected accounts" (migration 209).
 *
 *   GET     anyone with dashboard access (owner, editor, viewer, admin with a grant): what is
 *           connected, its status line and latest items, and whether the caller may change it.
 *   POST    { platform: "youtube", input }  connect (or replace) the channel the pasted link names.
 *   PATCH   { platform: "youtube", livestreams: boolean }  suggest upcoming livestreams as events.
 *   DELETE  ?platform=youtube  disconnect: the channel and its cached items are removed.
 *
 * Changing anything is for the listing's OWNER (or an admin with an approved access grant):
 * founder decision 2026-12-16, because a connection speaks for the organisation. Editors see the
 * status. Organisers never handle a key: YouTube is read with Citizens' one server key
 * (YOUTUBE_API_KEY); without it the card says the feature is not available yet (503).
 *
 * Writes use the service-role client on purpose, after checkDashboardAccess: both tables have no
 * client write path, so what is stored always comes from YouTube, never from the request.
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
  POST_COLUMNS,
  connectYouTube,
  orderPosts,
  publicYouTube,
  youtubeApiKey,
  type AccountRow,
  type PostRow,
} from "@/lib/social/accounts";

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
  key_rejected: { status: 503, message: "Connecting YouTube is not available right now. Please try again later." },
  unavailable: { status: 502, message: "YouTube could not be reached. Please try again in a minute." },
  store_failed: { status: 500, message: "Something went wrong while saving. Please try again." },
};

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
async function cardState(admin: ReturnType<typeof createAdminClient>, contributorId: string, canManage: boolean) {
  const [accountRes, postsRes, sourcesRes, levelRes] = await Promise.all([
    admin.from("contributor_social_accounts").select(ACCOUNT_COLUMNS).eq("contributor_id", contributorId).eq("platform", "youtube").maybeSingle(),
    admin.from("contributor_social_posts").select(POST_COLUMNS).eq("contributor_id", contributorId).limit(20),
    admin.from("listing_sources").select("id, enabled").eq("contributor_id", contributorId).eq("kind", "youtube"),
    // The consent level is private: only the people who may change the card learn whether it is on.
    canManage
      ? admin.from("profiles").select("auto_update_level").eq("id", contributorId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (accountRes.error || postsRes.error || sourcesRes.error) return null;
  const account = (accountRes.data as AccountRow | null) ?? null;
  const youtube = publicYouTube(account, orderPosts((postsRes.data ?? []) as PostRow[]));
  const sources = (sourcesRes.data ?? []) as { id: string; enabled: boolean }[];
  const level = (levelRes.data as { auto_update_level?: string } | null)?.auto_update_level;
  return {
    can_manage: canManage,
    configured: youtubeApiKey() !== null,
    youtube: youtube && account
      ? {
          ...youtube,
          status: account.status,
          last_status: account.last_status,
          last_synced_at: account.last_synced_at,
          livestreams: sources.some((s) => s.enabled),
        }
      : null,
    ...(canManage ? { automation_on: !!level && level !== "off" } : {}),
  };
}

export async function GET(request: NextRequest, { params }: Params) {
  const { handle } = await params;
  const auth = await authorise(request, handle, false);
  if ("deny" in auth) return auth.deny;
  const state = await cardState(createAdminClient(), auth.access.contributorId, canAdministerListing(auth.access));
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
  if (body.platform !== "youtube") return json({ error: "Only YouTube can be connected so far" }, 400);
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

  const state = await cardState(admin, contributorId, true);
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
      admin.from("profiles").select("auto_update_level").eq("id", contributorId).maybeSingle(),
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
  const state = await cardState(admin, contributorId, true);
  return state ? json(state) : json({ error: "Saved, but the card could not be loaded. Refresh the page." }, 500);
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const { handle } = await params;
  const auth = await authorise(request, handle, true);
  if ("deny" in auth) return auth.deny;
  const contributorId = auth.access.contributorId;
  if (new URL(request.url).searchParams.get("platform") !== "youtube") return json({ error: "Invalid platform" }, 400);
  const limited = await rateLimited(`social-connect:${auth.userId}`, RATE_LIMITS.mutation);
  if (limited) return limited;

  const admin = createAdminClient();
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

  // The posts go with it (on delete cascade).
  const { error } = await admin.from("contributor_social_accounts").delete().eq("contributor_id", contributorId).eq("platform", "youtube");
  if (error) return json({ error: "Failed to disconnect" }, 500);
  const state = await cardState(admin, contributorId, true);
  return json(state ?? { can_manage: true, configured: youtubeApiKey() !== null, youtube: null });
}
