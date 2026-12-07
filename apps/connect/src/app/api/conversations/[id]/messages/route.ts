import { getRouteAuth } from "@/lib/supabase/route";
import { createAdminClient } from "@/lib/supabase/admin";
import { NextRequest, NextResponse } from "next/server";
import { isValidUUID } from "@/lib/validation";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Fire-and-forget in-app DM notification for the other participant (Slice B). */
async function notifyRecipientOfDm(opts: {
  supabase: SupabaseClient;
  conversationId: string;
  senderId: string;
  body: string;
}): Promise<void> {
  const { supabase, conversationId, senderId, body } = opts;
  try {
    const { data: others, error: othersErr } = await supabase
      .from("conversation_participants")
      .select("user_id, muted_at")
      .eq("conversation_id", conversationId)
      .neq("user_id", senderId)
      .limit(2);
    if (othersErr || !Array.isArray(others) || !others.length) return;
    const other = others[0] as { user_id?: string; muted_at?: string | null };
    if (!other.user_id || other.muted_at) return;

    const { count } = await supabase
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("conversation_id", conversationId)
      .eq("sender_id", senderId);
    const type = (count ?? 1) <= 1 ? "dm_received" : "dm_response";

    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", senderId)
      .maybeSingle();
    const rawName = typeof profile?.full_name === "string" ? profile.full_name.trim() : "";
    const name = rawName.split(/\s+/)[0] || "Someone";
    const preview = body.length > 120 ? `${body.slice(0, 117)}…` : body;

    const title = type === "dm_received" ? `${name} sent you a message` : `${name} replied`;
    const admin = createAdminClient();
    const { error: notifErr } = await admin.from("notifications").insert({
      user_id: other.user_id,
      type,
      title,
      body: preview,
      data: {
        conversation_id: conversationId,
        url: `/messages/${conversationId}`,
      },
    });
    if (notifErr) console.error("[API messages POST] dm notify insert", notifErr);

    // Push delivery (optional FCM): fire-and-forget; never blocks the send.
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (supabaseUrl) {
      fetch(`${supabaseUrl}/functions/v1/notify-dm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: other.user_id,
          title,
          body: preview,
          type,
          conversation_id: conversationId,
        }),
      }).catch((err) => console.error("[API messages POST] notify-dm fire-and-forget", err));
    }
  } catch (err) {
    console.error("[API messages POST] dm notify", err);
  }
}

type RouteParams = { params: Promise<{ id: string }> };

/** GET — fetch messages in a conversation (paginated) */
export async function GET(request: NextRequest, { params }: RouteParams) {
  const { id: conversationId } = await params;
  const { supabase, user } = await getRouteAuth(request);

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isValidUUID(conversationId)) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }

  // Verify user is a participant
  const { data: participant, error: partErr } = await supabase
    .from("conversation_participants")
    .select("conversation_id")
    .eq("conversation_id", conversationId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (partErr) {
    console.error("[API messages GET] participant check", partErr);
    return NextResponse.json({ error: "Failed to verify access" }, { status: 500 });
  }
  if (!participant) {
    return NextResponse.json({ error: "Not a participant" }, { status: 403 });
  }

  // Get cursor for pagination
  const { searchParams } = new URL(request.url);
  const before = searchParams.get("before");
  const rawLimit = parseInt(searchParams.get("limit") || "50", 10);
  const safeLimit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 50;
  const limit = Math.min(safeLimit, 100);

  let query = supabase
    .from("messages")
    .select("id, conversation_id, sender_id, body, created_at, profiles:sender_id(full_name, avatar_url)")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (before && isValidUUID(before)) {
    // Get the timestamp of the cursor message
    const { data: cursorMsg } = await supabase
      .from("messages")
      .select("created_at")
      .eq("id", before)
      .maybeSingle();

    if (cursorMsg) {
      query = query.lt("created_at", cursorMsg.created_at);
    }
  }

  const { data: messages, error } = await query;

  if (error) {
    console.error("[API messages GET]", error);
    return NextResponse.json({ error: "Failed to load messages" }, { status: 500 });
  }

  // Get other participant info (include deleted_at so ChatView can show strikethrough)
  const { data: otherParticipant } = await supabase
    .from("conversation_participants")
    .select("user_id, profiles:user_id(id, full_name, avatar_url, deleted_at)")
    .eq("conversation_id", conversationId)
    .neq("user_id", user.id)
    .maybeSingle();

  return NextResponse.json({
    messages: (messages || []).reverse(),
    other_user: otherParticipant?.profiles || null,
    has_more: (messages || []).length === limit,
  });
}

/** POST — send a message */
export async function POST(request: NextRequest, { params }: RouteParams) {
  const { id: conversationId } = await params;
  const { supabase, user } = await getRouteAuth(request);

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isValidUUID(conversationId)) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const messageBody = typeof body.body === "string" ? body.body.trim() : "";

  if (!messageBody || messageBody.length > 2000) {
    return NextResponse.json(
      { error: "Message must be 1-2000 characters" },
      { status: 400 }
    );
  }

  // Verify user is a participant
  const { data: participant, error: partErr } = await supabase
    .from("conversation_participants")
    .select("conversation_id")
    .eq("conversation_id", conversationId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (partErr) {
    console.error("[API messages POST] participant check", partErr);
    return NextResponse.json({ error: "Failed to verify access" }, { status: 500 });
  }
  if (!participant) {
    return NextResponse.json({ error: "Not a participant" }, { status: 403 });
  }

  const rl = await checkRateLimit(`msg:${user.id}`, RATE_LIMITS.message);
  if (!rl.success) {
    return NextResponse.json({ error: "Too many messages" }, { status: 429 });
  }

  // Insert message
  const { data: message, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: conversationId,
      sender_id: user.id,
      body: messageBody,
    })
    .select("id, conversation_id, sender_id, body, created_at")
    .single();

  if (error) {
    console.error("[API messages POST]", error);
    return NextResponse.json({ error: "Failed to send message" }, { status: 500 });
  }

  // Update sender's last_read_at to now
  await supabase
    .from("conversation_participants")
    .update({ last_read_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .eq("user_id", user.id);

  // Spam detection: flag if sender has sent ≥5 messages in the last 60s.
  // We do this after a successful insert so the message is never blocked —
  // only flagged for admin review.
  const sixtySecondsAgo = new Date(Date.now() - 60_000).toISOString();
  const { count: recentCount } = await supabase
    .from("messages")
    .select("id", { count: "exact", head: true })
    .eq("sender_id", user.id)
    .gte("created_at", sixtySecondsAgo);

  if ((recentCount ?? 0) >= 5) {
    // Fire-and-forget: auto-file a spam report visible in the admin reports dashboard.
    // The upsert uses ignoreDuplicates so repeat offenses within the same conversation
    // don't create a new row (the unique_open partial index prevents it).
    supabase
      .from("reports")
      .upsert(
        {
          reporter_id: user.id,
          target_type: "conversation",
          target_id: conversationId,
          reason: "spam",
          body: `Auto-flagged: ${recentCount} messages in 60 seconds`,
          status: "open",
        },
        { onConflict: "reporter_id,target_type,target_id", ignoreDuplicates: true }
      )
      .then(null, (err: unknown) => console.error("[spam-flag]", err));
  }

  // Slice B: in-app DM notification for the other participant (never fails the send).
  void notifyRecipientOfDm({
    supabase,
    conversationId,
    senderId: user.id,
    body: messageBody,
  });

  return NextResponse.json({ message }, { status: 201 });
}
