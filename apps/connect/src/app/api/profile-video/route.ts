/**
 * POST /api/profile-video — upload or replace the signed-in person's intro video.
 * DELETE /api/profile-video — clear profiles.profile_video_url (does not delete storage bytes).
 *
 * Multipart FormData field "file" (mp4/webm/mov, ≤100 MB). Client enforces ≈60s;
 * server validates type/size. Audience of the URL follows public profile rules
 * (discoverable / self) — this route only writes the owner's own row.
 *
 * Founder lock 2026-12-07; column from migration 208.
 */

import { getRouteAuth } from "@/lib/supabase/route";
import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import {
  validateMediaFile,
  detectMediaKind,
  safeMediaExtension,
} from "@/lib/validation";

const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

export async function POST(request: Request) {
  const { supabase, user } = await getRouteAuth(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = await checkRateLimit(`profile-video:${user.id}`, RATE_LIMITS.heavy);
  if (!rl.success) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  let file: File | null = null;
  try {
    const form = await request.formData();
    file = form.get("file") as File | null;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  if (!file || file.size === 0) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }

  const kind = detectMediaKind(file);
  if (kind !== "video") {
    return NextResponse.json(
      { error: "Only MP4, WebM, or MOV video is allowed." },
      { status: 400 },
    );
  }
  const validationError = validateMediaFile(file);
  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 });
  }
  if (file.size > MAX_VIDEO_BYTES) {
    return NextResponse.json(
      { error: "Video must be smaller than 100 MB." },
      { status: 400 },
    );
  }

  const ext = safeMediaExtension(file.name, "video");
  const path = `${user.id}/profile-video/${Date.now()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const admin = createAdminClient();
  const { error: uploadError } = await admin.storage
    .from("event-images")
    .upload(path, buffer, {
      contentType: file.type,
      upsert: true,
    });

  if (uploadError) {
    console.error("[api/profile-video] storage upload error:", uploadError);
    return NextResponse.json(
      { error: "Storage upload failed. Please try again." },
      { status: 500 },
    );
  }

  const {
    data: { publicUrl },
  } = admin.storage.from("event-images").getPublicUrl(path);

  const { error: updateError } = await supabase
    .from("profiles")
    .update({ profile_video_url: publicUrl })
    .eq("id", user.id);

  if (updateError) {
    console.error("[api/profile-video] profile update error:", updateError);
    return NextResponse.json(
      { error: "Failed to save video URL. Please try again." },
      { status: 500 },
    );
  }

  return NextResponse.json({ profile_video_url: publicUrl });
}

export async function DELETE(request: Request) {
  const { supabase, user } = await getRouteAuth(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = await checkRateLimit(`profile-video-del:${user.id}`, RATE_LIMITS.mutation);
  if (!rl.success) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const { error } = await supabase
    .from("profiles")
    .update({ profile_video_url: null })
    .eq("id", user.id);

  if (error) {
    console.error("[api/profile-video] clear error:", error);
    return NextResponse.json(
      { error: "Failed to remove video. Please try again." },
      { status: 500 },
    );
  }

  return NextResponse.json({ profile_video_url: null });
}
