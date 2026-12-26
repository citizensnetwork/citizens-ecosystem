import { ownContributor, ownContributors } from "@/lib/contributors/own";
import { getRouteAuth } from "@/lib/supabase/route";
import { NextRequest, NextResponse } from "next/server";
import { isValidUUID } from "@/lib/validation";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";

/** GET — list current user's conversations with preview */
export async function GET(request: NextRequest) {
  const { supabase, user } = await getRouteAuth(request);

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = await checkRateLimit(`conv-list:${user.id}`, RATE_LIMITS.read);
  if (!rl.success) {
    return NextResponse.json(
      { error: "Too many requests" },
      { status: 429, headers: { "Retry-After": Math.ceil(rl.resetMs / 1000).toString() } },
    );
  }

  // Get all conversations the user is part of
  const { data: participations, error: partError } = await supabase
    .from("conversation_participants")
    .select("conversation_id, last_read_at, muted_at")
    .eq("user_id", user.id);

  if (partError) {
    console.error("[API conversations GET]", partError);
    return NextResponse.json({ error: "Failed to load conversations" }, { status: 500 });
  }

  if (!participations || participations.length === 0) {
    return NextResponse.json({ conversations: [] });
  }

  const convIds = participations.map((p) => p.conversation_id);
  const lastReadMap = Object.fromEntries(
    participations.map((p) => [p.conversation_id, p.last_read_at])
  );
  const mutedMap = Object.fromEntries(
    participations.map((p) => [p.conversation_id, p.muted_at])
  );

  const lastReadValues = Object.values(lastReadMap).filter(Boolean) as string[];
  const minLastRead = lastReadValues.length > 0
    ? lastReadValues.reduce((min, lr) => (lr < min ? lr : min))
    : null;

  let unreadQuery = supabase
    .from("messages")
    .select("conversation_id, created_at")
    .in("conversation_id", convIds)
    .neq("sender_id", user.id);
  if (minLastRead) {
    unreadQuery = unreadQuery.gt("created_at", minLastRead);
  }

  const [convResult, partResult, msgResult, unreadResult] = await Promise.all([
    supabase
      .from("conversations")
      .select("id, updated_at, status, contributor_id, contributor:contributors!conversations_contributor_id_fkey(id, full_name, avatar_url, logo_url, deleted_at)")
      .in("id", convIds)
      .order("updated_at", { ascending: false }),
    supabase
      .from("conversation_participants")
      .select("conversation_id, user_id, profiles(id, full_name, avatar_url, deleted_at)")
      .in("conversation_id", convIds)
      .neq("user_id", user.id),
    supabase
      .from("messages")
      .select("conversation_id, body, sender_id, created_at")
      .in("conversation_id", convIds)
      .order("created_at", { ascending: false }),
    unreadQuery,
  ]);

  if (convResult.error) { console.error("[API conversations GET] convResult", convResult.error); return NextResponse.json({ error: "Failed to load conversations" }, { status: 500 }); }
  if (partResult.error) { console.error("[API conversations GET] partResult", partResult.error); return NextResponse.json({ error: "Failed to load conversations" }, { status: 500 }); }
  if (msgResult.error) { console.error("[API conversations GET] msgResult", msgResult.error); return NextResponse.json({ error: "Failed to load conversations" }, { status: 500 }); }
  if (unreadResult.error) { console.error("[API conversations GET] unreadResult", unreadResult.error); return NextResponse.json({ error: "Failed to load conversations" }, { status: 500 }); }

  const conversations = convResult.data;
  const allParticipants = partResult.data;
  const latestMessages = msgResult.data;
  const allMessages = unreadResult.data;

  const participantMap = new Map<string, { id: string; full_name: string; avatar_url: string | null; deleted_at: string | null; is_contributor: boolean }>();
  // A conversation with an organisation shows the organisation to whoever wrote to it, and that person to the people who run it.
  type Org = { id: string; full_name: string; avatar_url: string | null; logo_url: string | null; deleted_at: string | null };
  const mine = new Set((await ownContributors(supabase, user.id)).map((c) => c.id));
  const orgOf = new Map<string, Org | null>();
  const withOrg = (conversations || []).filter((c) => c.contributor_id && mine.has(c.contributor_id)).map((c) => c.contributor_id as string);
  const colleagues = new Map<string, Set<string>>();
  if (withOrg.length) {
    const { data: owners } = await supabase.from("team_memberships").select("contributor_id, member_id").in("contributor_id", withOrg).eq("role", "owner").eq("status", "active");
    for (const o of (owners ?? []) as { contributor_id: string; member_id: string }[]) {
      colleagues.set(o.contributor_id, (colleagues.get(o.contributor_id) ?? new Set()).add(o.member_id));
    }
  }
  for (const conv of conversations || []) {
    if (!conv.contributor_id || mine.has(conv.contributor_id)) continue;
    const org = conv.contributor as unknown as Org | null;
    orgOf.set(conv.id, org);
    participantMap.set(conv.id, org
      ? { id: org.id, full_name: org.full_name, avatar_url: org.logo_url || org.avatar_url, deleted_at: org.deleted_at, is_contributor: true }
      : { id: conv.contributor_id, full_name: "A Contributor", avatar_url: null, deleted_at: new Date(0).toISOString(), is_contributor: true });
  }
  const contributorOf = new Map((conversations || []).map((c) => [c.id, c.contributor_id as string | null]));
  for (const p of allParticipants || []) {
    if (orgOf.has(p.conversation_id)) continue;
    const org = contributorOf.get(p.conversation_id);
    if (org && colleagues.get(org)?.has(p.user_id)) continue;
    const profile = p.profiles as unknown as { id: string; full_name: string; avatar_url: string | null; deleted_at: string | null };
    if (profile) participantMap.set(p.conversation_id, { ...profile, is_contributor: false });
  }

  const latestMessageMap = new Map<string, { body: string; sender_id: string | null; created_at: string }>();
  for (const msg of latestMessages || []) {
    if (!latestMessageMap.has(msg.conversation_id)) {
      latestMessageMap.set(msg.conversation_id, {
        body: msg.body,
        sender_id: msg.sender_id,
        created_at: msg.created_at,
      });
    }
  }

  const unreadMap = new Map<string, number>();
  for (const msg of allMessages || []) {
    const lastRead = lastReadMap[msg.conversation_id];
    if (lastRead && new Date(msg.created_at) > new Date(lastRead)) {
      unreadMap.set(msg.conversation_id, (unreadMap.get(msg.conversation_id) || 0) + 1);
    }
  }

  const previews = (conversations || [])
    .map((conv) => ({
      id: conv.id,
      updated_at: conv.updated_at,
      status: conv.status,
      contributor_id: conv.contributor_id ?? null,
      muted: !!mutedMap[conv.id],
      other_user: participantMap.get(conv.id) || { id: "", full_name: "Unknown", avatar_url: null, deleted_at: null, is_contributor: false },
      last_message: latestMessageMap.get(conv.id) || null,
      unread_count: unreadMap.get(conv.id) || 0,
    }))
    .filter((p) => p.other_user.id !== "");

  return NextResponse.json({ conversations: previews });
}

/** POST — start or retrieve a conversation with another user */
export async function POST(request: NextRequest) {
  const { supabase, user } = await getRouteAuth(request);

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const { recipient_id } = body;

  if (!isValidUUID(recipient_id)) {
    return NextResponse.json({ error: "Invalid recipient ID" }, { status: 400 });
  }

  if (recipient_id === user.id) {
    return NextResponse.json({ error: "Cannot message yourself" }, { status: 400 });
  }

  const rl = await checkRateLimit(`conv:${user.id}`, RATE_LIMITS.mutation);
  if (!rl.success) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  // Is it an organisation they write to? Then its owners get it, under the organisation's name.
  const { data: org } = await supabase.from("contributors").select("id").eq("id", recipient_id).maybeSingle<{ id: string }>();
  if (org) {
    const { data: orgConvId, error: orgError } = await supabase.rpc("open_contributor_conversation", { p_contributor_id: org.id });
    if (orgError || !orgConvId) return conversationRefused(orgError);
    return NextResponse.json({ conversation_id: orgConvId }, { status: 200 });
  }
  // Do they write in the name of an organisation they own? The app says which one is on screen (lib/contributors/own.ts).
  const own = await ownContributor(request, supabase, user.id);

  // Check if a conversation already exists — if so, return it without re-checking permissions
  const { data: existingConvId } = own
    ? await supabase.from("conversations").select("id, conversation_participants!inner(user_id)").eq("contributor_id", own.id).eq("conversation_participants.user_id", recipient_id).limit(1).maybeSingle<{ id: string }>().then((r) => ({ data: r.data?.id ?? null }))
    : await supabase.rpc("find_conversation", { user_a: user.id, user_b: recipient_id });

  if (existingConvId) {
    return NextResponse.json({ conversation_id: existingConvId }, { status: 200 });
  }

  const { data: recipient } = await supabase.from("profiles").select("id, role").eq("id", recipient_id).is("deleted_at", null).maybeSingle();
  if (!recipient) {
    return NextResponse.json({ error: "Recipient not found" }, { status: 404 });
  }

  // Check bilateral block
  const { data: blocked } = await supabase.rpc("is_blocked", {
    user_a: user.id,
    user_b: recipient_id,
  });

  if (blocked) {
    return NextResponse.json({ error: "Cannot message this user" }, { status: 400 });
  }

  // Determine conversation status based on permission rules:
  //   Contributor → Citizen: only allowed if citizen has prior interaction; starts as 'pending'
  //   All other combinations: 'active'
  let convStatus: "pending" | "active" = "active";

  if (own && recipient.role === "citizen") {
    // Fetch the events owned by this contributor so we can check whether the citizen RSVP'd to one
    const eventsResult = await supabase.from("events").select("id").eq("contributor_id", own.id);

    const eventIds = (eventsResult.data ?? []).map((e) => e.id);

    // Check if citizen has RSVP'd any of this contributor's events, directly follows them,
    // or follows any of their places. S13: `follows` and `place_follows` are readable only by their owner,
    // so "does this person follow me or my places" is asked through recipient_follows_me (the caller is
    // always the Contributor; nobody can ask about a pair that does not include themselves).
    const [rsvpResult, followsMeResult] = await Promise.all([
      eventIds.length > 0
        ? supabase
            .from("rsvps")
            .select("event_id", { count: "exact", head: true })
            .eq("user_id", recipient_id)
            .in("event_id", eventIds)
        : Promise.resolve({ count: 0, error: null }),
      supabase.rpc("recipient_follows_me", { p_recipient: recipient_id }),
    ]);

    const hasInteracted = (rsvpResult.count ?? 0) > 0 || followsMeResult.data === true;

    if (hasInteracted) {
      convStatus = "pending";
    } else {
      // A citizen who offers a service (migration 222, "Offer services" in Me) has asked to be contacted about it, so an
      // organiser may write to them first. Only a LIVE service counts: RLS hides paused ones and those waiting for review.
      const { count: offered } = await supabase
        .from("offered_services")
        .select("id", { count: "exact", head: true })
        .eq("provider_id", recipient_id)
        .eq("status", "live");
      if ((offered ?? 0) < 1) {
        return NextResponse.json(
          { error: "You can only message citizens who have interacted with your events or places" },
          { status: 403 },
        );
      }
    }
  }

  // Create the conversation with the determined status
  const { data: convId, error: rpcError } = own
    ? await supabase.rpc("open_contributor_conversation", { p_contributor_id: own.id, p_person: recipient_id, p_status: convStatus })
    : await supabase.rpc("find_or_create_conversation", { user_a: user.id, user_b: recipient_id, p_status: convStatus });

  if (rpcError || !convId) return conversationRefused(rpcError);

  return NextResponse.json({ conversation_id: convId }, { status: 201 });
}

/** The database says no in one word; the person gets a sentence. */
function conversationRefused(error: { message?: string } | null) {
  const why = error?.message ?? "";
  // migration 230: the person chose who may start a conversation with them
  if (why.includes("not_taking_messages")) return NextResponse.json({ error: "This person isn't taking new messages." }, { status: 403 });
  if (why.includes("own_listing")) return NextResponse.json({ error: "Cannot message yourself" }, { status: 400 });
  if (why.includes("blocked")) return NextResponse.json({ error: "Cannot message this user" }, { status: 400 });
  if (why.includes("nobody_there")) return NextResponse.json({ error: "Nobody runs this listing yet, so it cannot get messages." }, { status: 409 });
  if (why.includes("not_found")) return NextResponse.json({ error: "Recipient not found" }, { status: 404 });
  console.error("[API conversations POST]", error);
  return NextResponse.json({ error: "Failed to create conversation" }, { status: 500 });
}
