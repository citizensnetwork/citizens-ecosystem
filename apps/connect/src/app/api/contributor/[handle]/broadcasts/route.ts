import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getRouteAuth } from "@/lib/supabase/route";
import { checkDashboardAccess } from "@/lib/dashboard/access";
import { canAdministerListing } from "@/lib/dashboard/permissions";
import { recordContributorMutation } from "@/lib/dashboard/activity";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { isValidUUID } from "@/lib/validation";
import { UPDATE_MAX } from "@/lib/eventUpdates";
import { tellPeople } from "@/lib/notifications/broadcastFanOut";


/**
 * GET /api/contributor/[handle]/broadcasts?entity_type=event|place&entity_id=uuid
 */
export async function GET(
  request: NextRequest
) {
  const { searchParams } = new URL(request.url);
  const entityType = searchParams.get("entity_type");
  const entityId = searchParams.get("entity_id");

  if (!entityType || !["event", "place"].includes(entityType)) {
    return NextResponse.json({ error: "entity_type must be event or place" }, { status: 400 });
  }
  if (!entityId || !isValidUUID(entityId)) {
    return NextResponse.json({ error: "Invalid entity_id" }, { status: 400 });
  }

  const supabase = await createClient();

  // Public read: anyone can view non-deleted broadcasts
  const { data, error } = await supabase
    .from("broadcast_messages")
    .select("id, body, created_at")
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json({ error: "Failed to fetch broadcasts" }, { status: 500 });
  }

  return NextResponse.json({ broadcasts: data ?? [] });
}

/**
 * POST /api/contributor/[handle]/broadcasts — send a broadcast.
 * Requires dashboard access (owner or admin with active session).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ handle: string }> }
) {
  const { handle } = await params;

  const access = await checkDashboardAccess(handle, request);
  if (!access.hasAccess || !canAdministerListing(access)) {
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }

  const { contributorId } = access;

  const { supabase, user } = await getRouteAuth(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const rl = await checkRateLimit(`broadcasts:send:${user.id}`, RATE_LIMITS.mutation);
  if (!rl.success) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const raw = body as Record<string, unknown>;
  const entityType = raw.entity_type as string;
  const entityId = raw.entity_id as string;
  const text = typeof raw.body === "string"
    ? raw.body.replace(/[\x00-\x1F\x7F]/g, " ").replace(/[\u202A-\u202E\u2066-\u2069]/g, "").trim().slice(0, UPDATE_MAX)
    : "";

  if (!["event", "place"].includes(entityType)) {
    return NextResponse.json({ error: "Invalid entity_type" }, { status: 400 });
  }
  if (!isValidUUID(entityId)) {
    return NextResponse.json({ error: "Invalid entity_id" }, { status: 400 });
  }
  if (text.length < 1) {
    return NextResponse.json({ error: "Broadcast body required" }, { status: 400 });
  }

  // Verify ownership of the entity
  if (entityType === "event") {
    const { data: event } = await supabase
      .from("events")
      .select("contributor_id")
      .eq("id", entityId)
      .maybeSingle<{ contributor_id: string | null }>();
    if (!event || event.contributor_id !== contributorId) {
      return NextResponse.json({ error: "Entity not owned by this contributor" }, { status: 403 });
    }
  } else {
    const { data: place } = await supabase
      .from("places")
      .select("contributor_id")
      .eq("id", entityId)
      .maybeSingle<{ contributor_id: string | null }>();
    if (!place || place.contributor_id !== contributorId) {
      return NextResponse.json({ error: "Entity not owned by this contributor" }, { status: 403 });
    }
  }

  const { data, error } = await supabase
    .from("broadcast_messages")
    .insert({
      contributor_id: contributorId,
      entity_type: entityType,
      entity_id: entityId,
      body: text,
    })
    .select("id, body, created_at")
    .single();

  if (error) {
    console.error("[API broadcasts POST]", error);
    return NextResponse.json({ error: "Failed to send broadcast" }, { status: 500 });
  }

  // Log activity (owner → contributor; admin-on-behalf → admin attribution + notify contributor)
  await recordContributorMutation(supabase, {
    handle,
    access,
    actorId: user.id,
    action: "broadcast_sent",
    entityType,
    entityId,
    metadata: { broadcast_id: data.id },
  });

  await tellPeople({
    id: data.id,
    body: text,
    entityType: entityType as "event" | "place",
    entityId,
    contributorId,
    actorId: user.id,
  });

  return NextResponse.json(data, { status: 201 });
}

/**
 * DELETE /api/contributor/[handle]/broadcasts/[broadcastId] — soft-delete.
 * Requires dashboard access.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ handle: string }> }
) {
  const { handle } = await params;
  const { searchParams } = new URL(request.url);
  const broadcastId = searchParams.get("id");

  if (!broadcastId || !isValidUUID(broadcastId)) {
    return NextResponse.json({ error: "Invalid broadcast id" }, { status: 400 });
  }

  const access = await checkDashboardAccess(handle, request);
  if (!access.hasAccess || !canAdministerListing(access)) {
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }

  const { contributorId } = access;

  const { supabase, user } = await getRouteAuth(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { error } = await supabase
    .from("broadcast_messages")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", broadcastId)
    .eq("contributor_id", contributorId);

  if (error) {
    return NextResponse.json({ error: "Failed to delete broadcast" }, { status: 500 });
  }

  // Log deletion
  await recordContributorMutation(supabase, {
    handle,
    access,
    actorId: user.id,
    action: "broadcast_deleted",
    entityType: "broadcast",
    entityId: broadcastId,
  });

  return NextResponse.json({ success: true });
}
