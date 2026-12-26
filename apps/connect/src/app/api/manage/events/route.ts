import { ownContributors } from "@/lib/contributors/own";
import { getRouteAuth } from "@/lib/supabase/route";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { supabase, user } = await getRouteAuth(request);

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Their own events, and those of every organisation they own
  const own = await ownContributors(supabase, user.id);
  const { data: events } = await supabase
    .from("events")
    .select("id, title, date, end_time, status, visibility, category, max_attendees")
    .or(
      own.length
        ? `and(created_by.eq.${user.id},contributor_id.is.null),contributor_id.in.(${own.map((c) => c.id).join(",")})`
        : `and(created_by.eq.${user.id},contributor_id.is.null)`,
    )
    .order("date", { ascending: false });

  if (!events || events.length === 0) {
    return NextResponse.json({ events: [] });
  }

  const eventIds = events.map((e) => e.id);

  // Fetch all stats in parallel
  const [
    { data: rsvps, error: rsvpsError },
    { data: considers, error: considersError },
    { data: views, error: viewsError },
  ] = await Promise.all([
    supabase
      .from("rsvps")
      .select("event_id, status, created_at, profiles(full_name)")
      .in("event_id", eventIds),
    supabase
      .from("rsvps")
      .select("event_id")
      .in("event_id", eventIds)
      .eq("status", "considering"),
    supabase
      .from("event_views")
      .select("event_id")
      .in("event_id", eventIds),
  ]);

  const enriched = events.map((event) => {
    const eventRsvps = (rsvps ?? []).filter((r) => r.event_id === event.id);
    const attendees = eventRsvps.filter((r) => r.status === "attending");
    const considering = (considers ?? []).filter((c) => c.event_id === event.id);
    const eventViews = (views ?? []).filter((v) => v.event_id === event.id);

    return {
      ...event,
      // null when the read failed: a screen then shows no number rather than a 0 nobody counted
      attendee_count: rsvpsError ? null : attendees.length,
      consider_count: considersError ? null : considering.length,
      view_count: viewsError ? null : eventViews.length,
      attendees: attendees.map((a) => ({
        full_name: ((a as Record<string, unknown>).profiles as { full_name: string } | null)?.full_name ?? "Anonymous",
        created_at: a.created_at,
      })),
    };
  });

  return NextResponse.json({ events: enriched });
}
