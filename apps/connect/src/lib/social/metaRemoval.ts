/**
 * Meta's two server-to-server callbacks (Connected accounts, Phase 2), both required by Meta for an app that uses
 * Facebook Login:
 *
 *   POST /api/social/meta/deauthorize   someone removed Citizens in their Facebook settings.
 *   POST /api/social/meta/data-deletion someone asked Meta to have Citizens delete their data.
 *
 * Both send a form field `signed_request`, signed with the app secret; anything that does not verify is refused (400)
 * and touches nothing. Either way we delete every Facebook and Instagram account that person connected (their cached
 * posts and sealed tokens go with them) and any Pages still waiting for a choice. The data-deletion answer is the
 * { url, confirmation_code } Meta asks for; the url is the public status page (/data-deletion). Nothing is logged about
 * the person.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/v1Gate";
import { siteBase } from "@/lib/siteUrl";
import { deleteMetaUser } from "@/lib/social/accounts";
import { nonce } from "@/lib/social/crypto";
import { metaConfig, parseSignedRequest } from "@/lib/social/meta";

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function handleMetaRemoval(request: Request, kind: "deauthorize" | "data-deletion"): Promise<NextResponse> {
  const rl = await checkRateLimit(`social-meta-${kind}:${getClientIp(request)}`, RATE_LIMITS.mutation);
  if (!rl.success) return json({ error: "Too many requests" }, 429);
  const cfg = metaConfig();
  if (!cfg) return json({ error: "Not configured" }, 503);

  let signed: unknown = null;
  try {
    signed = (await request.formData()).get("signed_request");
  } catch {
    return json({ error: "Invalid request" }, 400);
  }
  const who = parseSignedRequest(signed, cfg.appSecret);
  if (!who) return json({ error: "Invalid request" }, 400);

  const result = await deleteMetaUser(createAdminClient(), who.userId);
  if (!result.ok) return json({ error: "Please try again" }, 500);
  console.info(`[social-meta] ${kind}`, { removed: result.removed });

  if (kind === "deauthorize") return json({ ok: true });
  const code = nonce(9);
  return json({ url: `${siteBase(request)}/data-deletion?code=${code}`, confirmation_code: code });
}
