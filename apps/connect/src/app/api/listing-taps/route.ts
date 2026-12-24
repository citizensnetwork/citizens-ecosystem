/**
 * POST /api/listing-taps
 * ----------------------------------------------------------------
 * Body: { entity_type: "contributor" | "event" | "place"; entity_id: uuid;
 *         kind: "open" | "directions" | "website" | "email" | "social" | "updates"; platform?: "youtube" ... (social only) }
 *
 * Counts one tap on a listing (migration 225): that it was opened, that one of its links was used, or that its Updates were opened. It keeps the listing,
 * the kind and the day only: no person, no device, no address. Guests count too, so no sign-in is needed.
 *
 * public.listing_taps grants nobody an insert: this route is the only writer, through count_listing_tap(), which looks up the
 * listing's owner itself. Until the founder applies migration 225 the call fails; the route answers 503 and the app ignores
 * it (best effort, never in the way of the tap).
 */

import { NextResponse } from "next/server";
import { PLATFORM_RE, TAP_ENTITIES, TAP_KINDS } from "@/lib/listingTaps";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { getClientIp } from "@/lib/v1Gate";
import { isValidUUID } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === "string" && (list as readonly string[]).includes(v);

export async function POST(request: Request) {
  let body: { entity_type?: unknown; entity_id?: unknown; kind?: unknown; platform?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  const { entity_type, entity_id, kind } = body;
  if (!isOneOf(TAP_ENTITIES, entity_type)) {
    return NextResponse.json({ error: "Invalid entity_type" }, { status: 400 });
  }
  if (typeof entity_id !== "string" || !isValidUUID(entity_id)) {
    return NextResponse.json({ error: "Invalid entity_id" }, { status: 400 });
  }
  if (!isOneOf(TAP_KINDS, kind)) {
    return NextResponse.json({ error: "Invalid kind" }, { status: 400 });
  }
  const platform = kind === "social" ? body.platform : "";
  if (kind === "social" && (typeof platform !== "string" || !PLATFORM_RE.test(platform))) {
    return NextResponse.json({ error: "Invalid platform" }, { status: 400 });
  }

  // The address is the rate-limit key only; it is never stored.
  const rl = await checkRateLimit(`listing-taps:ip:${getClientIp(request)}`, RATE_LIMITS.mutation);
  if (!rl.success) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const { error } = await createAdminClient().rpc("count_listing_tap", {
      _entity_type: entity_type,
      _entity_id: entity_id,
      _kind: kind,
      _platform: platform,
    });
    if (error) {
      console.error("[API listing-taps POST]", error.code || error.message);
      return NextResponse.json({ error: "Not counted" }, { status: 503 });
    }
  } catch (err) {
    console.error("[API listing-taps POST]", err instanceof Error ? err.message : "unknown");
    return NextResponse.json({ error: "Not counted" }, { status: 503 });
  }
  return NextResponse.json({ success: true }, { status: 201 });
}
