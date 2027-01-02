/**
 * The daily refresh of the YouTube videos inside playlists and courses (series_items, migration 240), part of /api/cron/social-sync.
 *
 * YouTube's developer policies (III.E.4) let an app keep what its API said for 30 days. Every video is asked about again well
 * inside that, oldest first. One that YouTube no longer answers about, or no longer plays on other sites, is marked `yt_gone`
 * and its YouTube words go: its page says so in Connect's own words. One that comes back is unmarked. 1 unit for every 50 videos.
 */
import type { createAdminClient } from "@/lib/supabase/admin";
import { YouTubeError, readVideos } from "@/lib/social/youtube";

/** Asked about again after a week: a run that fails has three more weeks to succeed. */
export const STALE_DAYS = 7;
const ROWS = 1000;
const PAGE = 50;
/** Kept where a title has to stand (the table asks for one) once YouTube's own is gone. */
export const GONE_TITLE = "Not on YouTube any more";

export type SeriesTally = { due: number; refreshed: number; gone: number; stopped: string | null };

export async function refreshSeriesVideos(admin: ReturnType<typeof createAdminClient>, key: string, until: number, now: number = Date.now()): Promise<SeriesTally> {
  const tally: SeriesTally = { due: 0, refreshed: 0, gone: 0, stopped: null };
  const { data, error } = await admin
    .from("series_items")
    .select("youtube_id")
    .not("youtube_id", "is", null)
    .lt("checked_at", new Date(now - STALE_DAYS * 86_400_000).toISOString())
    .order("checked_at", { ascending: true })
    .limit(ROWS);
  if (error) {
    console.error("[series] read", error.code);
    return { ...tally, stopped: "read_failed" };
  }
  const ids = [...new Set((data ?? []).map((r) => String(r.youtube_id)))];
  tally.due = ids.length;
  for (let at = 0; at < ids.length && Date.now() < until; at += PAGE) {
    const some = ids.slice(at, at + PAGE);
    let read: Awaited<ReturnType<typeof readVideos>>;
    try {
      read = await readVideos(some, key);
    } catch (e) {
      tally.stopped = e instanceof YouTubeError ? e.code : "unavailable";
      return tally;
    }
    const checked_at = new Date().toISOString();
    await Promise.all(some.map(async (id) => {
      const v = read.get(id);
      const row = v && v.plays
        ? { yt_title: v.title, yt_channel: v.channel, seconds: v.seconds, yt_gone: false, checked_at }
        : { yt_title: GONE_TITLE, yt_channel: "", yt_gone: true, checked_at };
      const { error: failed } = await admin.from("series_items").update(row).eq("youtube_id", id);
      if (failed) { console.error("[series] update", failed.code); return; }
      if (v && v.plays) tally.refreshed++; else tally.gone++;
    }));
  }
  return tally;
}
