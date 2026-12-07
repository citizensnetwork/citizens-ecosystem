/**
 * GET /api/citizens/[handle]
 *
 * Public citizen profile by @handle (path has no @). Returns display-safe
 * fields only when the profile is discoverable, or when the caller is the
 * same person. Non-discoverable strangers get 404 (no private leak beyond
 * uniqueness of the handle itself).
 *
 * Moments (mig 188/207) and profile_video_url (mig 208) follow the same
 * audience as the profile itself — discoverable / self.
 *
 * Slice A step 3 — founder lock 2026-12-05; Moments + video — lock 2026-12-07.
 */

import { NextResponse } from "next/server";
import { getRouteAuth } from "@/lib/supabase/route";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HANDLE_RE = /^[a-z0-9_]{3,30}$/;
const MOMENTS_CAP = 5;

export async function GET(
  request: Request,
  context: { params: Promise<{ handle: string }> },
) {
  const { handle: raw } = await context.params;
  const handle = typeof raw === "string" ? raw.toLowerCase() : "";
  if (!HANDLE_RE.test(handle)) {
    return NextResponse.json({ error: "Invalid handle" }, { status: 400 });
  }

  const { supabase, user } = await getRouteAuth(request);

  const rl = await checkRateLimit(
    `citizen-profile:${user?.id || "anon"}:${handle}`,
    RATE_LIMITS.read,
  );
  if (!rl.success) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, full_name, avatar_url, bio, handle, discoverable, profile_video_url")
    .eq("handle", handle)
    .is("deleted_at", null)
    .maybeSingle();

  if (error) {
    console.error("[api/citizens/handle]", error);
    return NextResponse.json({ error: "Failed to fetch profile" }, { status: 500 });
  }
  if (!profile) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const isSelf = !!(user && user.id === profile.id);
  if (!profile.discoverable && !isSelf) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const now = new Date().toISOString();
  const { data: momentsRows, error: momentsError } = await supabase
    .from("moments")
    .select("id, body, image_url, created_at, expires_at")
    .eq("contributor_id", profile.id)
    .gt("expires_at", now)
    .order("created_at", { ascending: false })
    .limit(MOMENTS_CAP);

  if (momentsError) {
    console.error("[api/citizens/handle] moments", momentsError);
  }

  const video =
    typeof profile.profile_video_url === "string" && profile.profile_video_url
      ? profile.profile_video_url
      : null;

  return NextResponse.json({
    data: {
      id: profile.id,
      full_name: profile.full_name,
      avatar_url: profile.avatar_url,
      bio: profile.bio,
      handle: profile.handle,
      discoverable: profile.discoverable,
      profile_video_url: video,
      moments: momentsError ? [] : (momentsRows ?? []),
      is_self: isSelf,
    },
  });
}
