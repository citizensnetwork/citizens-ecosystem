// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Moments (tracker P2-05, ADAPTED; migration 188): a short note that clears itself after a day.
//  ------------------------------------------------------------------
//  The data side only, with no React, so a test can feed it a stand-in for the signed-in Supabase client.
//  Table: public.moments. Row-level security is the wall: anyone reads a LIVE note, any signed-in person posts one as
//  themselves (mig 207; Contributors and citizens share the same cap/window), only the author (or an admin) takes one
//  down, and nobody can edit one. Calls run with the SIGNED-IN client (saved-lib.tsx pattern): no API route in between.
//  Public READ comes with GET /api/v1/contributors/<slug> -> data.moments and GET /api/citizens/<handle> -> data.moments.
//
//  Attention test (tracker Q4, D19 superseded 2026-12-17): no countdown, no public view count, no notification, no urgency ranking.
//  Unread gold ring lives on the Contributor avatar only (Explore / profile / card). Seen state is private:
//    signed-in → moment_views (RLS own-rows-only, mig 219); guests → device-local storage (SEEN_KEY).
//
//  Earlier notes: an ended note stays readable by its author (and an admin) only, until cleanup removes it a week after it ended, so
//  the owner's "Earlier notes" list is that window and nothing more. There is no public history and no other place a note is kept.
//
//  Public surface: window.CCMoments = { MAX_CHARS, MAX_LIVE, KEEP_DAYS, SEEN_KEY, titleOf, clean, size, check, live, ended,
//    listMine, listEarlier, post, takeDown, listViewed, markViewed, guestSeenIds, markGuestSeen,
//    hasUnread, hasUnreadListing, liveIdsFor, liveIdsForListing,
//    refreshLive, markContributorSeen, markListingSeen, onChange }.
// ════════════════════════════════════════════════════════════════════
const TABLE = 'moments';
const VIEWS = 'moment_views';
const COLS = 'id,body,image_url,created_at,expires_at,news_post_id';
const MAX_CHARS = 280;     // the database check (char_length between 1 and 280)
const MAX_LIVE = 5;        // the database trigger moments_cap
const MAX_URL = 500;       // the database check on image_url
const KEEP_DAYS = 7;       // cleanup deletes a note this long after it ended
const EARLIER_LIMIT = 30;
const SEEN_KEY = 'cc_moment_seen_v1';

/** Line breaks kept, other control characters turned into spaces, the ends trimmed. */
function clean(text) {
  return String(text == null ? '' : text)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .trim();
}
/** Characters the way the database counts them (a code point, so an emoji is one). */
function size(text: string) { return Array.from(String(text == null ? '' : text)).length; }
/** The first line of a note, short enough for a title, cut between two words. */
const TITLE = 60;
function titleOf(words: string) {
  const line = words.trim().split('\n')[0].trim();
  if (line.length <= TITLE) return line;
  const cut = line.slice(0, TITLE);
  return cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : TITLE) + '\u2026';
}
/** 'ok' | 'empty' | 'too_long' for what the person typed, after cleaning. */
function check(text) {
  const n = size(clean(text));
  if (n < 1) return 'empty';
  return n > MAX_CHARS ? 'too_long' : 'ok';
}
/** The notes that have not ended yet (a cached page can be a few minutes old), newest first, at most MAX_LIVE. */
function live(list, nowMs: number) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  return (Array.isArray(list) ? list : [])
    .filter((m) => m && m.id && typeof m.body === 'string' && m.body && Date.parse(m.expires_at) > now)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, MAX_LIVE);
}
/** The notes that have ended within the last `days` days, newest first. Pure: a page or a cached read can hold either kind. */
function ended(list, nowMs: number, days?: any) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  const since = now - (typeof days === 'number' ? days : KEEP_DAYS) * 86400000;
  return (Array.isArray(list) ? list : [])
    .filter((m) => m && m.id && typeof m.body === 'string' && m.body && Date.parse(m.expires_at) <= now && Date.parse(m.expires_at) > since)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

// Whose note is it? A person's own (`who` is their id) or an organisation's ({ contributorId }): exactly one of the two columns is set.
const whose = (who: string | { contributorId: string }): [string, string] => (typeof who === 'string' || !who ? ['author_id', who as string] : ['contributor_id', who.contributorId]);

/** One person's, or one organisation's, own live notes, newest first. Throws when the read fails. */
async function listMine(sb, who, nowIso?: any) {
  const { data, error } = await sb.from(TABLE).select(COLS).eq(...whose(who))
    .gt('expires_at', nowIso || new Date().toISOString()).order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

/** The signed-in person's own ended notes still inside the keep window, newest first. Row-level security hides others'. Throws on failure. */
async function listEarlier(sb, who, nowIso?: any) {
  const nowMs = nowIso ? Date.parse(nowIso) : Date.now();
  const { data, error } = await sb.from(TABLE).select(COLS).eq(...whose(who))
    .lte('expires_at', new Date(nowMs).toISOString())
    .gt('expires_at', new Date(nowMs - KEEP_DAYS * 86400000).toISOString())
    .order('created_at', { ascending: false }).limit(EARLIER_LIMIT);
  if (error) throw error;
  return ended(data, nowMs);
}

/**
 * Post one note as the signed-in person, or in the name of an organisation they own or edit (see whose). Resolves { status: 'posted', moment } | { status: 'empty' | 'too_long' }
 * (nothing was sent) | { status: 'limit' } (5 are already live) | { status: 'not_allowed' } (RLS denied — usually signed out).
 * Throws on any other failure. The expiry is the database's: it sets it, the caller never can. newsPostId: the post it is about.
 */
async function post(sb, who: string | { contributorId: string }, text, imageUrl, newsPostId?: string) {
  const verdict = check(text);
  if (verdict !== 'ok') return { status: verdict };
  const image = typeof imageUrl === 'string' && imageUrl && imageUrl.length <= MAX_URL ? imageUrl : null;
  const { data, error } = await sb.from(TABLE).insert(Object.assign({ [whose(who)[0]]: whose(who)[1], body: clean(text), image_url: image }, newsPostId ? { news_post_id: newsPostId } : null)).select(COLS).single();
  if (!error) {
    // the rings are on at once here, before the public list (cached for a minute) has it
    if (data && whose(who)[0] === 'contributor_id') { liveRows = [{ id: data.id, contributor_id: whose(who)[1] }].concat(liveRows); notify(); }
    return { status: 'posted', moment: data };
  }
  if (error.code === 'P0001' && String(error.message || '').indexOf('moments_limit') !== -1) return { status: 'limit' };
  if (error.code === '42501') return { status: 'not_allowed' };
  throw error;
}

/** Take one note down. Taking down what is already gone is success. Throws when the call fails. */
async function takeDown(sb, id) {
  const { error } = await sb.from(TABLE).delete().eq('id', id);
  if (error) throw error;
  const kept = liveRows.filter((m) => m && m.id !== id);
  if (kept.length !== liveRows.length) { liveRows = kept; notify(); }
}

/**
 * Signed-in viewer's private seen Moment ids (mig 219 moment_views). Returns a Set of moment id strings.
 * Throws when the read fails.
 */
async function listViewed(sb, viewerId) {
  const { data, error } = await sb.from(VIEWS).select('moment_id').eq('viewer_id', viewerId);
  if (error) throw error;
  return new Set((data || []).map((r) => r && r.moment_id).filter(Boolean));
}

/**
 * Mark Moments as read for the signed-in viewer (upsert-ish: ignore unique conflicts).
 * ids: string | string[]. Resolves when done; throws on unexpected failure.
 */
async function markViewed(sb, viewerId, ids) {
  const list = (Array.isArray(ids) ? ids : [ids]).filter((id) => typeof id === 'string' && id);
  if (!list.length || !viewerId) return;
  const rows = list.map((moment_id) => ({ viewer_id: viewerId, moment_id }));
  const { error } = await sb.from(VIEWS).upsert(rows, { onConflict: 'viewer_id,moment_id', ignoreDuplicates: true });
  if (error) throw error;
}

/** Guest device-local seen Moment ids. Never talks to the server. */
function guestSeenIds() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SEEN_KEY) : null;
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.filter((id) => typeof id === 'string') : []);
  } catch (e) {
    return new Set();
  }
}

/** Record guest seen Moment ids in localStorage. Caps at 200 ids (oldest dropped). */
function markGuestSeen(ids) {
  const list = (Array.isArray(ids) ? ids : [ids]).filter((id) => typeof id === 'string' && id);
  if (!list.length) return guestSeenIds();
  const next = guestSeenIds();
  for (let i = 0; i < list.length; i++) next.add(list[i]);
  const arr = Array.from(next).slice(-200);
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(SEEN_KEY, JSON.stringify(arr));
  } catch (e) { /* quota / private mode */ }
  return new Set(arr);
}

// ── Live + unread (avatar / listing pin ring) ────────────────────
// liveRows: [{ id, contributor_id, about_place_id?, about_event_id? }] from GET /api/v1/moments/live
// seenIds: private Set (signed-in moment_views ∪ guest localStorage)
// Default: unread → Contributor avatar. When about_* is set (mig 220), unread → that pin only.
interface LiveRow { id: string; contributor_id: string; about_place_id?: string | null; about_event_id?: string | null }
let liveRows: LiveRow[] = [];
let seenIds = new Set();
const listeners = [];

function notify() { for (let i = 0; i < listeners.length; i++) { try { listeners[i](); } catch (e) { /* */ } } }
function onChange(fn: Fn) {
  if (typeof fn !== 'function') return function () {};
  listeners.push(fn);
  return function () {
    const i = listeners.indexOf(fn);
    if (i >= 0) listeners.splice(i, 1);
  };
}

function isNarrowed(m) {
  return !!(m && (m.about_place_id || m.about_event_id));
}

/** Unread live Moment for this Contributor that is NOT narrowed to a listing. */
function hasUnread(contributorId) {
  if (!contributorId) return false;
  for (let i = 0; i < liveRows.length; i++) {
    const m = liveRows[i];
    if (m && m.contributor_id === contributorId && !isNarrowed(m) && !seenIds.has(m.id)) return true;
  }
  return false;
}

/** Unread live Moment narrowed to this Place or Event id. */
function hasUnreadListing(listingId) {
  if (!listingId) return false;
  for (let i = 0; i < liveRows.length; i++) {
    const m = liveRows[i];
    if (!m || seenIds.has(m.id)) continue;
    if (m.about_place_id === listingId || m.about_event_id === listingId) return true;
  }
  return false;
}

function liveIdsFor(contributorId) {
  return liveRows.filter((m) => m && m.contributor_id === contributorId).map((m) => m.id);
}

function liveIdsForListing(listingId) {
  return liveRows
    .filter((m) => m && (m.about_place_id === listingId || m.about_event_id === listingId))
    .map((m) => m.id);
}

/** Merge guest + optional signed-in views, then fetch /api/v1/moments/live. */
async function refreshLive(opts) {
  opts = opts || {};
  seenIds = guestSeenIds();
  if (opts.sb && opts.viewerId) {
    try {
      const server = await listViewed(opts.sb, opts.viewerId);
      server.forEach((id) => seenIds.add(id));
    } catch (e) { /* keep guest set */ }
  }
  const base = (opts.baseUrl != null ? opts.baseUrl : ((typeof window !== 'undefined' && window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || ''));
  try {
    const res = await fetch(base + '/api/v1/moments/live');
    if (!res.ok) { liveRows = []; notify(); return liveRows; }
    const json = await res.json();
    const rows = json && json.data && Array.isArray(json.data.moments) ? json.data.moments : [];
    liveRows = rows.filter((m) => m && typeof m.id === 'string' && typeof m.contributor_id === 'string').map((m) => ({
      id: m.id,
      contributor_id: m.contributor_id,
      about_place_id: typeof m.about_place_id === 'string' ? m.about_place_id : null,
      about_event_id: typeof m.about_event_id === 'string' ? m.about_event_id : null,
    }));
  } catch (e) {
    liveRows = [];
  }
  notify();
  return liveRows;
}

/**
 * Mark this Contributor's live Moments as read for this viewer.
 * Prefer opts.ids (Moment ids on the screen); else every live id we know for contributorId.
 */
async function markContributorSeen(contributorId, opts) {
  opts = opts || {};
  const fromOpts = Array.isArray(opts.ids) ? opts.ids.filter((id) => typeof id === 'string' && id) : [];
  const ids = fromOpts.length ? fromOpts : liveIdsFor(contributorId);
  if (!ids.length) return;
  if (opts.sb && opts.viewerId) {
    try { await markViewed(opts.sb, opts.viewerId, ids); } catch (e) { /* guest fallback below */ }
  }
  markGuestSeen(ids);
  for (let i = 0; i < ids.length; i++) seenIds.add(ids[i]);
  notify();
}

/** Mark live Moments narrowed to this Place/Event as read. */
async function markListingSeen(listingId, opts) {
  opts = opts || {};
  const fromOpts = Array.isArray(opts.ids) ? opts.ids.filter((id) => typeof id === 'string' && id) : [];
  const ids = fromOpts.length ? fromOpts : liveIdsForListing(listingId);
  if (!ids.length) return;
  if (opts.sb && opts.viewerId) {
    try { await markViewed(opts.sb, opts.viewerId, ids); } catch (e) { /* guest fallback below */ }
  }
  markGuestSeen(ids);
  for (let i = 0; i < ids.length; i++) seenIds.add(ids[i]);
  notify();
}

export const CCMoments = {
  MAX_CHARS, MAX_LIVE, KEEP_DAYS, SEEN_KEY, titleOf,
  clean, size, check, live, ended, listMine, listEarlier, post, takeDown,
  listViewed, markViewed, guestSeenIds, markGuestSeen,
  hasUnread, hasUnreadListing, liveIdsFor, liveIdsForListing,
  refreshLive, markContributorSeen, markListingSeen, onChange,
};
window.CCMoments = CCMoments;
