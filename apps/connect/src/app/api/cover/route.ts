/**
 * POST /api/cover
 *
 * Accepts multipart FormData with a single "file" field.
 * Authenticates the user server-side (cookie or Bearer), uploads the image,
 * then sets profiles.cover_photo_urls[0] to the new URL (creates the array
 * when empty; keeps later entries for Contributors who already have a set).
 *
 * Returns: { cover_url: string, cover_photo_urls: {url, caption}[] }
 */

import { getRouteAuth } from "@/lib/supabase/route";
import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { validateImageFile, safeImageExtension } from "@/lib/validation";

const MAX_COVER_BYTES = 15 * 1024 * 1024;

type CoverPhoto = { url: string; caption: string | null };

export async function POST(request: Request) {
  const { supabase, user } = await getRouteAuth(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = await checkRateLimit(`cover:${user.id}`, RATE_LIMITS.mutation);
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

  const validationError = validateImageFile(file);
  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 });
  }
  if (file.size > MAX_COVER_BYTES) {
    return NextResponse.json(
      { error: "Image must be smaller than 15 MB." },
      { status: 400 },
    );
  }

  const ext = safeImageExtension(file.name);
  const path = `${user.id}/covers/${Date.now()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const admin = createAdminClient();
  const { error: uploadError } = await admin.storage
    .from("event-images")
    .upload(path, buffer, {
      contentType: file.type,
      upsert: true,
    });

  if (uploadError) {
    console.error("[api/cover] storage upload error:", uploadError);
    return NextResponse.json(
      { error: "Storage upload failed. Please try again." },
      { status: 500 },
    );
  }

  const {
    data: { publicUrl },
  } = admin.storage.from("event-images").getPublicUrl(path);

  const { data: profile } = await supabase
    .from("profiles")
    .select("cover_photo_urls")
    .eq("id", user.id)
    .maybeSingle();

  const existing: CoverPhoto[] = Array.isArray(profile?.cover_photo_urls)
    ? (profile!.cover_photo_urls as CoverPhoto[])
    : [];
  const next: CoverPhoto[] = existing.length
    ? [{ url: publicUrl, caption: existing[0]?.caption ?? null }, ...existing.slice(1)]
    : [{ url: publicUrl, caption: null }];

  const { error: updateError } = await supabase
    .from("profiles")
    .update({ cover_photo_urls: next })
    .eq("id", user.id);

  if (updateError) {
    console.error("[api/cover] profile update error:", updateError);
    return NextResponse.json(
      { error: "Failed to save cover URL. Please try again." },
      { status: 500 },
    );
  }

  return NextResponse.json({ cover_url: publicUrl, cover_photo_urls: next });
}
