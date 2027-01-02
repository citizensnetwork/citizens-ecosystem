/**
 * POST /api/contributor/[handle]/series/youtube  { input }
 *
 * What a pasted YouTube link holds, for a playlist or a course somebody is making (migration 240): every video of a playlist in its
 * own order, or the one video. Only looks; nothing is stored here. What is kept is saved by the person's own session under RLS
 * (save_series), and read again from YouTube every week (lib/series/refresh.ts).
 *
 * For whoever may edit the listing: its owner, its editors, and an admin with a grant. The key stays on the server.
 */
import { NextRequest, NextResponse } from "next/server";
import { getRouteAuth } from "@/lib/supabase/route";
import { checkDashboardAccess } from "@/lib/dashboard/access";
import { canEditListingContent } from "@/lib/dashboard/permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { YouTubeError, parseYouTubeList, videosOf } from "@/lib/social/youtube";
import { youtubeApiKey } from "@/lib/social/accounts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A long playlist costs 9 of the 10,000 units a day: limited for each listing and each person. */
const LOOK_LIMIT = { limit: 40, windowMs: 3_600_000 };

const json = (body: unknown, status = 200, headers?: Record<string, string>) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

/** Fixed codes: the screen has the words (MapV2Strings.seriesEdit.paste). */
const STATUS: Record<string, number> = { not_found: 404, quota: 503, key_rejected: 503, unavailable: 502 };

export async function POST(request: NextRequest, { params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const access = await checkDashboardAccess(handle, request);
  if (!access.hasAccess || !canEditListingContent(access)) return json({ error: "denied" }, 403);
  const { user } = await getRouteAuth(request);
  if (!user) return json({ error: "denied" }, 401);

  let input: unknown = null;
  try {
    input = ((await request.json()) as { input?: unknown } | null)?.input;
  } catch {
    input = null;
  }
  const ref = parseYouTubeList(input);
  if (!ref) return json({ error: "not_a_link" }, 422);
  const key = youtubeApiKey();
  if (!key) return json({ error: "unavailable" }, 503);

  for (const who of [`series-look:${access.contributorId}`, `series-look:${user.id}`]) {
    const rl = await checkRateLimit(who, LOOK_LIMIT);
    if (!rl.success) return json({ error: "slow_down" }, 429, { "Retry-After": Math.ceil(rl.resetMs / 1000).toString() });
  }

  try {
    const found = await videosOf(ref, key);
    const videos = found.videos.filter((v) => v.plays).map(({ id, title, channel, seconds }) => ({ id, title, channel, seconds }));
    return json({ title: found.title, videos, left_out: found.videos.length - videos.length, more: found.more });
  } catch (e) {
    const code = e instanceof YouTubeError ? e.code : "unavailable";
    return json({ error: code }, STATUS[code] ?? 502);
  }
}
