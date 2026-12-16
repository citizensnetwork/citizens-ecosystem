/**
 * Listing automation, Phase 2: which sources the Reader should look at now.
 *
 * Pure (no I/O), so every rule is unit-tested. GET /api/automation/sources narrows the rows in
 * the database and then hands them here, and this is the final word: a source that is off, of
 * a kind the Reader cannot read, at a non-https address, belonging to a Contributor who is not
 * eligible (lib/automation/eligibility.ts), or checked recently never leaves the server.
 */

import { READABLE_SOURCE_KINDS, httpsUrlOrNull, type SourceKind } from "@/lib/automation/suggestions";

/** A daily run drifts a little, so "due" is a bit under 24 hours. */
export const SOURCE_DUE_AFTER_HOURS = 20;
/** At most this many sources per run; the oldest-checked come first, the rest wait a day. */
export const MAX_SOURCES_PER_RUN = 200;

export type SourceRow = {
  id: string;
  contributor_id: string;
  kind: string;
  url: string;
  enabled: boolean;
  last_checked_at: string | null;
  last_status: string | null;
};

/** An upcoming livestream of a connected YouTube channel, as the Reader is given it (migration 209). */
export type ReaderLivestream = { title: string; url: string; start: string };

/** What the Reader is told about a source. No private data: no names, no emails, no consent detail. */
export type ReaderSource = {
  source_id: string;
  contributor_id: string;
  kind: SourceKind;
  url: string;
  last_status: string | null;
  /**
   * YouTube sources only: the connected channel's upcoming livestreams, soonest first, read by
   * Connect with its own key (the Reader cannot read YouTube). null when the listing has no
   * connected channel, so the Reader can say so.
   */
  youtube_live?: ReaderLivestream[] | null;
};

/** At most this many livestreams per source per run (the Reader's per-source item cap is 20). */
export const MAX_LIVESTREAMS_PER_SOURCE = 10;

/**
 * Give each YouTube source its channel's upcoming livestreams. `connected` holds the Contributors
 * with a connected channel; `upcoming` their cached live_upcoming items (any order). A start that is
 * not in the future, or not a date, is left out. Other kinds are returned unchanged.
 */
export function attachYouTubeLive(
  sources: readonly ReaderSource[],
  connected: ReadonlySet<string>,
  upcoming: readonly { contributor_id: string; title: string; url: string; starts_at: string | null }[],
  now: Date,
): ReaderSource[] {
  const byContributor = new Map<string, ReaderLivestream[]>();
  const future = upcoming
    .map((u) => ({ u, t: Date.parse(u.starts_at ?? "") }))
    .filter(({ t }) => Number.isFinite(t) && t > now.getTime())
    .sort((a, b) => a.t - b.t);
  for (const { u, t } of future) {
    const list = byContributor.get(u.contributor_id) ?? [];
    if (list.length < MAX_LIVESTREAMS_PER_SOURCE) list.push({ title: u.title, url: u.url, start: new Date(t).toISOString() });
    byContributor.set(u.contributor_id, list);
  }
  return sources.map((s) =>
    s.kind !== "youtube"
      ? s
      : { ...s, youtube_live: connected.has(s.contributor_id) ? (byContributor.get(s.contributor_id) ?? []) : null },
  );
}

/** The instant before which a check counts as stale. */
export function dueCutoff(now: Date): Date {
  return new Date(now.getTime() - SOURCE_DUE_AFTER_HOURS * 3_600_000);
}

/** Never checked (or an unreadable time), or last checked more than SOURCE_DUE_AFTER_HOURS ago. */
export function isDue(lastCheckedAt: string | null | undefined, now: Date): boolean {
  if (!lastCheckedAt) return true;
  const t = Date.parse(lastCheckedAt);
  if (!Number.isFinite(t)) return true;
  return t < dueCutoff(now).getTime();
}

const checkedAt = (row: SourceRow): number => {
  const t = row.last_checked_at ? Date.parse(row.last_checked_at) : Number.NaN;
  return Number.isFinite(t) ? t : Number.NEGATIVE_INFINITY;
};

/**
 * Of `rows`, the sources to read now, oldest check first (never-checked first of all), then by id
 * so the order is stable. A source id seen twice is kept once. At most `cap`.
 */
export function pickDueSources(
  rows: readonly SourceRow[],
  eligibleContributors: ReadonlySet<string>,
  now: Date,
  cap: number = MAX_SOURCES_PER_RUN,
): ReaderSource[] {
  const seen = new Set<string>();
  const picked: { row: SourceRow; url: string }[] = [];
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    if (row.enabled !== true || !(READABLE_SOURCE_KINDS as readonly string[]).includes(row.kind)) continue;
    if (!eligibleContributors.has(row.contributor_id) || !isDue(row.last_checked_at, now)) continue;
    const url = httpsUrlOrNull(row.url);
    if (!url) continue;
    seen.add(row.id);
    picked.push({ row, url });
  }
  picked.sort((a, b) => checkedAt(a.row) - checkedAt(b.row) || (a.row.id < b.row.id ? -1 : a.row.id > b.row.id ? 1 : 0));
  return picked.slice(0, Math.max(0, cap)).map(({ row, url }) => ({
    source_id: row.id,
    contributor_id: row.contributor_id,
    kind: row.kind as SourceKind,
    url,
    last_status: row.last_status,
  }));
}
