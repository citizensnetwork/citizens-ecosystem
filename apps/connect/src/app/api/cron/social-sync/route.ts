/**
 * GET /api/cron/social-sync — the refresh of connected accounts (migrations 209, 210, 242).
 *
 * Who calls it (lib/cronAuth.ts; 401 for anyone else, 503 with no CRON_SECRET set):
 *   the database's timer, every 15 minutes, with a ticket that works once (migration 242)
 *   a Vercel Cron (apps/connect/vercel.json) at 03:41 UTC with CRON_SECRET, before the Reader's run at 04:23 UTC. It is what is
 *   left when the timer is off: Vercel's free plan runs a cron once a day at most
 *
 * Three queues, each run only when its platform is set up: YouTube channels (Citizens' one server
 * key), Facebook Pages / Instagram accounts (each with its own sealed Page token) and TikTok accounts
 * (each with its own sealed pair of tokens, renewed when the day-long one is close to expiry). Each reads
 * the accounts looked at longest ago first, only for listings that are public
 * (approved, not hidden, not deleted), at most BATCH per run, a few at a time, and stops starting
 * new reads near the time limit. A quota or key refusal stops THAT queue at once: the rest keeps
 * its old items and is first in line next time. An account that was refused goes to the back of the line,
 * and one that needs its owner (Connect again) is tried once a day.
 *
 * Also clears Facebook logins nobody finished (contributor_social_pending past its 15 minutes), so a
 * sealed permission never outlives the choice it was kept for by long.
 *
 * Nothing about a listing is logged; the answer is counts only.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { denyUnlessCron, timerMayEnter } from "@/lib/cronAuth";
import { refreshMeta, refreshTikTok, refreshYouTube, youtubeApiKey, type AccountRow, type SyncResult } from "@/lib/social/accounts";
import { metaReady } from "@/lib/social/metaFlow";
import { tiktokReady } from "@/lib/social/tiktokFlow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Accounts per queue per run. */
const BATCH = 500;
const CONCURRENCY = 4;
/** Stop starting new reads after this long, leaving room under maxDuration. */
const TIME_BUDGET_MS = 45_000;
const MINUTE_MS = 60_000;
const DAY_MINUTES = 1_440;
/** An account looked at within this window is left alone: a little under the timer's 15 minutes, so none is skipped for being seconds early. */
const FRESH_MINUTES = 12;
/** One that needs its owner to connect again: asking its platform more often changes nothing. */
const WAITING_MINUTES = 20 * 60;
/** YouTube gives Citizens' key 10,000 units a day and a channel costs 3 each time (youtube.ts). This many go to the refresh; the rest is for connecting. */
const YOUTUBE_UNITS_A_DAY = 8_000;
const YOUTUBE_UNITS_A_READ = 3;

/** How long a channel waits for its next look, so a day of looking at all of them stays within the units. */
export const youtubeMinutes = (channels: number) => Math.max(FRESH_MINUTES, Math.ceil((channels * YOUTUBE_UNITS_A_READ * DAY_MINUTES) / YOUTUBE_UNITS_A_DAY));

type Due = Pick<AccountRow, "id" | "contributor_id" | "platform" | "external_id" | "handle" | "display_name" | "profile_url">;
type Admin = ReturnType<typeof createAdminClient>;
type Tally = { due: number; refreshed: number; failed: number; not_found: number; left: number; stopped: string | null };

/** The accounts of these platforms that are due, for public listings only. */
async function due(admin: Admin, platforms: string[], now: number, minutes: number) {
  const before = (m: number) => new Date(now - m * MINUTE_MS).toISOString();
  return admin
    .from("contributor_social_accounts")
    .select("id, contributor_id, platform, external_id, handle, display_name, profile_url, contributors!inner(contributor_status, contributor_hidden, deleted_at)")
    .in("platform", platforms)
    // updated_at is when it was last looked at: every read writes it, one that failed too (lib/social/accounts.ts)
    .or(`and(status.eq.active,updated_at.lt.${before(minutes)}),and(status.eq.needs_attention,updated_at.lt.${before(Math.max(minutes, WAITING_MINUTES))})`)
    .eq("contributors.contributor_status", "approved")
    .eq("contributors.contributor_hidden", false)
    .is("contributors.deleted_at", null)
    .order("updated_at", { ascending: true })
    .limit(BATCH);
}

/** Refresh a queue a few at a time; `stopOn` codes end the queue (the platform refuses us for the day). */
async function drain(queue: Due[], refresh: (a: Due) => Promise<SyncResult>, stopOn: readonly string[], started: number): Promise<Tally> {
  const tally: Tally = { due: queue.length, refreshed: 0, failed: 0, not_found: 0, left: 0, stopped: null };
  let next = 0;
  async function worker() {
    while (next < queue.length && !tally.stopped && Date.now() - started < TIME_BUDGET_MS) {
      const r = await refresh(queue[next++]);
      if (r.ok) tally.refreshed++;
      else if (r.code === "not_found") tally.not_found++;
      else {
        tally.failed++;
        if (stopOn.includes(r.code)) tally.stopped = r.code;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
  tally.left = queue.length - next;
  return tally;
}

const strip = (rows: unknown): Due[] =>
  ((rows ?? []) as Due[]).map(({ id, contributor_id, platform, external_id, handle, display_name, profile_url }) => ({
    id, contributor_id, platform, external_id, handle, display_name, profile_url,
  }));

export async function GET(request: Request) {
  const denied = denyUnlessCron(request, "/api/cron/social-sync");
  const admin = createAdminClient();
  if (denied && !(await timerMayEnter(request, admin))) return denied;
  const started = Date.now();

  // Logins nobody finished: their sealed permission goes, whether or not Meta is still set up.
  const { error: pendingErr } = await admin.from("contributor_social_pending").delete().lt("expires_at", new Date(started).toISOString());
  if (pendingErr) console.error("[/api/cron/social-sync] pending cleanup", pendingErr.code);

  const key = youtubeApiKey();
  const meta = metaReady();
  const tiktok = tiktokReady();
  if (!key && !meta && !tiktok) return NextResponse.json({ skipped: "not_configured" });
  let channels = 0;
  if (key) {
    const { count, error } = await admin.from("contributor_social_accounts").select("id", { count: "exact", head: true }).eq("platform", "youtube");
    if (error) {
      console.error("[/api/cron/social-sync] count", error.code);
      return NextResponse.json({ error: "read_failed" }, { status: 500 });
    }
    channels = count ?? 0;
  }
  const [ytRes, metaRes, ttRes] = await Promise.all([
    key ? due(admin, ["youtube"], started, youtubeMinutes(channels)) : Promise.resolve(null),
    meta ? due(admin, ["facebook", "instagram"], started, FRESH_MINUTES) : Promise.resolve(null),
    tiktok ? due(admin, ["tiktok"], started, FRESH_MINUTES) : Promise.resolve(null),
  ]);
  const readErr = ytRes?.error ?? metaRes?.error ?? ttRes?.error;
  if (readErr) {
    console.error("[/api/cron/social-sync] read", readErr.code);
    return NextResponse.json({ error: "read_failed" }, { status: 500 });
  }

  // The platforms share the time budget, not their quotas: they run side by side.
  const [youtube, metaTally, tiktokTally] = await Promise.all([
    key ? drain(strip(ytRes?.data), (a) => refreshYouTube(admin, a, key), ["quota", "key_rejected"], started) : Promise.resolve(null),
    meta ? drain(strip(metaRes?.data), (a) => refreshMeta(admin, meta.cfg, meta.key, a), ["rate_limited"], started) : Promise.resolve(null),
    tiktok ? drain(strip(ttRes?.data), (a) => refreshTikTok(admin, tiktok.cfg, tiktok.key, a), ["rate_limited"], started) : Promise.resolve(null),
  ]);
  const tally = { youtube: youtube ?? "not_configured", meta: metaTally ?? "not_configured", tiktok: tiktokTally ?? "not_configured" };
  console.info("[/api/cron/social-sync]", tally);
  return NextResponse.json(tally);
}
