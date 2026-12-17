// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Moments (tracker P2-05, ADAPTED; migration 188): a short note that clears itself after a day.
//  ------------------------------------------------------------------
//  The data side only, with no React, so a test can feed it a stand-in for the signed-in Supabase client.
//  Table: public.moments. Row-level security is the wall: anyone reads a LIVE note, any signed-in person posts one as
//  themselves (mig 207; Contributors and citizens share the same cap/window), only the author (or an admin) takes one
//  down, and nobody can edit one. Calls run with the SIGNED-IN client (saved-lib.jsx pattern): no API route in between.
//  Public READ comes with GET /api/v1/contributors/<slug> -> data.moments and GET /api/citizens/<handle> -> data.moments.
//
//  Attention test (tracker Q4, D19 superseded 2026-12-17): no countdown, no public view count, no notification, no urgency ranking.
//  Unread gold ring lives on the Contributor avatar only (Explore / profile / card) — not in this lib. Seen state is private
//  (signed-in moment_views / guest device-local); this file still does not record views.
//
//  Earlier notes: an ended note stays readable by its author (and an admin) only, until cleanup removes it a week after it ended, so
//  the owner's "Earlier notes" list is that window and nothing more. There is no public history and no other place a note is kept.
//
//  Public surface: window.CCMoments = { MAX_CHARS, MAX_LIVE, KEEP_DAYS, clean, size, check, live, ended, listMine, listEarlier, post, takeDown }.
// ════════════════════════════════════════════════════════════════════
(function () {
  const TABLE = 'moments';
  const COLS = 'id,body,image_url,created_at,expires_at';
  const MAX_CHARS = 280;     // the database check (char_length between 1 and 280)
  const MAX_LIVE = 5;        // the database trigger moments_cap
  const MAX_URL = 500;       // the database check on image_url
  const KEEP_DAYS = 7;       // cleanup deletes a note this long after it ended
  const EARLIER_LIMIT = 30;

  /** Line breaks kept, other control characters turned into spaces, the ends trimmed. */
  function clean(text) {
    return String(text == null ? '' : text)
      .replace(/\r\n?/g, '\n')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
      .trim();
  }
  /** Characters the way the database counts them (a code point, so an emoji is one). */
  function size(text) { return Array.from(String(text == null ? '' : text)).length; }
  /** 'ok' | 'empty' | 'too_long' for what the person typed, after cleaning. */
  function check(text) {
    const n = size(clean(text));
    if (n < 1) return 'empty';
    return n > MAX_CHARS ? 'too_long' : 'ok';
  }
  /** The notes that have not ended yet (a cached page can be a few minutes old), newest first, at most MAX_LIVE. */
  function live(list, nowMs) {
    const now = typeof nowMs === 'number' ? nowMs : Date.now();
    return (Array.isArray(list) ? list : [])
      .filter((m) => m && m.id && typeof m.body === 'string' && m.body && Date.parse(m.expires_at) > now)
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .slice(0, MAX_LIVE);
  }
  /** The notes that have ended within the last `days` days, newest first. Pure: a page or a cached read can hold either kind. */
  function ended(list, nowMs, days) {
    const now = typeof nowMs === 'number' ? nowMs : Date.now();
    const since = now - (typeof days === 'number' ? days : KEEP_DAYS) * 86400000;
    return (Array.isArray(list) ? list : [])
      .filter((m) => m && m.id && typeof m.body === 'string' && m.body && Date.parse(m.expires_at) <= now && Date.parse(m.expires_at) > since)
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  }

  /** The signed-in Contributor's own live notes, newest first. Throws when the read fails. */
  async function listMine(sb, userId, nowIso) {
    const { data, error } = await sb.from(TABLE).select(COLS).eq('contributor_id', userId)
      .gt('expires_at', nowIso || new Date().toISOString()).order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }

  /** The signed-in person's own ended notes still inside the keep window, newest first. Row-level security hides others'. Throws on failure. */
  async function listEarlier(sb, userId, nowIso) {
    const nowMs = nowIso ? Date.parse(nowIso) : Date.now();
    const { data, error } = await sb.from(TABLE).select(COLS).eq('contributor_id', userId)
      .lte('expires_at', new Date(nowMs).toISOString())
      .gt('expires_at', new Date(nowMs - KEEP_DAYS * 86400000).toISOString())
      .order('created_at', { ascending: false }).limit(EARLIER_LIMIT);
    if (error) throw error;
    return ended(data, nowMs);
  }

  /**
   * Post one note as the signed-in person. Resolves { status: 'posted', moment } | { status: 'empty' | 'too_long' }
   * (nothing was sent) | { status: 'limit' } (5 are already live) | { status: 'not_allowed' } (RLS denied — usually signed out).
   * Throws on any other failure. The expiry is the database's: it sets it, the caller never can.
   */
  async function post(sb, userId, text, imageUrl) {
    const verdict = check(text);
    if (verdict !== 'ok') return { status: verdict };
    const image = typeof imageUrl === 'string' && imageUrl && imageUrl.length <= MAX_URL ? imageUrl : null;
    const { data, error } = await sb.from(TABLE).insert({ contributor_id: userId, body: clean(text), image_url: image }).select(COLS).single();
    if (!error) return { status: 'posted', moment: data };
    if (error.code === 'P0001' && String(error.message || '').indexOf('moments_limit') !== -1) return { status: 'limit' };
    if (error.code === '42501') return { status: 'not_allowed' };
    throw error;
  }

  /** Take one note down. Taking down what is already gone is success. Throws when the call fails. */
  async function takeDown(sb, id) {
    const { error } = await sb.from(TABLE).delete().eq('id', id);
    if (error) throw error;
  }

  window.CCMoments = { MAX_CHARS, MAX_LIVE, KEEP_DAYS, clean, size, check, live, ended, listMine, listEarlier, post, takeDown };
})();
