/**
 * GET /api/cron/social-sync — the daily refresh of connected YouTube channels (migration 209).
 *
 * Who calls it: a Vercel Cron (apps/connect/vercel.json) at 03:41 UTC, before the Reader's run at
 * 04:23 UTC, so the Reader's livestream suggestions come from a fresh read. Guarded by CRON_SECRET
 * (lib/cronAuth.ts: 503 without one, 401 for anyone else).
 *
 * Reads the channels synced longest ago first (never-synced first), only for listings that are
 * public (approved, not hidden, not deleted), at most BATCH per run, a few at a time, and stops
 * starting new reads near the time limit. A quota or key refusal stops the run at once: the rest
 * keeps its old items and is first in line tomorrow. Each channel costs 3 units of the 10,000 a day.
 *
 * Nothing about a listing is logged; the answer is counts only.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { denyUnlessCron } from "@/lib/cronAuth";
import { refreshYouTube, youtubeApiKey, type AccountRow } from "@/lib/social/accounts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Channels per run. 3 units each, so a full run uses about 1,500 of the 10,000 daily units. */
const BATCH = 500;
const CONCURRENCY = 4;
/** Stop starting new reads after this long, leaving room under maxDuration. */
const TIME_BUDGET_MS = 45_000;
/** A channel read within this window is not read again (two runs in a day, or a fresh connect). */
const FRESH_HOURS = 20;

type Due = Pick<AccountRow, "id" | "contributor_id" | "external_id">;

export async function GET(request: Request) {
  const denied = denyUnlessCron(request, "/api/cron/social-sync");
  if (denied) return denied;
  const key = youtubeApiKey();
  if (!key) return NextResponse.json({ skipped: "youtube_not_configured" });

  const started = Date.now();
  const admin = createAdminClient();
  const fresh = new Date(started - FRESH_HOURS * 3_600_000).toISOString();
  const { data, error } = await admin
    .from("contributor_social_accounts")
    .select("id, contributor_id, external_id, profiles!inner(role, contributor_status, contributor_hidden, deleted_at)")
    .eq("platform", "youtube")
    .or(`last_synced_at.is.null,last_synced_at.lt.${fresh}`)
    .eq("profiles.role", "contributor")
    .eq("profiles.contributor_status", "approved")
    .eq("profiles.contributor_hidden", false)
    .is("profiles.deleted_at", null)
    .order("last_synced_at", { ascending: true, nullsFirst: true })
    .limit(BATCH);
  if (error) {
    console.error("[/api/cron/social-sync] read", error.code);
    return NextResponse.json({ error: "read_failed" }, { status: 500 });
  }

  const queue = ((data ?? []) as Due[]).map(({ id, contributor_id, external_id }) => ({ id, contributor_id, external_id }));
  const tally = { due: queue.length, refreshed: 0, failed: 0, not_found: 0, left: 0, stopped: null as string | null };
  let next = 0;

  async function worker() {
    while (next < queue.length && !tally.stopped && Date.now() - started < TIME_BUDGET_MS) {
      const account = queue[next++];
      const r = await refreshYouTube(admin, account, key as string);
      if (r.ok) tally.refreshed++;
      else if (r.code === "not_found") tally.not_found++;
      else {
        tally.failed++;
        if (r.code === "quota" || r.code === "key_rejected") tally.stopped = r.code;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
  tally.left = queue.length - next;

  console.info("[/api/cron/social-sync]", tally);
  return NextResponse.json(tally);
}
