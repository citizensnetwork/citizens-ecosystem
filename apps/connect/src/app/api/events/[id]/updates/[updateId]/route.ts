/**
 * One update of an event (public.broadcast_messages, migration 226).
 *
 *   PATCH  /api/events/:id/updates/:updateId  { comments_open: boolean }   comments on or off
 *   DELETE /api/events/:id/updates/:updateId                               taken down for good
 *
 * Row Level Security allows both only to those who look after the event: its owner, an active editor of their team, or an admin.
 * It is not checked again here: a row the caller may not change simply does not match, which answers 404 and tells nobody
 * whether the id exists. "Taken down" sets deleted_at once; its reactions, comments and map bubble are deleted by the database.
 */

import { getRouteAuth } from "@/lib/supabase/route";
import { NextResponse } from "next/server";
import { isValidUUID } from "@/lib/validation";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { isRlsDenial } from "@/lib/eventUpdates";

type Ctx = { params: Promise<{ id: string; updateId: string }> };

async function change(request: Request, { params }: Ctx, patchOf: () => Promise<Record<string, unknown> | null>) {
  const { id, updateId } = await params;
  if (!isValidUUID(id) || !isValidUUID(updateId)) {
    return NextResponse.json({ error: "Invalid ID format" }, { status: 400 });
  }

  const { supabase, user } = await getRouteAuth(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const rl = await checkRateLimit(`event-updates:${user.id}`, RATE_LIMITS.mutation);
  if (!rl.success) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }
  const patch = await patchOf();
  if (!patch) {
    return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  }

  // Both ids, so an id from another event never matches.
  const { data, error } = await supabase
    .from("broadcast_messages")
    .update(patch)
    .eq("entity_type", "event")
    .eq("entity_id", id)
    .eq("id", updateId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (error) {
    if (isRlsDenial(error)) {
      return NextResponse.json({ error: "You don't have permission to change this update" }, { status: 403 });
    }
    console.error("[API event-update]", error);
    return NextResponse.json({ error: "Failed to change the update" }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: "Update not found" }, { status: 404 });
  }
  return NextResponse.json({ success: true });
}

export async function PATCH(request: Request, ctx: Ctx) {
  return change(request, ctx, async () => {
    const body = (await request.json().catch(() => null)) as { comments_open?: unknown } | null;
    return typeof body?.comments_open === "boolean" ? { comments_open: body.comments_open } : null;
  });
}

export async function DELETE(request: Request, ctx: Ctx) {
  return change(request, ctx, async () => ({ deleted_at: new Date().toISOString() }));
}
