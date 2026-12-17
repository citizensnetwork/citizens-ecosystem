/**
 * GET /api/social/tiktok/callback — where TikTok's login sends the owner back (Connected accounts, Phase 3).
 *
 * Checks, in order: TikTok is set up; the state verifies (signed by Connect, not expired) and matches the nonce cookie
 * THIS browser got when the owner pressed Connect (lib/social/tiktokFlow.ts says why); the person in the state still
 * manages the listing; the owner allowed every permission Connect reads. Then exchanges the code for the account's
 * tokens and connects it (lib/social/accounts.ts connectTikTok), the tokens sealed.
 *
 * Always answers with a redirect to Dashboard › Profile (?social=tiktok|tiktok-scopes|tiktok-cancelled|tiktok-error). Never logs a
 * code, a token or who logged in; the nonce cookie is cleared on every answer.
 */

import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/v1Gate";
import { verifySigned } from "@/lib/social/crypto";
import { connectTikTok } from "@/lib/social/accounts";
import { UUID } from "@/lib/social/metaFlow";
import { exchangeCode, hasAllScopes, revokeToken, TikTokError } from "@/lib/social/tiktok";
import {
  TIKTOK_NONCE_COOKIE,
  stillManages,
  tiktokCallbackPath,
  tiktokReady,
  tiktokRedirectUri,
  tiktokReturnUrl,
  type TikTokOutcome,
  type TikTokState,
} from "@/lib/social/tiktokFlow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function back(request: NextRequest, outcome: TikTokOutcome): NextResponse {
  const res = NextResponse.redirect(tiktokReturnUrl(outcome, request), 303);
  res.headers.set("Cache-Control", "no-store");
  // The address this answers carries TikTok's one-time code: do not hand it on as a referrer.
  res.headers.set("Referrer-Policy", "no-referrer");
  res.cookies.set(TIKTOK_NONCE_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: tiktokCallbackPath(), maxAge: 0 });
  return res;
}

function sameNonce(cookie: string | undefined, want: unknown): boolean {
  if (typeof cookie !== "string" || typeof want !== "string" || !cookie || cookie.length > 64) return false;
  const a = Buffer.from(cookie);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: NextRequest) {
  const rl = await checkRateLimit(`social-tiktok-callback:${getClientIp(request)}`, RATE_LIMITS.auth);
  if (!rl.success) return back(request, "tiktok-error");

  const ready = tiktokReady();
  if (!ready) return back(request, "tiktok-error");
  const { cfg, key } = ready;

  const q = new URL(request.url).searchParams;
  const state = verifySigned<TikTokState>(q.get("state"), key);
  if (!state || state.k !== "tiktok" || !UUID.test(String(state.c)) || !UUID.test(String(state.u))) return back(request, "tiktok-error");
  if (!sameNonce(request.cookies.get(TIKTOK_NONCE_COOKIE)?.value, state.n)) return back(request, "tiktok-error");

  // The owner pressed Cancel (or did not allow): TikTok says so instead of sending a code.
  const code = q.get("code");
  if (q.get("error") || !code) return back(request, "tiktok-cancelled");

  const admin = createAdminClient();
  if (!(await stillManages(admin, state.c, state.u))) return back(request, "tiktok-error");

  let tokens;
  try {
    tokens = await exchangeCode(cfg, code, tiktokRedirectUri(request));
  } catch (e) {
    console.error("[social-tiktok] callback", e instanceof TikTokError ? e.code : "error");
    return back(request, "tiktok-error");
  }
  if (!hasAllScopes(tokens.scopes)) {
    // Keep nothing Connect cannot use: hand the partial permission straight back.
    await revokeToken(cfg, tokens.access);
    return back(request, "tiktok-scopes");
  }

  const result = await connectTikTok(admin, key, state.c, tokens);
  if (!result.ok) {
    console.error("[social-tiktok] connect", result.code);
    await revokeToken(cfg, tokens.access); // nothing was kept, so nothing should stay allowed
    return back(request, "tiktok-error");
  }
  return back(request, "tiktok");
}
