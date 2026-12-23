/**
 * POST /api/app-interest
 * ----------------------------------------------------------------
 * Body: { app: "connect" | "wear" | "learn" | "impact" | "move"; kind: "tab" | "want" }
 *
 * Counts interest on Explore's app hero (migration 224, founder 2026-12-23): a tab chosen
 * (the app sends it once per visit) or "I would use this" on a Coming app's card (once per
 * device). It keeps the app, the kind and the time only: no user id, no address, nothing
 * that points to a person. Guests count too, so no sign-in is needed.
 *
 * The table grants anon and authenticated no insert, so this route is its only writer: it
 * checks the two closed lists, rate-limits by client IP, then inserts with the service-role
 * client. Until the founder applies migration 224 the insert fails; the route answers 503
 * and the app ignores it (best effort, never blocks a tab).
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getClientIp } from "@/lib/v1Gate";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const APP_INTEREST_APPS = ["connect", "wear", "learn", "impact", "move"] as const;
const APP_INTEREST_KINDS = ["tab", "want"] as const;

const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === "string" && (list as readonly string[]).includes(v);

export async function POST(request: Request) {
  let body: { app?: unknown; kind?: unknown };
  try {
    body = (await request.json()) as { app?: unknown; kind?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  const { app, kind } = body;
  if (!isOneOf(APP_INTEREST_APPS, app)) {
    return NextResponse.json({ error: "Invalid app" }, { status: 400 });
  }
  if (!isOneOf(APP_INTEREST_KINDS, kind)) {
    return NextResponse.json({ error: "Invalid kind" }, { status: 400 });
  }

  // The IP is the rate-limit key only; it is never stored.
  const rl = await checkRateLimit(`app-interest:ip:${getClientIp(request)}`, RATE_LIMITS.mutation);
  if (!rl.success) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const { error } = await createAdminClient().from("app_interest").insert({ app, kind });
    if (error) {
      console.error("[API app-interest POST]", error.code || error.message);
      return NextResponse.json({ error: "Not counted" }, { status: 503 });
    }
  } catch (err) {
    console.error("[API app-interest POST]", err instanceof Error ? err.message : "unknown");
    return NextResponse.json({ error: "Not counted" }, { status: 503 });
  }

  return NextResponse.json({ success: true }, { status: 201 });
}
