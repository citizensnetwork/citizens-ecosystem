import { createClient } from "@/lib/supabase/server";
import { getRouteAuth } from "@/lib/supabase/route";
import { NextResponse } from "next/server";
import { isValidUUID } from "@/lib/validation";
import { ownContributors } from "@/lib/contributors/own";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { recordContributorMutation } from "@/lib/dashboard/activity";
import { UPDATE_COLUMNS, UPDATE_MAX, cleanUpdateBody, isRlsDenial, updatePhoto } from "@/lib/eventUpdates";
import { tellPeople } from "@/lib/notifications/broadcastFanOut";

/** GET — the updates of an event, newest first (public; the event's own Row Level Security decides who may read them). */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isValidUUID(id)) {
    return NextResponse.json({ error: "Invalid ID format" }, { status: 400 });
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("broadcast_messages")
    .select(UPDATE_COLUMNS)
    .eq("entity_type", "event")
    .eq("entity_id", id)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    console.error("[API event-updates GET]", error);
    return NextResponse.json({ error: "Failed to load updates" }, { status: 500 });
  }
  return NextResponse.json({ updates: data ?? [] });
}

/**
 * POST { body, image_url?, image_alt? } — a new update.
 *
 * It is written in the name of the event's owner; Row Level Security accepts it from that owner, an active editor of their team
 * or an admin. Then the people connected with the event or considering it are told (tellPeople), and the database puts its first
 * words over the event's pin for a day.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isValidUUID(id)) {
    return NextResponse.json({ error: "Invalid ID format" }, { status: 400 });
  }
  const { supabase, user } = await getRouteAuth(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = await checkRateLimit(`event-updates:${user.id}`, RATE_LIMITS.mutation);
  if (!rl.success) {
    return NextResponse.json(
      { error: "Too many requests" },
      { status: 429, headers: { "Retry-After": Math.ceil(rl.resetMs / 1000).toString() } },
    );
  }

  let payload: { body?: unknown; image_url?: unknown; image_alt?: unknown } | null = null;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const body = cleanUpdateBody(payload?.body);
  if (!body) {
    return NextResponse.json({ error: "Body is required" }, { status: 400 });
  }
  if (body.length > UPDATE_MAX) {
    return NextResponse.json(
      { error: `Update must be ${UPDATE_MAX} characters or fewer` },
      { status: 400 },
    );
  }
  const photo = updatePhoto(payload?.image_url, payload?.image_alt, user.id);
  if (photo && "problem" in photo) {
    return NextResponse.json({ error: photo.problem }, { status: 400 });
  }

  const { data: event } = await supabase
    .from("events")
    .select("created_by, contributor_id")
    .eq("id", id)
    .maybeSingle<{ created_by: string | null; contributor_id: string | null }>();
  if (!event) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }
  // A person's own event has no organisation: the database signs the update with the person (migration 229).
  const contributorId = event.contributor_id;

  const { data, error } = await supabase
    .from("broadcast_messages")
    .insert({ contributor_id: contributorId, entity_type: "event", entity_id: id, body, ...(photo ?? {}) })
    .select(UPDATE_COLUMNS)
    .single();

  if (error) {
    if (isRlsDenial(error)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    console.error("[API event-updates POST]", error);
    return NextResponse.json({ error: "Failed to create update" }, { status: 500 });
  }

  // The owner's own post goes into their activity log; an editor's is logged by the database (migration 226).
  if (contributorId && (await ownContributors(supabase, user.id)).some((c) => c.id === contributorId)) {
    await recordContributorMutation(supabase, {
      handle: "",
      access: { hasAccess: true, isOwner: true, isAdminWithAccess: false, contributorId, teamRole: "owner" },
      actorId: user.id,
      action: "broadcast_sent",
      entityType: "event",
      entityId: id,
      metadata: { broadcast_id: data.id },
    });
  }

  const told = await tellPeople({
    id: data.id,
    body,
    entityType: "event",
    entityId: id,
    contributorId,
    actorId: user.id,
  });

  return NextResponse.json({ update: data, told }, { status: 201 });
}
