/**
 * GET /api/cron/social-sync — the daily refresh of connected accounts (migrations 209, 210).
 *
 * Who calls it: a Vercel Cron (apps/connect/vercel.json) at 03:41 UTC, before the Reader's run at
 * 04:23 UTC, so the Reader's livestream suggestions come from a fresh read. Guarded by CRON_SECRET
 * (lib/cronAuth.ts: 503 without one, 401 for anyone else).
 *
 * Three queues, each run only when its platform is set up: YouTube channels (Citizens' one server
 * key), Facebook Pages / Instagram accounts (each with its own sealed Page token) and TikTok accounts
 * (each with its own sealed pair of tokens, renewed when the day-long one is close to expiry). Each reads
 * the accounts synced longest ago first (never-synced first), only for listings that are public
 * (approved, not hidden, not deleted), at most BATCH per run, a few at a time, and stops starting
 * new reads near the time limit. A quota or key refusal stops THAT queue at once: the rest keeps
 * its old items and is first in line tomorrow. A YouTube channel costs 3 units of the 10,000 a day.
 *
 * Also clears Facebook logins nobody finished (contributor_social_pending past its 15 minutes), so a
 * sealed permission never outlives the choice it was kept for by more than a day.
 *
 * The YouTube videos inside playlists and courses (migration 240) are asked about again too, once a week each (lib/series/refresh.ts).
 *
 * Nothing about a listing is logged; the answer is counts only.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { denyUnlessCron } from "@/lib/cronAuth";
import { refreshMeta, refreshTikTok, refreshYouTube, youtubeApiKey, type AccountRow, type SyncResult } from "@/lib/social/accounts";
import { metaReady } from "@/lib/social/metaFlow";
import { tiktokReady } from "@/lib/social/tiktokFlow";
import { refreshSeriesVideos } from "@/lib/series/refresh";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Accounts per queue per run. 3 units a channel, so a full YouTube run uses about 1,500 of the 10,000 daily units. */
const BATCH = 500;
const CONCURRENCY = 4;
/** Stop starting new reads after this long, leaving room under maxDuration. */
const TIME_BUDGET_MS = 45_000;
/** An account read within this window is not read again (two runs in a day, or a fresh connect). */
const FRESH_HOURS = 20;

type Due = Pick<AccountRow, "id" | "contributor_id" | "platform" | "external_id" | "handle" | "display_name" | "profile_url">;
type Admin = ReturnType<typeof createAdminClient>;
type Tally = { due: number; refreshed: number; failed: number; not_found: number; left: number; stopped: string | null };

/** The accounts of these platforms that are due, for public listings only. */
async function due(admin: Admin, platforms: string[], fresh: string) {
  return admin
    .from("contributor_social_accounts")
    .select("id, contributor_id, platform, external_id, handle, display_name, profile_url, contributors!inner(contributor_status, contributor_hidden, deleted_at)")
    .in("platform", platforms)
    .or(`last_synced_at.is.null,last_synced_at.lt.${fresh}`)
    .eq("contributors.contributor_status", "approved")
    .eq("contributors.contributor_hidden", false)
    .is("contributors.deleted_at", null)
    .order("last_synced_at", { ascending: true, nullsFirst: true })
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
  if (denied) return denied;
  const started = Date.now();
  const admin = createAdminClient();

  // Logins nobody finished: their sealed permission goes, whether or not Meta is still set up.
  const { error: pendingErr } = await admin.from("contributor_social_pending").delete().lt("expires_at", new Date(started).toISOString());
  if (pendingErr) console.error("[/api/cron/social-sync] pending cleanup", pendingErr.code);

  const key = youtubeApiKey();
  const meta = metaReady();
  const tiktok = tiktokReady();
  if (!key && !meta && !tiktok) return NextResponse.json({ skipped: "not_configured" });
  const fresh = new Date(started - FRESH_HOURS * 3_600_000).toISOString();
  const [ytRes, metaRes, ttRes] = await Promise.all([
    key ? due(admin, ["youtube"], fresh) : Promise.resolve(null),
    meta ? due(admin, ["facebook", "instagram"], fresh) : Promise.resolve(null),
    tiktok ? due(admin, ["tiktok"], fresh) : Promise.resolve(null),
  ]);
  const readErr = ytRes?.error ?? metaRes?.error ?? ttRes?.error;
  if (readErr) {
    console.error("[/api/cron/social-sync] read", readErr.code);
    return NextResponse.json({ error: "read_failed" }, { status: 500 });
  }

  // The platforms share the time budget, not their quotas: they run side by side.
  const [youtube, metaTally, tiktokTally, series] = await Promise.all([
    key ? drain(strip(ytRes?.data), (a) => refreshYouTube(admin, a, key), ["quota", "key_rejected"], started) : Promise.resolve(null),
    meta ? drain(strip(metaRes?.data), (a) => refreshMeta(admin, meta.cfg, meta.key, a), ["rate_limited"], started) : Promise.resolve(null),
    tiktok ? drain(strip(ttRes?.data), (a) => refreshTikTok(admin, tiktok.cfg, tiktok.key, a), ["rate_limited"], started) : Promise.resolve(null),
    key ? refreshSeriesVideos(admin, key, started + TIME_BUDGET_MS) : Promise.resolve(null),
  ]);
  const tally = { youtube: youtube ?? "not_configured", meta: metaTally ?? "not_configured", tiktok: tiktokTally ?? "not_configured", series: series ?? "not_configured" };
  console.info("[/api/cron/social-sync]", tally);
  return NextResponse.json(tally);
}
