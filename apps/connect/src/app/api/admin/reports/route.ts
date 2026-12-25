/**
 * GET /api/admin/reports — the moderation queue for the admin panel.
 *
 * Admin-only. Returns reports (newest first, max 200) with the reporter's
 * display identity and a best-effort resolved name for the reported target
 * (event title / place name / profile name) so the client never has to fan
 * out per-row lookups.
 */

import { NextResponse, type NextRequest } from "next/server";
import { getRouteAuth } from "@/lib/supabase/route";
import { requireAdmin } from "@/lib/adminGuard";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ProfileLite = { full_name: string | null; avatar_url: string | null } | null;

export async function GET(request: NextRequest) {
  const { supabase } = await getRouteAuth(request);
  const guard = await requireAdmin(supabase);
  if (!guard.ok) return guard.deny;

  const rl = await checkRateLimit(`admin-reports-get:${guard.user.id}`, RATE_LIMITS.read);
  if (!rl.success) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const { data, error } = await supabase
    .from("reports")
    .select(
      "id, reporter_id, target_type, target_id, reason, body, status, resolved_at, resolution_notes, created_at, reporter:profiles!reports_reporter_id_fkey(full_name, avatar_url)",
    )
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    console.error("[admin/reports GET]", error);
    return NextResponse.json({ error: "Failed to load reports" }, { status: 500 });
  }

  const rows = data ?? [];

  // Resolve target display names in three batched lookups (events / places /
  // profiles / contributors). Conversations and unknown types keep a generic label.
  const idsBy = (t: string) =>
    [...new Set(rows.filter((r) => r.target_type === t).map((r) => r.target_id))];
  const [eventIds, placeIds, userIds, momentIds, commentIds, placePostIds, updateIds] = [idsBy("event"), idsBy("place"), idsBy("user"), idsBy("moment"), idsBy("comment"), idsBy("place_post"), idsBy("event_update")];

  const [eventsRes, placesRes, usersRes, orgsRes, momentsRes, commentsRes, placePostsRes, updatesRes] = await Promise.all([
    eventIds.length
      ? supabase.from("events").select("id, title").in("id", eventIds)
      : Promise.resolve({ data: [] as { id: string; title: string }[] }),
    placeIds.length
      ? supabase.from("places").select("id, name").in("id", placeIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    userIds.length
      ? supabase.from("profiles").select("id, full_name").in("id", userIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
    // The page of an organisation is reported as a "user" too; its id is a contributor's (migration 229).
    userIds.length
      ? supabase.from("contributors").select("id, full_name").in("id", userIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
    // A reported note (migration 188) is named by its first words; a moderator can read an ended one too.
    momentIds.length
      ? supabase.from("moments").select("id, body").in("id", momentIds)
      : Promise.resolve({ data: [] as { id: string; body: string }[] }),
    // A reported comment (migration 214) is shown by its words and its author's first name, so the admin sees what they delete.
    commentIds.length
      ? supabase.from("content_comments").select("id, body, author_name").in("id", commentIds)
      : Promise.resolve({ data: [] as { id: string; body: string; author_name: string }[] }),
    // A reported visitor post on a Place (migration 223), the same way.
    placePostIds.length
      ? supabase.from("place_posts").select("id, body, author_name").in("id", placePostIds)
      : Promise.resolve({ data: [] as { id: string; body: string; author_name: string }[] }),
    // A reported update of an event (migration 226): its words. An admin can read a removed one too.
    updateIds.length
      ? supabase.from("broadcast_messages").select("id, body").in("id", updateIds)
      : Promise.resolve({ data: [] as { id: string; body: string }[] }),
  ]);

  const nameMap = new Map<string, string>();
  for (const e of eventsRes.data ?? []) nameMap.set(`event:${e.id}`, e.title);
  for (const p of placesRes.data ?? []) nameMap.set(`place:${p.id}`, p.name);
  for (const u of [...(usersRes.data ?? []), ...(orgsRes.data ?? [])]) nameMap.set(`user:${u.id}`, u.full_name ?? "A citizen");
  for (const m of momentsRes.data ?? []) nameMap.set(`moment:${m.id}`, `Note: ${String(m.body ?? "").slice(0, 80)}`);

  for (const c of commentsRes.data ?? []) {
    nameMap.set(`comment:${c.id}`, `Comment by ${c.author_name}: ${String(c.body ?? "").slice(0, 120)}`);
  }

  for (const p of placePostsRes.data ?? []) {
    nameMap.set(`place_post:${p.id}`, `Post by ${p.author_name}: ${String(p.body ?? "").slice(0, 120)}`);
  }

  for (const u of updatesRes.data ?? []) {
    nameMap.set(`event_update:${u.id}`, `Event update: ${String(u.body ?? "").slice(0, 120)}`);
  }

  const reports = rows.map((r) => {
    const rep = (Array.isArray(r.reporter) ? r.reporter[0] : r.reporter) as ProfileLite;
    return {
      id: r.id,
      target_type: r.target_type,
      target_id: r.target_id,
      target_name:
        nameMap.get(`${r.target_type}:${r.target_id}`) ??
        (r.target_type === "conversation" ? "A conversation" : `A ${r.target_type.replace("_", " ")}`),
      reason: r.reason,
      body: r.body ?? "",
      status: r.status,
      resolution_notes: r.resolution_notes ?? null,
      resolved_at: r.resolved_at,
      created_at: r.created_at,
      reporter_name: rep?.full_name ?? "A citizen",
      reporter_avatar: rep?.avatar_url ?? null,
    };
  });

  return NextResponse.json({ reports });
}
