/**
 * Who hears of an update (an event) or an announcement (a place), and how: an in-app notification for each person, then the
 * push, which the notify-broadcast Edge Function sends by the same rules.
 *
 *   event   the people connected with it or considering it, unless they switched off news of this one event (rsvps.notify_updates)
 *   place   its followers and its Contributor's
 *
 * Nobody hears of what they wrote themselves. A person who muted the source, or switched off news from Contributors
 * (notification_prefs.contributor_updates), is left out.
 *
 * It reads with the server's admin key, because `follows` and `place_follows` are readable only by the person who owns a row
 * (S13) and a team editor may not read `rsvps`. The caller has already proved that the writer looks after the listing. No list
 * of people is ever returned: only how many were told.
 */
import { contributorOwnerIds } from "@/lib/contributors/own";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSourceMuted } from "./sourceMutes";

type Admin = ReturnType<typeof createAdminClient>;

export interface Broadcast {
  id: string;
  body: string;
  entityType: "event" | "place";
  entityId: string;
  contributorId: string | null;
  /** The signed-in writer: the Contributor, one of their editors, or an admin. */
  actorId: string;
}

const BATCH = 100;

async function audience(admin: Admin, b: Broadcast): Promise<string[]> {
  if (b.entityType === "event") {
    const { data, error } = await admin
      .from("rsvps")
      .select("user_id, notify_updates")
      .eq("event_id", b.entityId)
      .in("status", ["attending", "considering"]);
    if (error) console.error("[broadcastFanOut] audience lookup failed", error);
    return (data ?? [])
      .filter((r: { notify_updates?: boolean | null }) => r.notify_updates !== false)
      .map((r: { user_id: string }) => r.user_id);
  }
  const [placeFollowers, contributorFollowers] = await Promise.all([
    admin.from("place_follows").select("user_id").eq("place_id", b.entityId),
    b.contributorId ? admin.from("follows").select("follower_id").eq("followee_id", b.contributorId) : Promise.resolve({ data: [], error: null }),
  ]);
  const failed = placeFollowers.error ?? contributorFollowers.error;
  if (failed) console.error("[broadcastFanOut] audience lookup failed", failed);
  return [
    ...(placeFollowers.data ?? []).map((r: { user_id: string }) => r.user_id),
    ...(contributorFollowers.data ?? []).map((r: { follower_id: string }) => r.follower_id),
  ];
}

/** Leaves out whoever does not want it. When the look-up fails everybody stays in: silence would be the worse mistake. */
async function wanting(admin: Admin, ids: string[], b: Broadcast): Promise<string[]> {
  const out = new Set(ids);
  for (let i = 0; i < ids.length; i += BATCH) {
    const { data, error } = await admin
      .from("profiles")
      .select("id, muted_source_ids, notification_prefs")
      .in("id", ids.slice(i, i + BATCH));
    if (error) console.error("[broadcastFanOut] preference lookup failed", error);
    for (const p of (data ?? []) as { id: string; muted_source_ids?: unknown; notification_prefs?: { contributor_updates?: unknown } | null }[]) {
      if (p.notification_prefs?.contributor_updates === false || isSourceMuted(p.muted_source_ids, b.entityType, b.entityId, b.contributorId ?? "")) {
        out.delete(p.id);
      }
    }
  }
  return [...out];
}

export async function tellPeople(b: Broadcast): Promise<number> {
  const admin = createAdminClient();
  // Not the person who wrote it, nor the people whose listing it is
  const senders = new Set([b.contributorId, b.actorId, ...(b.contributorId ? await contributorOwnerIds(admin, b.contributorId) : [])]);
  const everyone = [...new Set(await audience(admin, b))].filter((id) => id && !senders.has(id));
  const ids = await wanting(admin, everyone, b);

  let told = 0;
  for (let i = 0; i < ids.length; i += BATCH) {
    const rows = ids.slice(i, i + BATCH).map((userId) => ({
      user_id: userId,
      type: "broadcast_sent" as const,
      title: "Message from the organiser",
      body: b.body.length > 100 ? b.body.slice(0, 97) + "..." : b.body,
      image_url: null,
      data: {
        broadcast_id: b.id,
        entity_type: b.entityType,
        entity_id: b.entityId,
        url: b.entityType === "event" ? `/events/${b.entityId}` : `/places/${b.entityId}`,
      },
    }));
    const { error } = await admin.from("notifications").insert(rows);
    if (error) console.error("[broadcastFanOut] notification insert failed", error);
    else told += rows.length;
  }

  // Fire-and-forget: the push. The function leaves the in-app row to the lines above.
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (supabaseUrl) {
    fetch(`${supabaseUrl}/functions/v1/notify-broadcast`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        record: {
          id: b.id,
          entity_type: b.entityType,
          entity_id: b.entityId,
          contributor_id: b.contributorId,
          body: b.body,
          deleted_at: null,
        },
      }),
    }).catch((err) => console.error("[broadcastFanOut] notify-broadcast failed:", err));
  }
  return told;
}
