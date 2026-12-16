/**
 * Connected accounts, Phase 3: the pieces of the "Connect with TikTok" round trip that its routes share.
 *
 *   1. The owner presses Connect: POST /api/contributor/<slug>/social-accounts { platform: "tiktok", action: "start" }
 *      (owner only). The answer carries TikTok's login address with a SIGNED state { listing, user, nonce }, and sets
 *      the nonce in an httpOnly cookie on THIS browser (path: the callback only), exactly as metaFlow.ts does.
 *   2. TikTok sends the browser back to GET /api/social/tiktok/callback. The state must verify AND match this browser's
 *      cookie, and the person in the state must still manage the listing (stillManages, read with the service role:
 *      the callback is a top-level redirect and carries no sign-in token). Then the account is connected at once: a
 *      TikTok login is one account, so there is nothing to choose.
 *
 * TikTok is "Coming soon" until TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET and SOCIAL_TOKEN_KEY are all set
 * (docs/TIKTOK_SETUP.md).
 */

import type { createAdminClient } from "@/lib/supabase/admin";
import { siteBase, sitePrefix } from "@/lib/siteUrl";
import { socialTokenKey } from "@/lib/social/crypto";
import { tiktokConfig, type TikTokConfig } from "@/lib/social/tiktok";

type Admin = ReturnType<typeof createAdminClient>;

export const TIKTOK_NONCE_COOKIE = "cc_tiktok_nonce";
/** How long the owner has to finish TikTok's login. */
export const TIKTOK_STATE_TTL_MS = 10 * 60_000;

/** The signed state's payload. */
export type TikTokState = { k: "tiktok"; c: string; u: string; n: string };

/** The app's settings and the token key, or null when TikTok is not set up yet. */
export function tiktokReady(): { cfg: TikTokConfig; key: Buffer } | null {
  const cfg = tiktokConfig();
  const key = socialTokenKey();
  return cfg && key ? { cfg, key } : null;
}

/** The callback path, which is also the nonce cookie's path (the cookie goes nowhere else). */
export const tiktokCallbackPath = () => `${sitePrefix()}/api/social/tiktok/callback`;

/** The redirect URI given to TikTok. It must be registered, exactly, in the TikTok app's Login Kit settings. */
export const tiktokRedirectUri = (request?: Request) => `${siteBase(request)}/api/social/tiktok/callback`;

/** Where the browser lands after the callback: Dashboard › Profile, with what happened. */
export type TikTokOutcome = "tiktok" | "tiktok-scopes" | "tiktok-cancelled" | "tiktok-error";
export const tiktokReturnUrl = (outcome: TikTokOutcome, request?: Request) => `${siteBase(request)}/dashboard/profile?social=${outcome}`;

/**
 * Does this person still manage this listing? The same rule as checkDashboardAccess + canAdministerListing: the listing
 * is their own profile, or they hold an active owner membership, or they are an admin with an approved, unexpired,
 * unrevoked access grant.
 */
export async function stillManages(admin: Admin, contributorId: string, userId: string): Promise<boolean> {
  if (contributorId === userId) return true;
  const [{ data: membership }, { data: viewer }] = await Promise.all([
    admin
      .from("team_memberships")
      .select("role")
      .eq("contributor_id", contributorId)
      .eq("member_id", userId)
      .eq("status", "active")
      .maybeSingle(),
    admin.from("profiles").select("role").eq("id", userId).maybeSingle(),
  ]);
  if ((membership as { role?: string } | null)?.role === "owner") return true;
  if ((viewer as { role?: string } | null)?.role !== "admin") return false;
  const { data: grant } = await admin
    .from("contributor_access_requests")
    .select("id")
    .eq("contributor_id", contributorId)
    .eq("admin_id", userId)
    .eq("status", "approved")
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  return !!grant;
}
