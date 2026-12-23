/**
 * GET /api/wear-window?r=brands | r=concepts | r=brand&slug=<slug>
 * ----------------------------------------------------------------
 * Explore's Wear tab shows Wear's brands and its community's concepts as picture tiles
 * (founder, 2026-12-23: "Build the picture tiles"). The browser first read Wear's public API
 * itself, which only works on 219.co.za: Wear's API sends no CORS headers, so a preview and
 * the phone app showed no tiles (founder, 2026-12-23: "I don't see Wear images integrated").
 *
 * This route reads the same three public, sign-in-free Wear reads on the server and passes
 * the JSON back from Connect's own origin. Only these three reads exist (a closed list), the
 * brand slug is checked, nothing of the visitor is sent to Wear (no cookies, no headers), and
 * the reads are cached for five minutes. The app still cleans every field it shows
 * (map-v2-explore.jsx: wearBrandsFrom, wearBrandPhoto, wearConceptsFrom, wearPhoto).
 */

import { NextResponse } from "next/server";
import { getClientIp } from "@/lib/v1Gate";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WEAR_API = "https://219.co.za/citizens/wear/api";
const SLUG = /^[a-z0-9-]{1,80}$/;
const CACHE_SECONDS = 300;

function wearPath(url: URL): string | null {
  const r = url.searchParams.get("r");
  if (r === "brands") return "/brands?limit=12";
  if (r === "concepts") return "/concepts?limit=12";
  if (r === "brand") {
    const slug = url.searchParams.get("slug") || "";
    return SLUG.test(slug) ? "/brands/" + slug : null;
  }
  return null;
}

export async function GET(request: Request) {
  const path = wearPath(new URL(request.url));
  if (!path) return NextResponse.json({ error: "Unknown read" }, { status: 400 });

  // The IP is the rate-limit key only; it is never stored or sent to Wear.
  const rl = await checkRateLimit(`wear-window:ip:${getClientIp(request)}`, RATE_LIMITS.read);
  if (!rl.success) return NextResponse.json({ error: "Too many requests" }, { status: 429 });

  try {
    const res = await fetch(WEAR_API + path, {
      headers: { Accept: "application/json" },
      next: { revalidate: CACHE_SECONDS },
    });
    if (!res.ok) return NextResponse.json({ error: "Wear did not answer" }, { status: 502 });
    const body: unknown = await res.json();
    return NextResponse.json(body, {
      status: 200,
      headers: { "Cache-Control": `public, max-age=60, s-maxage=${CACHE_SECONDS}` },
    });
  } catch (err) {
    console.error("[API wear-window GET]", err instanceof Error ? err.message : "unknown");
    return NextResponse.json({ error: "Wear did not answer" }, { status: 502 });
  }
}
