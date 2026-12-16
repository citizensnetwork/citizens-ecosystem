/**
 * POST /api/social/tiktok/webhook — TikTok's server-to-server events (Connected accounts, Phase 3).
 *
 * Only one event matters: authorization.removed (someone removed Citizens in their TikTok settings). Every delivery
 * must carry a TikTok-Signature that verifies against the raw body with the app's client secret and a recent
 * timestamp (lib/social/tiktok.ts verifyWebhook); anything else is refused (400) and touches nothing. For
 * authorization.removed we delete every TikTok account that person connected (cached videos and sealed tokens go with
 * it). Other events are acknowledged and ignored. Nothing is logged about the person.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/v1Gate";
import { deleteTikTokUser } from "@/lib/social/accounts";
import { tiktokConfig, verifyWebhook } from "@/lib/social/tiktok";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const rl = await checkRateLimit(`social-tiktok-webhook:${getClientIp(request)}`, RATE_LIMITS.mutation);
  if (!rl.success) return json({ error: "Too many requests" }, 429);
  const cfg = tiktokConfig();
  if (!cfg) return json({ error: "Not configured" }, 503);
  // TikTok's events are a few hundred bytes: refuse a large body before reading it.
  if (Number(request.headers.get("content-length") ?? 0) > 16_384) return json({ error: "Invalid request" }, 413);

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return json({ error: "Invalid request" }, 400);
  }
  const delivery = verifyWebhook(request.headers.get("tiktok-signature"), raw, cfg);
  if (!delivery) return json({ error: "Invalid request" }, 400);
  if (delivery.event !== "authorization.removed") return json({ ok: true });

  const result = await deleteTikTokUser(createAdminClient(), delivery.openId);
  if (!result.ok) return json({ error: "Please try again" }, 500);
  console.info("[social-tiktok] authorization.removed", { removed: result.removed });
  return json({ ok: true });
}
