/**
 * GET /api/v1/moments/live
 * ----------------------------------------------------------------
 * Cheap public set of live Moments for approved Contributors (migration 219/220).
 * Returns only ids — no bodies, no view counts — so the client can draw an
 * unread gold ring (D19 superseded 2026-12-17). Optional about_place_id /
 * about_event_id (mig 220) narrows the ring to that listing pin.
 *
 * Response: { data: { moments: [{ id, contributor_id, about_place_id, about_event_id }] }, meta }
 * Cache-Control s-maxage=60. Rate-limited via gateV1.
 */

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { gateV1 } from "@/lib/v1Gate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Cap so one call cannot return an unbounded list. */
const LIVE_CAP = 500;

type MomentRow = {
  id: string;
  contributor_id: string;
  about_place_id: string | null;
  about_event_id: string | null;
};
type ProfileRow = { id: string };

export async function GET(request: Request) {
  const gate = await gateV1(request, { bucket: "v1-moments-live" });
  if (gate.deny) return gate.deny;

  const supabase = await createClient();
  const now = new Date().toISOString();
  const empty = NextResponse.json(
    { data: { moments: [] }, meta: { generated_at: new Date().toISOString() } },
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } },
  );

  const liveRes = await supabase
    .from("moments")
    .select("id, contributor_id, about_place_id, about_event_id")
    .gt("expires_at", now)
    .order("created_at", { ascending: false })
    .limit(LIVE_CAP);

  if (liveRes.error) {
    console.error("[api/v1/moments/live] moments", liveRes.error);
    return empty;
  }

  const rows = (liveRes.data ?? []) as MomentRow[];
  if (!rows.length) return empty;

  const contributorIds = [...new Set(rows.map((r) => r.contributor_id))];
  // Citizens may post notes (mig 207) but never get a ring — only approved Contributors.
  const profilesRes = await supabase
    .from("profiles")
    .select("id")
    .in("id", contributorIds)
    .eq("role", "contributor")
    .eq("contributor_status", "approved")
    .eq("contributor_hidden", false)
    .is("deleted_at", null);

  if (profilesRes.error) {
    console.error("[api/v1/moments/live] profiles", profilesRes.error);
    return empty;
  }

  const allowed = new Set(((profilesRes.data ?? []) as ProfileRow[]).map((p) => p.id));
  const moments = rows
    .filter((r) => allowed.has(r.contributor_id))
    .map((r) => ({
      id: r.id,
      contributor_id: r.contributor_id,
      about_place_id: r.about_place_id || null,
      about_event_id: r.about_event_id || null,
    }));

  return NextResponse.json(
    {
      data: { moments },
      meta: { generated_at: new Date().toISOString() },
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
      },
    },
  );
}
