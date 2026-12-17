/**
 * Connected accounts, Phase 2: the pieces of the "Connect with Facebook" round trip that its routes share.
 *
 *   1. The owner presses Connect: POST /api/contributor/<slug>/social-accounts { platform: "meta", action: "start" }
 *      (owner only). The answer carries Facebook's login address with a SIGNED state { listing, user, nonce }, and sets
 *      the nonce in an httpOnly cookie on THIS browser (path: the callback only).
 *   2. Facebook sends the browser back to GET /api/social/meta/callback. The state must verify AND match this browser's
 *      cookie, so a login address made by someone else (for their own listing) cannot bring another person's Pages to it.
 *   3. The callback stores the person's token SEALED in contributor_social_pending (15 minutes) with the list of their
 *      Pages, and sends them to Dashboard › Profile. Nothing is connected yet.
 *   4. The owner picks a Page: POST ... { platform: "facebook", page_id }, which re-checks ownership (and that it is the
 *      same person who logged in) and connects it.
 *
 * Meta is "Coming soon" until META_APP_ID, META_APP_SECRET and SOCIAL_TOKEN_KEY are all set (docs/META_SETUP.md).
 */

import { siteBase, sitePrefix } from "@/lib/siteUrl";
import { socialTokenKey } from "@/lib/social/crypto";
import { metaConfig, type MetaConfig } from "@/lib/social/meta";

export const META_NONCE_COOKIE = "cc_meta_nonce";
/** How long the owner has to finish Facebook's login. */
export const META_STATE_TTL_MS = 10 * 60_000;
/** How long the list of Pages waits for the owner's choice (migration 210 allows at most 15 minutes). */
export const META_PENDING_TTL_MS = 15 * 60_000;

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The signed state's payload. */
export type MetaState = { k: "meta"; c: string; u: string; n: string };

/** One Page as the owner's picker shows it (no token: that stays sealed in the pending row). */
export type PendingPage = { id: string; name: string; instagram: string | null };

/** The app's settings and the token key, or null when Meta is not set up yet. */
export function metaReady(): { cfg: MetaConfig; key: Buffer } | null {
  const cfg = metaConfig();
  const key = socialTokenKey();
  return cfg && key ? { cfg, key } : null;
}

/** The callback path, which is also the nonce cookie's path (the cookie goes nowhere else). */
export const metaCallbackPath = () => `${sitePrefix()}/api/social/meta/callback`;

/** The redirect URI given to Facebook. It must be listed, exactly, under "Valid OAuth Redirect URIs" in the Meta app. */
export const metaRedirectUri = (request?: Request) => `${siteBase(request)}/api/social/meta/callback`;

/** Where the browser lands after the callback: Dashboard › Profile, with what happened. */
export type MetaOutcome = "pick" | "none" | "cancelled" | "error";
export const metaReturnUrl = (outcome: MetaOutcome, request?: Request) => `${siteBase(request)}/dashboard/profile?social=${outcome}`;

/** A stored page list, read back defensively (it is only ever written by the callback, but jsonb is jsonb). */
export function readPendingPages(value: unknown): PendingPage[] {
  if (!Array.isArray(value)) return [];
  const out: PendingPage[] = [];
  for (const p of value.slice(0, 50)) {
    if (!p || typeof p !== "object") continue;
    const { id, name, instagram } = p as Record<string, unknown>;
    if (typeof id !== "string" || !/^\d{1,32}$/.test(id) || typeof name !== "string" || !name) continue;
    out.push({ id, name: name.slice(0, 200), instagram: typeof instagram === "string" && /^[A-Za-z0-9._]{1,30}$/.test(instagram) ? instagram : null });
  }
  return out;
}
