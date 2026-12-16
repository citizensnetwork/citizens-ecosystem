/**
 * GET /api/social/meta/callback — where Facebook's login sends the owner back (Connected accounts, Phase 2).
 *
 * Checks, in order: Meta is set up; the state verifies (signed by Connect, not expired) and matches the nonce cookie
 * THIS browser got when the owner pressed Connect (lib/social/metaFlow.ts says why); then exchanges the code for a
 * long-lived token, reads who logged in and which Pages they manage, and keeps that for 15 minutes, the token sealed.
 * Nothing is connected here: the owner picks a Page on Dashboard › Profile, where ownership is checked again.
 *
 * Always answers with a redirect to Dashboard › Profile (?social=pick|none|cancelled|error). Never logs a code, a token
 * or who logged in; the nonce cookie is cleared on every answer.
 */

import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/v1Gate";
import { sealToken, verifySigned } from "@/lib/social/crypto";
import { exchangeCode, listPages, metaUserId, MetaError } from "@/lib/social/meta";
import {
  META_NONCE_COOKIE,
  META_PENDING_TTL_MS,
  UUID,
  metaCallbackPath,
  metaReady,
  metaRedirectUri,
  metaReturnUrl,
  type MetaOutcome,
  type MetaState,
  type PendingPage,
} from "@/lib/social/metaFlow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function back(request: NextRequest, outcome: MetaOutcome): NextResponse {
  const res = NextResponse.redirect(metaReturnUrl(outcome, request), 303);
  res.headers.set("Cache-Control", "no-store");
  // The address this answers carries Facebook's one-time code: do not hand it on as a referrer.
  res.headers.set("Referrer-Policy", "no-referrer");
  res.cookies.set(META_NONCE_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: metaCallbackPath(), maxAge: 0 });
  return res;
}

function sameNonce(cookie: string | undefined, want: unknown): boolean {
  if (typeof cookie !== "string" || typeof want !== "string" || !cookie || cookie.length > 64) return false;
  const a = Buffer.from(cookie);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: NextRequest) {
  const rl = await checkRateLimit(`social-meta-callback:${getClientIp(request)}`, RATE_LIMITS.auth);
  if (!rl.success) return back(request, "error");

  const ready = metaReady();
  if (!ready) return back(request, "error");
  const { cfg, key } = ready;

  const q = new URL(request.url).searchParams;
  const state = verifySigned<MetaState>(q.get("state"), key);
  if (!state || state.k !== "meta" || !UUID.test(String(state.c)) || !UUID.test(String(state.u))) return back(request, "error");
  if (!sameNonce(request.cookies.get(META_NONCE_COOKIE)?.value, state.n)) return back(request, "error");

  // The owner pressed Cancel (or did not allow): Facebook says so instead of sending a code.
  const code = q.get("code");
  if (q.get("error") || !code) return back(request, "cancelled");

  let token: string;
  let providerUserId: string;
  let pages: PendingPage[];
  try {
    ({ token } = await exchangeCode(cfg, code, metaRedirectUri(request)));
    providerUserId = await metaUserId(cfg, token);
    pages = (await listPages(cfg, token)).map((p) => ({ id: p.id, name: p.name, instagram: p.instagram?.username ?? null }));
  } catch (e) {
    console.error("[social-meta] callback", e instanceof MetaError ? e.code : "error");
    return back(request, "error");
  }
  if (!pages.length) return back(request, "none");

  const now = Date.now();
  const { error } = await createAdminClient()
    .from("contributor_social_pending")
    .upsert(
      {
        contributor_id: state.c,
        user_id: state.u,
        provider: "meta",
        provider_user_id: providerUserId,
        token_ciphertext: sealToken(token, state.c, key),
        pages: pages.slice(0, 50),
        // Both set on every write: the row's check is expires_at <= created_at + 15 minutes.
        created_at: new Date(now).toISOString(),
        expires_at: new Date(now + META_PENDING_TTL_MS).toISOString(),
      },
      { onConflict: "contributor_id,provider" },
    );
  if (error) {
    console.error("[social-meta] pending store", error.code);
    return back(request, "error");
  }
  return back(request, "pick");
}
