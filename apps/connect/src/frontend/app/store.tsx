// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — app store (state + actions + tiny router)
// ════════════════════════════════════════════════════════════════════
const W = window.WORLD; // words and categories of this world (engine-world.js)
const { createContext, useContext, useState, useCallback, useRef, useEffect, useMemo } = React;
const AppCtx = createContext(null);

const today = () => new Date().toISOString().slice(0, 10);
const uid = (p: string) => p + Math.random().toString(36).slice(2, 7);

// Real (DB) ids are UUIDs; mock prototype ids ('e1','p1',…) are not. Only real
// ids may be written through to the API — mock entities stay local-only during
// the mock→real data migration (e.g. places are still mock this phase).
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isRealId = (id) => typeof id === 'string' && UUID_RE.test(id);

// The route table (routes.tsx) is the one place that knows which URL belongs to
// which screen; nothing here writes a path string by hand.
const ROUTES = window.CC_ROUTES;
// The app may be served under a prefix on a shared domain (/citizens/connect, C39); the route table
// only knows APP-RELATIVE paths. These two are the only crossings in this file, so nothing below
// adds or removes the prefix by hand. Both are no-ops when no prefix is configured.
//   appPath()  the address bar's path as the table sees it ('/e/<id>'), or null outside the prefix
//   appUrl(p)  an app-relative path as the address-bar / link path ('/citizens/connect/e/<id>')
const appPath = () => ROUTES.stripBase(window.location.pathname, ROUTES.BASE_PATH);
const appUrl = ROUTES.appUrl;
// appPath() plus the query string: the form safeReturnPath takes; null outside the prefix.
const appHere = () => { const p = appPath(); return p === null ? null : p + window.location.search; };
const HOME_NAV = { page: 'home', params: {} };
// JSON-safe copy of a nav for history.state (pushState structured-clones it).
const plainNav = (n) => {
  try { return { page: n.page, params: JSON.parse(JSON.stringify(n.params || {})) }; } catch (e) { return HOME_NAV; }
};
// The title the page came with, when the build or the server wrote one for this very screen: the page names its own address (canonical).
// Another screen served the same file (Settings, say) is not the one it names, and says its title itself.
function servedTitle() {
  const link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  const named = link && ROUTES.routeFromAppLink(link.href);
  const path = appPath() || '';
  const here = ROUTES.navFromPath(path, '');
  return named && here.ok && named.canonical === here.canonical ? { path, title: document.title } : null;
}
const SERVED = servedTitle();

// Where the address bar says we are on page load (a deep link, or a refresh), plus
// the history.state we stamped on this entry if it is a reload of a screen we opened.
function readBootRoute() {
  try {
    const r = ROUTES.navFromPath(appPath(), window.location.search);
    const st = window.history && window.history.state;
    return { ...r, state: st && st.cc ? st : null };
  } catch (e) {
    return { ok: true, nav: HOME_NAV, canonical: '/', legacy: false, state: null };
  }
}
// After a Google sign-in the browser comes back to the site ROOT (a fixed,
// allow-listed redirect). The screen the person was on is carried across in
// sessionStorage, written by stashReturnPath() and read ONCE by takeReturnPath().
// Both ends go through routes.tsx safeReturnPath, so only a known app path (never
// a host, scheme or query string) can ever come back out.
const RETURN_KEY = 'cc_return_to';
const RETURN_MAX_AGE_MS = 60 * 60 * 1000;
function stashReturnPath() {
  try {
    const path = ROUTES.safeReturnPath(appHere());
    if (path && path !== '/') sessionStorage.setItem(RETURN_KEY, JSON.stringify({ p: path, t: Date.now() }));
    else sessionStorage.removeItem(RETURN_KEY);
  } catch (e) { /* storage blocked: we just land on the map after sign-in */ }
}
function takeReturnPath() {
  try {
    const raw = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    const v = raw ? JSON.parse(raw) : null;
    if (!v || typeof v.t !== 'number' || Date.now() - v.t > RETURN_MAX_AGE_MS) return null;
    return ROUTES.safeReturnPath(v.p);
  } catch (e) { return null; }
}

// The organisation on screen, when the signed-in person owns it. A person can own several, so the API is told which one is meant
// (src/lib/contributors/own.ts). Set by the store on every render; null for anyone else.
let actingAs = null;
const actingHeader = () => (actingAs ? { 'x-contributor-id': actingAs } : {});

// Authenticated cross-origin fetch to the API. The static frontend's Supabase
// session lives in localStorage (no cookie), so authenticated mutations must
// carry the access token as a Bearer header (see src/lib/supabase/route.ts).
async function authedFetch(path: string, opts?: any) {
  opts = opts || {};
  const base = (window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || '';
  const token = window.CC_AUTH ? await window.CC_AUTH.getAccessToken() : null;
  const headers = Object.assign({ 'Content-Type': 'application/json' }, actingHeader(), opts.headers || {});
  if (token) headers['Authorization'] = 'Bearer ' + token;
  return fetch(base + path, Object.assign({}, opts, { headers }));
}

// Upload a real image file → Supabase Storage, returning its public URL. Paths by scope:
//   • 'avatar'                      → POST /api/avatar; persists profiles.avatar_url
//   • 'cover'                       → POST /api/cover; sets profiles.cover_photo_urls[0]
//   • 'contributor-cover'           → POST /api/contributor/cover-photos (approved only)
//   • 'event-cover' | 'place-cover' → signed upload URL, then Storage (one hop)
// Requires a real signed-in user (Bearer). In demo / unconfigured mode there is no
// token, so we throw a friendly error and the caller keeps the stock/URL options.
async function uploadImage(file, opts) {
  opts = opts || {};
  const scope = opts.scope || 'event-cover';
  if (!window.CC_AUTH) throw new Error('Sign in to upload your own photo.');
  const token = await window.CC_AUTH.getAccessToken();
  if (!token) throw new Error('Sign in to upload your own photo.');
  const base = (window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || '';
  // a photo straight from a phone's camera is too large to send as it is (photo-lib.tsx)
  if (scope !== 'profile-video') file = await window.CCPhoto.shrink(file);
  const readErr = async (res, fallback: string) => {
    const body = await res.json().catch(() => ({}));
    return new Error((body && body.error) || fallback);
  };

  if (scope === 'avatar') {
    const fd = new FormData();
    fd.append('file', file);
    // NB: do NOT set Content-Type — the browser adds the multipart boundary itself.
    const res = await fetch(base + '/api/avatar', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: fd,
    });
    if (!res.ok) throw await readErr(res, 'Could not upload your photo. Please try again.');
    return (await res.json()).avatar_url;
  }

  if (scope === 'cover') {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch(base + '/api/cover', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: fd,
    });
    if (!res.ok) throw await readErr(res, 'Could not upload your cover photo. Please try again.');
    return (await res.json()).cover_url;
  }

  if (scope === 'profile-video') {
    // Client checks duration (≈60s). Server validates type/size and writes profile_video_url.
    const duration = await new Promise<number>((resolve, reject) => {
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.onloadedmetadata = () => {
        const d = v.duration;
        try { URL.revokeObjectURL(v.src); } catch (e) { /* */ }
        resolve(d);
      };
      v.onerror = () => reject(new Error('That file does not look like a video.'));
      v.src = URL.createObjectURL(file);
    });
    if (!(duration > 0) || duration > 65) {
      throw new Error('Keep your intro under about a minute (60 seconds).');
    }
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch(base + '/api/profile-video', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: fd,
    });
    if (!res.ok) throw await readErr(res, 'Could not upload your intro video. Please try again.');
    return (await res.json()).profile_video_url;
  }

  if (scope === 'contributor-cover') {
    const fd = new FormData();
    fd.append('file', file);
    if (opts.caption) fd.append('caption', opts.caption);
    if (opts.first) fd.append('first', '1');
    // NB: do NOT set Content-Type — the browser adds the multipart boundary itself.
    const res = await fetch(base + '/api/contributor/cover-photos', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, ...actingHeader() }, body: fd,
    });
    if (!res.ok) throw await readErr(res, 'Could not upload your cover photo. Please try again.');
    return (await res.json()).photos;
  }

  // Cover scopes: mint a signed upload URL, then push the bytes to Storage directly.
  // Gallery tiles on create/edit also use cover scopes (no entityId yet); metadata
  // lands in event_photos / place_media after the listing row exists (Slice C).
  const body: Record<string, any> = { scope, filename: file.name, contentType: file.type, size: file.size };
  if (opts.entityId) body.entityId = opts.entityId;
  const signRes = await authedFetch('/api/media/upload', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  if (!signRes.ok) throw await readErr(signRes, 'Could not start the upload. Please try again.');
  const { bucket, path, token: uploadToken, publicUrl } = await signRes.json();
  const { error } = await window.CC_AUTH.supabase.storage.from(bucket).uploadToSignedUrl(path, uploadToken, file);
  if (error) throw new Error('Upload failed. Please try again.');
  return publicUrl;
}

/** A web address as saved: https:// put in front of a bare one, null when empty. */
const webAddress = (v) => { const t = String(v == null ? '' : v).trim(); return t ? (/^https?:\/\//i.test(t) ? t : 'https://' + t) : null; };

const DETAILS_LOST = 'It is saved, but not its tags, what it costs or what is good to know. Please try again.';
const TAGS_LOST = 'It is saved, but not its tags. Please try again.';

// The columns the other dates of an event share with the first (addDates).
const SAME_ON_EACH_DATE = ['title', 'description', 'category', 'location', 'created_by', 'contributor_id', 'image_url', 'website_url', 'volunteer_openings', 'attendees_visible',
  'latitude', 'longitude', 'place_id', 'purpose', 'bring_items', 'lets_starter', 'is_recurring', 'recurring_pattern', 'max_attendees'];

/**
 * The other dates of one event: an event of its own for each, at the same time of day, so each has its own page and guest list.
 * The database tells followers about every new public event. They hear about this one once: the others go in unlisted and are listed
 * in one step after, which tells nobody. Whatever could not be listed is taken out again, so nothing half made stays behind.
 * Returns the rows that are up, as the app holds them ([] when it failed).
 */
async function addDates(first, days, form, userId) {
  const sb = window.CC_SUPABASE;
  const start = new Date(first.date);
  const length = first.end_time ? new Date(first.end_time).getTime() - start.getTime() : 0;
  const on = (day) => new Date(day + 'T' + to24(start));
  const rows = days.map((day) => {
    const row = { date: on(day).toISOString(), end_time: length ? new Date(on(day).getTime() + length).toISOString() : null, visibility: 'private' };
    SAME_ON_EACH_DATE.concat(Object.values(window.DATA.SOCIAL_COLUMNS.event)).forEach((k) => { if (first[k] !== undefined && first[k] !== null) row[k] = first[k]; });
    return row;
  });
  const made = await sb.from('events').insert(rows).select('id');
  if (made.error) { console.warn('[addDates]', made.error); return []; }
  const ids = (made.data || []).map((r) => r.id);
  const listed = await sb.from('events').update({ visibility: 'public' }).in('id', ids).select('*');
  const up = new Set((listed.data || []).map((r) => r.id));
  const left = ids.filter((id) => !up.has(id));
  if (left.length) {
    console.warn('[addDates] not listed', listed.error || left.length);
    await sb.from('events').delete().in('id', left);
  }
  const photos = await Promise.all((listed.data || []).map((r) => syncListingGallery(sb, 'event', r.id, form.gallery, userId)));
  await Promise.all((listed.data || []).map((r) => window.CCDetails.save('event', r.id, form.details)));
  await Promise.all((listed.data || []).map((r) => window.CCTags.save('event', r.id, form.words)));
  return (listed.data || []).map((r, i) => ({ ...adaptEvent(r), gallery: photos[i] }));
}

// Slice C: keep event_photos / place_media in step with the create/edit form's
// gallery URL list (https only, max 8). Returns the cleaned list; never throws.
async function syncListingGallery(sb, kind: string, entityId, urls, userId) {
  const clean = (Array.isArray(urls) ? urls : [])
    .filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u.trim()))
    .map((u) => u.trim())
    .filter((u, i, a) => a.indexOf(u) === i)
    .slice(0, 8);
  if (!sb || !entityId || !userId) return clean;
  const table = kind === 'event' ? 'event_photos' : 'place_media';
  const fk = kind === 'event' ? 'event_id' : 'place_id';
  try {
    const { data: existing, error: readErr } = await sb.from(table).select('id,url').eq(fk, entityId);
    if (readErr) { console.warn('[syncListingGallery] read', readErr); return clean; }
    const have = Array.isArray(existing) ? existing : [];
    const want = new Set(clean);
    const toDelete = have.filter((r) => r && r.id && !want.has(r.url)).map((r) => r.id);
    if (toDelete.length) {
      const { error: delErr } = await sb.from(table).delete().in('id', toDelete);
      if (delErr) console.warn('[syncListingGallery] delete', delErr);
    }
    const haveByUrl = new Map(have.filter((r) => r && r.url).map((r) => [r.url, r]));
    const toInsert = [];
    for (let i = 0; i < clean.length; i++) {
      const url = clean[i];
      const row = haveByUrl.get(url);
      if (row && row.id) {
        await sb.from(table).update({ sort_order: i }).eq('id', row.id);
      } else {
        toInsert.push({
          [fk]: entityId,
          url,
          kind: 'image',
          sort_order: i,
          uploaded_by: userId,
        });
      }
    }
    if (toInsert.length) {
      const { error: insErr } = await sb.from(table).insert(toInsert);
      if (insErr) console.warn('[syncListingGallery] insert', insErr);
    }
  } catch (e) {
    console.warn('[syncListingGallery]', e);
  }
  return clean;
}

// Batch-load gallery URLs for owner-row hydrates (raw select has no gallery_urls).
async function loadListingGalleries(sb, kind: string, rows) {
  if (!sb || !Array.isArray(rows) || !rows.length) return rows;
  const ids = rows.map((r) => r && r.id).filter((id) => typeof id === 'string');
  if (!ids.length) return rows;
  const table = kind === 'event' ? 'event_photos' : 'place_media';
  const fk = kind === 'event' ? 'event_id' : 'place_id';
  try {
    const { data, error } = await sb.from(table).select(fk + ',url,sort_order,id').in(fk, ids).order('sort_order', { ascending: true });
    if (error || !Array.isArray(data)) return rows;
    const by = new Map();
    data.forEach((r) => {
      if (!r || typeof r[fk] !== 'string' || typeof r.url !== 'string' || !/^https?:\/\//i.test(r.url)) return;
      const list = by.get(r[fk]) || [];
      if (list.indexOf(r.url) === -1) list.push(r.url);
      by.set(r[fk], list.slice(0, 8));
    });
    return rows.map((r) => ({ ...r, gallery: by.get(r.id) || r.gallery || [] }));
  } catch (e) {
    return rows;
  }
}

// Forward-geocode a free-text address (MapTiler, the basemap's key) and keep
// the answer ONLY when it is close to the city the text names, or to the
// place being looked at (location-lib.tsx, QA 2026-11-25 CCQA-0009: a first
// hit once put a Pretoria venue near Durban). Returns {lat,lng} or null; a
// doubtful hit is null, so callers place no pin rather than a wrong one, and
// the forms' pin picker is where the owner confirms or moves it.
function viewCentre() {
  const map = window.__ccMap;
  if (!map || !map.getCenter) return null;
  const c = map.getCenter();
  return { lat: c.lat, lng: c.lng };
}
async function geocodeAddress(q) {
  const r = await window.CCLocation.resolveLocation(q, { near: viewCentre() });
  return r.status === 'ok' ? { lat: r.best.lat, lng: r.best.lng } : null;
}
window.geocodeAddress = geocodeAddress;
window.viewCentre = viewCentre;
// The pin the form's picker holds, when the owner placed or confirmed it.
// A pin the picker still marks "needs confirming" is never used.
const pickedPin = (form) => (form && typeof form.lat === 'number' && typeof form.lng === 'number' && isFinite(form.lat) && isFinite(form.lng)
  ? { lat: form.lat, lng: form.lng } : null);
const samePin = (a, b) => (!a && !b) || (!!a && !!b && Math.abs(a.lat - b.lat) < 1e-6 && Math.abs(a.lng - b.lng) < 1e-6);
// A form that carries the picker's fields (create.tsx) has already placed its pin with the owner watching: the store
// saves exactly that pin and never re-geocodes behind the owner's back. Other callers send text only.
const fromPicker = (form) => !!form && Object.prototype.hasOwnProperty.call(form, 'lat');

// Reverse-geocode a dropped pin back into a human-readable address (same
// MapTiler key/endpoint as geocodeAddress, just {lng,lat} instead of a
// query string). Powers the location-picker map — drag the pin, the
// address field fills in. Returns a string or null.
const REVERSE_MAX_MS = 6000;
async function reverseGeocode(lat, lng) {
  const giveUp = new AbortController();
  const late = setTimeout(() => giveUp.abort(), REVERSE_MAX_MS);     // a form waits for this answer, never for long
  try {
    const key = window.__CC_ENV && window.__CC_ENV.MAPTILER_KEY;
    if (!key || typeof lat !== 'number' || typeof lng !== 'number') return null;
    const res = await fetch('https://api.maptiler.com/geocoding/' + lng + ',' + lat + '.json?key=' + key + '&limit=1', { signal: giveUp.signal });
    if (!res.ok) return null;
    const json = await res.json();
    const f = json && json.features && json.features[0];
    return (f && f.place_name) || null;
  } catch (e) { return null; } finally { clearTimeout(late); }
}
window.reverseGeocode = reverseGeocode;

// Lazy slug → category_id map (places.category_id is a uuid FK; the create
// form works in slugs). Cached after the first lookup; fails open to null
// so an unknown slug lands in custom_category instead.
let _categoryIdBySlug = null;
async function getCategoryId(slug) {
  if (!slug) return null;
  if (!_categoryIdBySlug) {
    try {
      const base = (window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || '';
      const res = await fetch(base + '/api/v1/categories');
      const json = await res.json();
      _categoryIdBySlug = new Map(((json && json.data) || []).map((c) => [c.slug, c.id]));
    } catch (e) { _categoryIdBySlug = new Map(); }
  }
  return _categoryIdBySlug.get(slug) || null;
}

// ── Live data adapter: /api/v1/events row → app event shape ──────────
//  The public API is sparse (no organiser name / connect counts yet), so we
//  fill honest defaults (0 counts, blank organiser) and compute `isLive` from
//  the event window. Coordinates carry through as lat/lng for the real map.
// Real rows with no image get an EMPTY photo (not a stock stand-in): the UI's
// SmartImage/Avatar then render an honest, category-tinted placeholder rather
// than a generic stranger's photo masquerading as a real venue/person.
const fmtTime = (d) => d ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }) : '';
// Raw 24h "HH:MM" for native <input type="time"> — fmtTime above is
// 12h/AM-PM for display and cannot round-trip through a time input.
const to24 = (d) => d ? String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') : '';
// Compact relative timestamp for list rows ("now", "5m", "3h", "2d", "4 Mar").
const timeAgo = (iso) => {
  if (!iso) return '';
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return Math.floor(s / 60) + 'm';
  if (s < 86400) return Math.floor(s / 3600) + 'h';
  if (s < 604800) return Math.floor(s / 86400) + 'd';
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
const fmtDateLabel = (iso) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const sameDay = (a, b) => a.toDateString() === b.toDateString();
  if (sameDay(d, new Date())) return 'Today';
  if (sameDay(d, new Date(Date.now() - 86400000))) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
// A listing may arrive before the live Moments or after them: either way it wears its ring at once.
const ringAt = (id: string, contributorId: string): import('./moments-lib').Ring => (window.CCMoments ? window.CCMoments.ringOf(id, contributorId) : '');

function adaptEvent(r) {
  const dt = r.date ? new Date(r.date) : null;
  const endDt = r.end_time ? new Date(r.end_time) : null;
  const now = new Date();
  const validDt = dt && !isNaN(dt.getTime()) ? dt : null;
  const validEnd = endDt && !isNaN(endDt.getTime()) ? endDt : null;
  return {
    id: r.id, title: r.title || 'Untitled event', category: r.category,
    description: r.description || '',
    date: validDt ? validDt.toISOString().slice(0, 10) : '',
    time: fmtTime(validDt), endTime: fmtTime(validEnd),
    time24: to24(validDt), endTime24: to24(validEnd),
    // Raw instants, for window.DATA.isPastEvent (date/time above are display strings).
    startsAt: validDt ? validDt.toISOString() : '', endsAt: validEnd ? validEnd.toISOString() : '',
    status: r.status || 'published',
    // The public feed only ever returns public rows (so this defaults to 'public');
    // the owner's own read returns private ones too, which window.DATA.publicRows must hide.
    visibility: r.visibility || 'public',
    location: r.location || '', address: r.location || '',
    // organizerId = the organisation, or the person when it is their own (UUID). community_contributor is a BOOLEAN on
    // the live schema (community-posted flag) — only use it as a name if some
    // upstream shape ever sends a string; never render `true` as a name.
    organizerName: typeof r.community_contributor === 'string' ? r.community_contributor : '',
    organizerId: r.contributor_id || r.created_by || null,
    // P2-09: Contributors who ACCEPTED an invitation to co-host (the API only ever lists accepted ones). The organiser is
    // still organizerId; window.CCCohosts.isHostOf asks "organiser or accepted co-host".
    coHostIds: Array.isArray(r.co_host_ids) ? r.co_host_ids.filter((x) => typeof x === 'string') : [],
    isLive: !!(validDt && validEnd && validDt <= now && now <= validEnd),
    // Not known until the organiser's own read fills them (window.DATA.eventCounts); null is "not counted", never 0.
    isBusy: false, connectCount: null, considerCount: null,
    // The ring of a live Moment about it, or of its Contributor's (CCMoments.ringOf).
    moment: ringAt(r.id, r.contributor_id || r.created_by || ''),
    volunteeringEnabled: !!r.volunteer_openings,
    // Where it happens, what it is for, what to bring (migration 212; empty until it is applied)
    ...window.EventExtras.fromRow(r),
    maxGuests: window.EventExtras.guestLimit(r.max_attendees),
    attendeesVisible: ['public', 'authenticated', 'count_only'].includes(r.attendees_visible)
      ? r.attendees_visible : 'authenticated',
    coverPhoto: r.image_url || '',
    gallery: Array.isArray(r.gallery_urls) ? r.gallery_urls.filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u)).slice(0, 8)
      : (Array.isArray(r.gallery) ? r.gallery.filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u)).slice(0, 8) : []),
    broadcast: null, website: r.website_url || '',
    // One table, one mapping — window.DATA.SOCIAL_COLUMNS. This used to be
    // a hand-written literal that quietly dropped tiktok_url (a column the
    // events table has had since migration 098), which is exactly the class
    // of drift the shared map exists to stop.
    socials: window.DATA.socialsFromRow(r, window.DATA.SOCIAL_COLUMNS.event),
    lat: typeof r.latitude === 'number' ? r.latitude : null,
    lng: typeof r.longitude === 'number' ? r.longitude : null,
    tags: [],
    // One event of several made together (createEvent, addDates): the others carry the same id. '' for an event of its own.
    seriesId: (r.is_recurring && r.recurring_pattern && typeof r.recurring_pattern.series === 'string') ? r.recurring_pattern.series : '',
    weekly: !!(r.is_recurring && r.recurring_pattern && r.recurring_pattern.frequency === 'weekly'),
    createdAt: r.created_at || '',
    // Issue #313. Empty unless the row belongs to a Let's activity.
    letsStarter: window.LETS ? window.LETS.markOf(r.lets_starter) : '',
  };
}

// Admin moderation queue row (GET /api/admin/reports) → app report shape.
// Severity is a TRIAGE HINT derived from the reason (the DB stores none) —
// it orders the queue, it is not a stored judgement.
const SEVERITY_BY_REASON = { harassment: 'high', hate: 'high', violence: 'high', threat: 'high', abuse: 'high', spam: 'medium', misleading: 'medium', impersonation: 'medium' };
function adaptReport(r) {
  return {
    id: r.id,
    targetType: r.target_type,
    targetName: r.target_name || 'A ' + r.target_type,
    reason: r.reason || 'other',
    severity: SEVERITY_BY_REASON[r.reason] || 'low',
    detail: r.body || '',
    reporter: r.reporter_name || 'A citizen',
    reporterPhoto: r.reporter_avatar || '',
    date: r.created_at,
    // DB vocab: open | actioned | dismissed. UI vocab keeps resolved/removed
    // as presentation of 'actioned' (the notes carry the distinction).
    status: r.status === 'actioned' ? 'resolved' : r.status,
    resolution: r.resolution_notes || '',
  };
}

// API contributor row (public /api/v1/contributors → a contributors row) → app
// contributor shape. The public directory is sparse, so anything it doesn't
// expose (follower counts, niche) gets honest, crash-safe
// defaults — never fabricated numbers (VISION: honour the small honestly).
// cover_photo_urls is an ordered [{url, caption, focus}] array (POST/PATCH/DELETE /api/contributor/cover-photos): the first is the public
// hero image, and coverFocus is what matters in it. A page can also open on its colour and logo (pagePlain); its photos stay, in coverPhotos.
const coverOf = (coverPhotos: import('./look').Cover[], pagePlain: boolean) => ({
  coverPhotos, pagePlain, coverPhoto: pagePlain ? '' : (coverPhotos[0] && coverPhotos[0].url) || '', coverFocus: pagePlain ? null : (coverPhotos[0] && coverPhotos[0].focus) || null,
});
function adaptContributor(r) {
  const socials = window.DATA.socialsFromRow(r, window.DATA.SOCIAL_COLUMNS.contributor);
  return {
    id: r.id,
    name: r.full_name || (r.contributor_slug
      ? r.contributor_slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
      : W.t('screen.fallback.partnerName')),
    role: 'contributor',
    kind: r.contributor_kind || 'organization',
    slug: r.contributor_slug || null,
    createdAt: r.created_at || '',   // "new this week" (INNOV-03, connect-quiet.tsx); /api/v1 returns it
    profilePhoto: r.logo_url || r.avatar_url || '',
    ...coverOf(Array.isArray(r.cover_photo_urls) ? r.cover_photo_urls : [], r.page_plain === true),
    // Its own colour (migration 235). undefined: the database does not have one to give yet, so the editor does not offer it.
    pageColour: r.page_colour === undefined ? undefined : r.page_colour || '',
    // the two that go with it (migration 241), known the same way
    pageAccent: r.page_accent === undefined ? undefined : r.page_accent || '', pageGround: r.page_ground === undefined ? undefined : r.page_ground || '',
    bio: r.bio || '',
    website: r.website_url || '',
    // Public-facing contact email a contributor chooses to display —
    // distinct from the private notification_email (see /api/contributor/
    // profile). Honestly blank until they set one; never fabricated.
    contactEmail: r.contact_email || '',
    location: r.physical_address || '',
    // Map presence: category sets pin colour/icon (window.DATA.getCategory);
    // lat/lng comes from a forward-geocode of physical_address done at
    // application time (see submitApplication). /api/v1/contributors
    // returns these as physical_latitude/physical_longitude (unlike
    // events/places, which are already renamed to latitude/longitude).
    category: r.category || '',
    lat: typeof r.physical_latitude === 'number' ? r.physical_latitude : null,
    lng: typeof r.physical_longitude === 'number' ? r.physical_longitude : null,
    // Online / mobile / no permanent office — intentionally no map pin
    // (lat/lng stay null above, which home.tsx already filters out).
    noFixedLocation: !!r.no_fixed_location,
    openToCollaborate: r.open_to_collaborate === true,
    // The public bucket the API sends (0 under 100): UI.followerBucket shows it from 100 and never a low number.
    followerCount: Number(r.followers) > 0 ? Number(r.followers) : 0,
    // The ring of a live Moment: 'new', 'seen' or none. CCMoments knows once it has asked what is up and what this person has seen.
    moment: ringAt(r.id, r.id),
    dominantNiche: '',
    socials,
    gallery: r.gallery_urls || [],
    collaborators: [],
    members: [],
    verified: true,
  };
}

// The four kinds the database accepts (migration 173). Same list as
// ApplyParts.contributorKind. An applicant who never touches Type, or a
// value the select cannot produce, is ministry.
const CONTRIBUTOR_KIND_VALUES = W.configuration.categories.partnerKinds.map((k) => k.id);
const contributorKindValue = (value) => (CONTRIBUTOR_KIND_VALUES.indexOf(value) >= 0 ? value : W.configuration.categories.defaultPartnerKind);

// socials {platformKey: value} → the /api/contributor/* payload fields, keyed
// by the profiles column names in window.DATA.SOCIAL_COLUMNS.contributor.
// Values are sent RAW (handle or URL) — the server normalises both shapes
// now (normaliseSocialValue), so a handle typed into a URL-shaped box no
// longer fails validation and take the whole save with it.
//   mode 'create' → blanks are omitted (nothing to clear yet)
//   mode 'update' → blanks are sent as '' so a removed handle really clears
const contributorSocialPayload = (socials, mode: string) => {
  const cols = window.DATA.SOCIAL_COLUMNS.contributor;
  const out = {};
  Object.keys(cols).forEach((k) => {
    const raw = socials && socials[k];
    const v = typeof raw === 'string' ? raw.trim() : '';
    if (v) out[cols[k]] = v;
    else if (mode === 'update') out[cols[k]] = '';
  });
  return out;
};

// Every direct `contributors` select that feeds adaptContributor() MUST use
// this exact column list. Three call sites each hand-copied a subset in
// the past and drifted (missing category broke map-pin colours; missing
// lat/lng on the sign-in hydration effect could wipe a contributor's map
// presence entirely on re-hydration since it's merged over the existing
// record). One constant, used everywhere, so that can't happen again.
const CONTRIBUTOR_SELECT = 'id, full_name, contributor_slug, contributor_kind, bio, logo_url, avatar_url, ' +
  'website_url, category:contributor_category, physical_address, physical_latitude, physical_longitude, ' +
  'no_fixed_location:contributor_no_fixed_location, open_to_collaborate, instagram_handle, facebook_url, tiktok_handle, youtube_url, ' +
  'x_handle, linkedin_url, whatsapp_number, ' +
  'gallery_urls, cover_photo_urls, contact_email:contributor_contact_email';
// How a page looks (migrations 241 and 235). Until one is applied, asking for it fails the read, so it is then left out, once and for all.
const LOOK_SELECTS = [', page_colour, page_plain, page_accent, page_ground', ', page_colour, page_plain', ''];
const UNDEFINED_COLUMN = '42703';
let lookAt = 0;
async function readOrganisations<A extends { error: { code?: string } | null }>(ask: (columns: string) => PromiseLike<A>): Promise<A> {
  const at = lookAt;
  const answer = await ask(CONTRIBUTOR_SELECT + LOOK_SELECTS[at]);
  if (!answer.error || answer.error.code !== UNDEFINED_COLUMN || at === LOOK_SELECTS.length - 1) return answer;
  lookAt = Math.max(lookAt, at + 1);      // two of these run side by side when somebody signs in
  return readOrganisations(ask);
}

// The same for places: their look is a table of its own, read along with them. Without that table PostgREST knows no such relation.
const PLACE_LOOK = ', place_looks(*)';
const UNKNOWN_RELATION = 'PGRST200';
let placeLooksThere = true;
async function readPlaces<A extends { error: { code?: string } | null }>(ask: (columns: string) => PromiseLike<A>): Promise<A> {
  const columns = '*, categories(slug)';
  const answer = await ask(columns + (placeLooksThere ? PLACE_LOOK : ''));
  if (!placeLooksThere || !answer.error || answer.error.code !== UNKNOWN_RELATION) return answer;
  placeLooksThere = false;
  return ask(columns);
}

// API place row (public /api/v1/places) → app place shape. Places carry real
// lat/lng (NOT NULL in the DB) so they anchor on the map directly. The public
// row is sparse, so follower counts / associated events get honest defaults
// (never fabricated). organizerId = the organisation (or the person) → resolves its real organiser
// identity against the merged contributors directory (same path as events).
function adaptPlace(r) {
  return {
    id: r.id,
    name: r.name || 'Place',
    category: r.category || r.custom_category || '',
    description: r.description || '',
    address: r.address || '',
    organizerName: '', organizerId: r.contributor_id || r.created_by || null,
    coverPhoto: r.image_url || '',
    // its own look; one row or none (migration 235)
    ...window.CCLook.ofPlace(Array.isArray(r.place_looks) ? r.place_looks[0] || null : r.place_looks, r.image_url || ''),
    gallery: Array.isArray(r.gallery_urls) ? r.gallery_urls.filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u)).slice(0, 8)
      : (Array.isArray(r.gallery) ? r.gallery.filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u)).slice(0, 8) : []),
    openHours: r.open_hours || '',
    status: r.status || 'published',
    createdAt: r.created_at || '',   // "new this week" (INNOV-03, connect-quiet.tsx); /api/v1 returns it
    website: r.website || '', phone: r.phone || '',
    // Places could not store a single social handle before migration 172 —
    // the create/edit form collected them and the insert silently dropped
    // them on the floor. Same seven columns as an event now.
    socials: window.DATA.socialsFromRow(r, window.DATA.SOCIAL_COLUMNS.place),
    volunteeringEnabled: !!r.volunteer_openings,
    followerCount: 0,
    verified: !!r.verified,
    // The ring of a live Moment about it, or of its Contributor's (CCMoments.ringOf).
    moment: ringAt(r.id, r.contributor_id || r.created_by || ''),
    // No event↔place FK exists (events carry free-text location + created_by,
    // not a place_id), so we cannot honestly list "events at this place" yet.
    associatedEventIds: [],
    lat: typeof r.latitude === 'number' ? r.latitude : null,
    lng: typeof r.longitude === 'number' ? r.longitude : null,
    tags: [],
  };
}

// DB news_posts row → app shape. A contributor-authored update/story shown
// on their own public listing — distinct from broadcast_messages (24h map
// bubble tied to one event/place). post_date is contributor-editable and is
// what the feed sorts by, separate from created_at.
function adaptNewsPost(r) {
  const media = Array.isArray(r.media)
    ? r.media.map((m) => ({ url: m.url || m, alt: (m && m.alt) || '' })).filter((m) => m.url)
    : [];
  const image = r.image_url || r.image || (media[0] && media[0].url) || '';
  return {
    id: r.id, contributorId: r.contributor_id || r.contributorId,
    title: r.title || '', body: r.body || '',
    image,
    media,
    momentLive: r.moment_live === true || r.momentLive === true,
    date: r.post_date || r.date || (r.created_at ? String(r.created_at).slice(0, 10) : ''),
    createdAt: r.created_at || r.createdAt || '',
  };
}

// ── Notification + conversation adapters (API rows → app shapes) ─────
//  DB notification types collapse onto the design's display buckets so the
//  Notifications screen can keep its small icon map.
const NOTIF_TYPE_MAP = {
  broadcast_sent: 'broadcast',
  dm_received: 'message', dm_response: 'message', new_message: 'message',
  friend_convince: 'convince',
  friend_attending: 'friend', new_follower: 'friend',
  suggestion_response: 'idea',
  event_reminder: 'event', new_event_match: 'event', event_update: 'event',
  event_cancelled: 'event', review_prompt: 'event',
  volunteer_application: 'volunteer', volunteer_application_response: 'volunteer',
  team_invite: 'team', team_invite_response: 'team', team_owner_transfer: 'team',
  cohost_invite: 'team', cohost_invite_response: 'team',
  // P2-04: a Contributor you follow published an event (opens the event) or a news post (opens the Contributor)
  followed_new_event: 'event', followed_new_news: 'news',
  // Migration 223: a visitor's post waits for the owner (opens the Dashboard), or was approved (opens the Place)
  place_post_waiting: 'news', place_post_approved: 'news',
  // Migration 225: "Are you still there?" on a running Catch us here (opens the portal)
  pop_up_check: 'event',
  // Migration 234: a word to whoever runs an event, the day before and as it starts (opens the event)
  event_host_nudge: 'event',
  contributor_approved: 'admin', contributor_rejected: 'admin',
  admin_elevation_request: 'admin', admin_on_behalf_action: 'admin',
  spam_flag: 'admin', broadcast_flood: 'admin',
  contributor_type_change_request: 'admin',
};
function adaptNotification(r) {
  const d = (r && typeof r.data === 'object' && r.data) || {};
  const url = typeof d.url === 'string' ? d.url : '';
  const evMatch = url.match(/\/events\/([0-9a-f-]{36})/i);
  const msgMatch = url.match(/\/messages\/([0-9a-f-]{36})/i);
  return {
    id: r.id,
    type: NOTIF_TYPE_MAP[r.type] || 'bell',
    // The raw database kind, for the few that carry an action (a co-host invitation has Accept and Decline).
    kind: r.type || '',
    title: r.title || 'Notification',
    body: r.body || '',
    time: timeAgo(r.created_at),
    read: !!r.read,
    photo: d.photo || d.avatar_url || '',
    // Deep-link targets for the in-app router (event profile / message thread).
    eventId: d.event_id || (evMatch ? evMatch[1] : null),
    // An event's update opens the event at that post (a UUID only).
    updateId: r.type === 'broadcast_sent' && d.entity_type === 'event' && /^[0-9a-f-]{36}$/i.test(String(d.broadcast_id || '')) ? d.broadcast_id : null,
    convId: d.conversation_id || (msgMatch ? msgMatch[1] : null),
    // The Contributor a followed-news notification points to (a UUID only; anything else is dropped).
    contributorId: r.type === 'followed_new_news' && /^[0-9a-f-]{36}$/i.test(String(d.contributor_id || '')) ? d.contributor_id : null,
    // The Place whose page now shows the person's post (a UUID only).
    placeId: r.type === 'place_post_approved' && /^[0-9a-f-]{36}$/i.test(String(d.place_id || '')) ? d.place_id : null,
  };
}

/** What a person says about themself on Me (person_details, migration 230). */
export interface PersonDetails { ready: boolean; homeArea: string; website: string; instagram: string; whatsapp: string; messageFrom: 'everyone' | 'friends' | 'nobody'; lookingFor: string[] }
const NO_DETAILS: PersonDetails = { ready: false, homeArea: '', website: '', instagram: '', whatsapp: '', messageFrom: 'everyone', lookingFor: [] };

function adaptConversation(r) {
  const other = r.other_user || {};
  return {
    id: r.id,
    isOrg: !!other.is_contributor,
    participantId: other.id || null,
    participantName: other.full_name || W.term('user', 'One'),
    participantPhoto: other.avatar_url || '',
    lastMessage: r.last_message ? r.last_message.body : 'Start the conversation…',
    lastTime: timeAgo(r.last_message ? r.last_message.created_at : r.updated_at),
    unread: r.unread_count || 0,
    status: r.status || 'active',
    muted: !!r.muted,
    messages: [],
    messagesLoaded: false, // thread loads on open
  };
}
function adaptMessage(m, myId) {
  return {
    id: m.id,
    senderId: m.sender_id || null,
    from: m.from_us || m.sender_id === myId ? 'me' : 'them',
    text: m.body,
    time: fmtTime(new Date(m.created_at)),
    date: fmtDateLabel(m.created_at),
  };
}

// ── Impact Idea adapter (get_community_ideas RPC row → app idea shape) ──
//  Legacy ideas from the old Next.js page encoded category as a "[cat:slug]"
//  body prefix; prefer the real category column, fall back to parsing it.
const IDEA_STATUS_MAP = { voting: 'voting', in_process: 'inProcess', confirmed: 'confirmed' };
function adaptIdea(r) {
  let description = r.body || '';
  let category = r.category || '';
  const m = description.match(/^\[cat:([a-z0-9-]+)\]\s*/i);
  if (m) { if (!category) category = m[1]; description = description.slice(m[0].length); }
  return {
    id: r.id,
    title: r.title || 'Untitled idea',
    description,
    category,
    votes: Number(r.vote_count) || 0,
    threshold: r.vote_threshold || 1,
    status: IDEA_STATUS_MAP[r.idea_status] || 'voting',
    tier: r.tier || 'community',
    tierLabel: r.tier_label || '',
    votedByMe: !!r.voted_by_me,
    authorName: r.author_name || W.t('screen.fallback.userName'),
    authorPhoto: r.author_avatar || '',
    projectLeadId: r.project_lead_id || null,
    associatedEventId: r.associated_event_id || null,
    collaborators: null, // honest: real collaborator counts arrive with Phase-4 projects
    createdAt: r.created_at || '',
    lat: typeof r.latitude === 'number' ? r.latitude : null,
    lng: typeof r.longitude === 'number' ? r.longitude : null,
  };
}

// Volunteer application row (GET /api/contributor/<slug>/volunteers) → app shape.
function adaptVolunteer(r) {
  const prof = Array.isArray(r.applicant) ? r.applicant[0] : r.applicant;
  return {
    id: r.id,
    eventId: r.entity_type === 'event' ? r.entity_id : null,
    placeId: r.entity_type === 'place' ? r.entity_id : null,
    isTeam: r.entity_type === 'team',
    name: (prof && prof.full_name) || W.t('screen.fallback.userName'),
    photo: (prof && prof.avatar_url) || '',
    role: r.entity_type === 'team' ? 'Wants to join the team' : 'Volunteer',
    message: r.message || '',
    skills: [],
    status: r.status,
    userId: r.applicant_id,
    createdAt: r.created_at,
  };
}

// ── session persistence (login survives refresh) ──
const SESSION_KEY = 'cc_session_v1';
const loadSession = () => { try { return JSON.parse(localStorage.getItem(SESSION_KEY)) || null; } catch (e) { return null; } };

// Guest browsing (landing screen "Browse as Guest") — deliberately separate
// from SESSION_KEY/authed: a guest never has a Supabase session, so the
// real-session bootstrap effect below must never see or touch this flag.
// sessionStorage (not localStorage) so guest mode doesn't outlive the tab —
// browsing as a guest is a per-visit choice, not a saved account state.
const GUEST_KEY = 'cc_guest_browse_v1';
const ACTING_KEY = 'cc_acting_v1';   // which of their organisations a person last had open on this phone
const loadGuestFlag = () => { try { return sessionStorage.getItem(GUEST_KEY) === '1'; } catch (e) { return false; } };

// Does this browser probably hold a Supabase session, or is it mid sign-in
// return (PKCE `?code=`, implicit `#access_token=`)? Only then is the sign-in
// landing held back behind the loading splash while the session resolves
// (`authResolved`); a first-time visitor has neither, so they see the landing
// at once with no splash flash. The `$` anchor skips the PKCE
// `…-auth-token-code-verifier` key, which can outlive an abandoned sign-in.
const likelySession = () => {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      if (/^sb-.+-auth-token$/.test(localStorage.key(i) || '')) return true;
    }
  } catch (e) { /* storage blocked: no session to wait for */ }
  return /[?&#](code|access_token)=/.test(window.location.search + window.location.hash);
};

// Neutral identity scaffolds per role. The signed-in person's REAL identity
// (name/photo/bio from their profiles row) is overlaid onto these — see the
// `user` derivation below. They are never a fabricated persona: with no real
// session the app stays on the sign-in screen, so these only show as a brief,
// honest placeholder (initials/empty) while the real session resolves.
const CITIZEN_BASE = {
  id: 'me', name: '', role: 'citizen',
  profilePhoto: '', coverPhoto: '', bio: '',
};
const ADMIN_BASE = {
  id: 'admin', name: '', role: 'admin',
  profilePhoto: '', coverPhoto: '', bio: '',
};

function AppProvider({ children }: { children?: React.ReactNode }) {
  const _saved = loadSession();
  const [authed, setAuthed] = useState(!!(_saved && _saved.authed));
  const [guestMode, setGuestMode] = useState(loadGuestFlag);
  // False only while a probable session is still resolving (see likelySession):
  // the shell shows the loading splash instead of the sign-in landing until it
  // flips. Demo mode (no CC_AUTH) and first-time visitors start resolved.
  const [authResolved, setAuthResolved] = useState(() => !window.CC_AUTH || !likelySession());
  const [role, setRole] = useState(_saved && _saved.role ? _saved.role : 'citizen');
  // Read the address bar once, before the first render, so a deep link or a
  // refresh opens the right screen straight away (no flash of the map).
  const boot = useRef(null);
  if (boot.current === null) boot.current = readBootRoute();
  const [nav, setNav] = useState(boot.current.nav);
  const [createKind, setCreateKind] = useState(null); // null | 'event' | 'place'
  const [createEditing, setCreateEditing] = useState(null); // null | the existing event/place object being edited
  const [createPreset, setCreatePreset] = useState(null); // null | { letsStarter } for a fresh Let's event | { date } from the calendar
  const [creationStyle, setCreationStyle] = useState('sheet'); // sheet | modal | side  (tweakable)
  const [bubbleStyle, setBubbleStyle] = useState('speech'); // speech | tag | minimal (tweakable)

  // ONE merged list per kind: the public feed (published rows) plus the signed-in
  // owner's own rows of EVERY status (their dashboard must never lose a cancelled
  // item). `events` / `places` below are the PUBLIC view (published and public
  // only) and are what the map, Kingdom Discovery, search and every public list
  // read; the owner's view is `ownEvents` / `ownPlaces`. Writers (create, edit,
  // cancel, restore, the live feed) all go through setEvents / setPlaces, so both
  // views move together without a reload.
  const [eventRows, setEvents] = useState(() => window.DATA.events.map((e) => ({ ...e })));
  const [placeRecords, setPlaces] = useState(() => window.DATA.places.map((p) => ({ ...p })));
  const [closedDays, setClosedDays] = useState<Record<string, string[]>>({});      // by place (listing-lines.tsx): the open line minds them
  const placeRows = useMemo(() => placeRecords.map((p) => (closedDays[p.id] ? { ...p, closedOn: closedDays[p.id] } : p)), [placeRecords, closedDays]);
  const events = useMemo(() => window.DATA.publicRows(eventRows), [eventRows]);
  const places = useMemo(() => window.DATA.publicRows(placeRows), [placeRows]);
  // Which loads have finished (success or not), so a deep-linked page can tell
  // "still loading" from "not found" (see entityStatus).
  const [feedsSettled, setFeedsSettled] = useState({ events: false, places: false, contributors: false });
  const [ownerRowsSettled, setOwnerRowsSettled] = useState(false);
  const [entityLookup, setEntityLookup] = useState({});
  const readClosedDays = useCallback(() => window.ListingLines.readClosed(Date.now()).then(setClosedDays), []);
  useEffect(() => { if (feedsSettled.places) readClosedDays(); }, [feedsSettled.places, readClosedDays]);
  const [contributors, setContributors] = useState(() => window.DATA.contributors.map((c) => ({ ...c })));
  const [applications, setApplications] = useState(() => window.DATA.applications.map((a) => ({ ...a })));
  const [conversations, setConversations] = useState(() => window.DATA.conversations.map((c) => ({ ...c, messages: c.messages.slice() })));
  // Slice B: floating messages panel (Message CTAs land here; /messages stays for deep links).
  const [messagesPanelOpen, setMessagesPanelOpen] = useState(false);
  const [messagesPanelConvId, setMessagesPanelConvId] = useState(null);
  const messagesPanelConvIdRef = useRef(null);
  messagesPanelConvIdRef.current = messagesPanelConvId;
  const [notifications, setNotifications] = useState(() => window.DATA.notifications.map((n) => ({ ...n })));
  const [volunteerApps, setVolunteerApps] = useState(() => window.DATA.volunteerApplications.map((v) => ({ ...v })));
  const [reports, setReports] = useState(() => window.DATA.reports.map((r) => ({ ...r })));
  const [ideas, setIdeas] = useState(() => window.DATA.impactIdeas.map((i) => ({ ...i, votedByMe: false })));

  // contributor onboarding state
  const [myApplication, setMyApplication] = useState(null); // {id,status,...}
  // profiles.contributor_status of the signed-in person (loadSession; demo mode drives it
  // itself). 'pending' = an application waiting for an admin (D-12): they get the pending Dashboard.
  const [contributorStatus, setContributorStatus] = useState('not_applied');
  const [myContributor, setMyContributor] = useState(null); // contributor obj once onboarded
  const [assistMode, setAssistMode] = useState(false); // admin assisting as a contributor
  // Active editor/viewer memberships on someone else's live listing (mig 193).
  // A contributor's own dashboard stays theirs until they pick one of these.
  const [teamListings, setTeamListings] = useState([]);
  const [myDetails, setMyDetails] = useState<PersonDetails>(NO_DETAILS);
  // The approved organisations this person owns; the one on screen is myContributor (pickTeamListing).
  const [ownListings, setOwnListings] = useState([]);
  const [pickedTeamId, setPickedTeamId] = useState(null);
  const [teamPortalKnown, setTeamPortalKnown] = useState(false);
  const [realUser, setRealUser] = useState(null); // {id,name,avatarUrl,coverUrl,email} from Supabase (null in demo mode)
  const [contributorDash, setContributorDash] = useState(null); // real dashboard stats/activity/week (null in demo)
  const [adminStats, setAdminStats] = useState(null); // {totalUsers} for the real admin overview
  const [cityReach, setCityReach] = useState(null); // [{area, count}] from rsvps.location_snapshot (real contributors)
  const [myProfileMeta, setMyProfileMeta] = useState(null); // {bio, discoverable, handle, notificationPrefs} — own profiles row
  const [newsPosts, setNewsPosts] = useState([]); // contributor-authored update feed (real only — empty in demo mode)

  // citizen RSVP state (mock seeds for demo mode; replaced by the user's real
  // rows once a real Supabase session loads — see the seeding effect below).
  const [connected, setConnected] = useState(() => new Set(['e1', 'e4']));
  const [considering, setConsidering] = useState(() => new Set(['e3', 'e6']));
  const [followedOrgs, setFollowedOrgs] = useState(() => new Set());
  // Slice A friends truth: mutual citizen friends (list_my_friends RPC).
  const [citizenFriends, setCitizenFriends] = useState(() => []);
  // Who follows them and is not followed back yet (list_my_new_followers, migration 230).
  const [newFollowers, setNewFollowers] = useState(() => []);
  const [followedPlaces, setFollowedPlaces] = useState(() => new Set());
  // P2-04 Save: a PRIVATE bookmark (public.saved_items, migration 183), read and written with the signed-in client under
  // RLS (saved-lib.tsx). Nothing here is ever counted or shown to the listing.
  const [savedContributors, setSavedContributors] = useState(() => new Set());
  const [savedPlaces, setSavedPlaces] = useState(() => new Set());

  // A listing waiting for the signed-in person to confirm it (C10). Set by askAboutListing, shown by
  // CCListingClaim.Host (listing-claim.tsx), cleared when they answer or put it off.
  const [pendingListing, setPendingListing] = useState(null);
  const clearPendingListing = useCallback(() => setPendingListing(null), []);
  // "Decide later" lasts for this browser session; the next sign-in asks again.
  const snoozePendingListing = useCallback((userId) => {
    try { if (userId) sessionStorage.setItem('cc_listing_claim_later_v1:' + userId, '1'); } catch (e) { /* still closes */ }
    setPendingListing(null);
  }, []);
  // Read-only: is a listing waiting for this person? `force` ignores a "Decide later" (the account menu's
  // manual "Claim a Contributor listing"). Resolves to the claim or null; never claims anything itself.
  const askAboutListing = useCallback(async (userId, force: boolean, stillActive: Fn) => {
    if (!force) {
      try { if (userId && sessionStorage.getItem('cc_listing_claim_later_v1:' + userId)) return null; } catch (e) { /* ask anyway */ }
    }
    try {
      const res = await authedFetch('/api/contributor/claim');
      if (!res.ok) return null;
      const body = await res.json().catch(() => null);
      if (!body || body.found !== true) return null;
      if (stillActive && !stillActive()) return null;
      setPendingListing(body);
      return body;
    } catch (e) { return null; }
  }, []);

  // toasts
  const [toasts, setToasts] = useState([]);
  // `action` ({ label, onClick }) adds a button to the toast, which then stays for 6 s (others for 3.2 s) so it can be
  // reached; pressing it runs onClick and dismisses the toast.
  const toast = useCallback((msg: string, kind = 'gold', action?: any) => {
    const id = uid('t');
    const dismiss = () => setToasts((t) => t.filter((x) => x.id !== id));
    const act = action && action.label && typeof action.onClick === 'function'
      ? { label: action.label, onClick: () => { dismiss(); action.onClick(); } }
      : null;
    setToasts((t) => [...t, { id, msg, kind, action: act }]);
    setTimeout(dismiss, act ? 6000 : 3200);
  }, []);

  // Pages that write real data on a real account — a genuine guest (browsing
  // without ever signing in, Supabase IS configured) must not reach these:
  // submitApplication/completeOnboarding's `!realUser` branch is a SILENT
  // local-only fake-success built for the e2e/demo case (CC_AUTH entirely
  // absent), not for "signed-out visitor" — a guest completing the wizard
  // would believe they went live and lose the work on refresh. Send them to
  // the sign-in screen instead (showSignIn — Google or an emailed code). Demo
  // mode (no CC_AUTH at all, incl. the Playwright fallback) is untouched —
  // window.CC_AUTH is null there, so this guard never fires.
  const AUTH_REQUIRED_PAGES = new Set(['apply', 'onboarding']);
  // a guest's own press opened the sign-in screen over the page they were on: Back takes them there again
  const askedFrom = useRef(false);

  // ── Navigation = the browser's own history ───────────────────────────
  //  Every screen has a real URL (routes.tsx), so the browser's stack does the
  //  work: go() pushes an entry, Back/Forward walk them (popstate, below), a
  //  refresh reopens the same screen, a link can be shared. history.state carries
  //  { cc, idx, nav }: idx is our depth (0 = the entry the person arrived on, which
  //  IS the first screen), nav lets Back restore a screen exactly, params and all.
  //  What the browser cannot see are OVERLAYS (preview card, menus, the create
  //  sheet): each registers a "back guard", which pushes one { guard: true } entry
  //  at the moment the overlay opens, so Back pops that entry and closes the overlay
  //  instead of moving the screen (see registerBackGuard and the popstate handler).
  //  RULE: an entry is only ever pushed inside a tap (go(), or a guard right after
  //  the tap that opened an overlay), never on page load and never from popstate.
  //  Chrome (Android) skips entries a page added without a user gesture when Back
  //  is pressed, which made Back leave Connect altogether (founder, 2026-10-03).
  const histIdx = useRef(0);
  const selfPops = useRef(0); // history.back() calls we made ourselves; popstate ignores them
  // A shared listing's first tap pushes the map under it without rewriting the
  // entry that loaded the document. Back from that map steps over the loaded
  // entry (see onPop). Firefox reloads the page if Back lands on an entry whose
  // URL was changed with replaceState, which left the map screen unmounted.
  const listingLifted = useRef(false);
  const navRef = useRef(nav);
  const backGuards = useRef([]);
  const released = useRef(new Set());   // guard entries closed this task, popped together (registerBackGuard)
  const flushQueued = useRef(false);
  const contributorsRef = useRef(contributors);
  contributorsRef.current = contributors;
  const canHistory = () => !!(window.history && window.history.pushState);
  const sameNav = (a, b) => {
    if (!a || a.page !== b.page) return false;
    const ka = Object.keys(a.params || {}), kb = Object.keys(b.params || {});
    return ka.length === kb.length && ka.every((k) => a.params[k] === b.params[k]);
  };
  // The address for a screen; null when it has none (an entity id that is not a
  // UUID, which only demo data has). A Contributor's id becomes its /c/<slug> link.
  const pathOf = useCallback((n) => ROUTES.pathFor(n, {
    slugFor: (id) => { const c = contributorsRef.current.find((x) => x.id === id); return c && c.slug ? c.slug : null; },
  }), []);
  // Write `next` into history: pushState for a new screen, replaceState for a
  // replace / the same screen again (no duplicate entries). Never throws.
  // An overlay's guard entry on top is only a copy of the screen under it, so moving
  // on REPLACES it instead of stacking on it (no leftover entry, one Back per screen).
  const writeHistory = useCallback((next, replace) => {
    if (!canHistory()) return;
    const path = pathOf(next);
    const url = path !== null ? appUrl(path) : window.location.pathname + window.location.search;
    try {
      const cur = window.history.state;
      const onGuard = !!(cur && cur.cc && cur.guard);
      if (replace || onGuard) {
        const state: Record<string, any> = { cc: 1, idx: histIdx.current, nav: plainNav(next) };
        if (onGuard && sameNav(cur.nav, state.nav)) state.guard = true; // same screen: the overlay is still open
        window.history.replaceState(state, '', url);
      } else {
        window.history.pushState({ cc: 1, idx: histIdx.current + 1, nav: plainNav(next) }, '', url);
        histIdx.current += 1;
      }
    } catch (e) { /* pushState is rate-limited in some webviews; the screen still changes */ }
  }, [pathOf]);

  // An open overlay registers here so Back dismisses it before it moves the app off
  // the current screen. This runs right after the tap that opened the overlay, so the
  // entry it pushes counts as user-initiated. Returns the unregister function.
  // A close() that answers 'stay' has something to ask first ("your changes are not live yet"): it is still open, so it
  // keeps its place and the next Back comes to it again.
  const ownsTopEntry = () => backGuards.current.some((g) => g.idx === histIdx.current);
  const registerBackGuard = useCallback((close) => {
    const entry = { close, idx: -1 };
    backGuards.current.push(entry);
    if (canHistory()) {
      try {
        const cur = window.history.state;
        if (cur && cur.cc && cur.guard && !ownsTopEntry() && sameNav(cur.nav, plainNav(navRef.current))) {
          // An overlay that is being replaced by another (same commit: its cleanup has
          // run, its pop is still pending) left its entry on top: take it over.
          entry.idx = histIdx.current;
        } else {
          window.history.pushState(
            { cc: 1, idx: histIdx.current + 1, nav: plainNav(navRef.current), guard: true }, '',
            window.location.pathname + window.location.search + window.location.hash);
          histIdx.current += 1;
          entry.idx = histIdx.current;
        }
      } catch (e) { /* no entry: Back then moves the screen as well as closing the overlay */ }
    }
    return () => {
      backGuards.current = backGuards.current.filter((g) => g !== entry);
      // Closed by a button or a tap outside (not by Back): take our entry back off the
      // stack. Deferred to the end of the current task so a replacement overlay can adopt
      // it first (history.back() is asynchronous, a pushState is not), and only while it
      // is still the top entry and nobody owns it. If the person moved on, writeHistory
      // already replaced it; if Back popped it, histIdx has moved below it.
      // Overlays closed together (the map home's levels, all reset by the crown) release
      // their entries in one go: ONE history.go(-k) takes every released entry off the top,
      // so no leftover guard entries stay behind for Back or Forward to walk through.
      if (entry.idx === -1) return;
      released.current.add(entry.idx);
      if (flushQueued.current) return;
      flushQueued.current = true;
      Promise.resolve().then(() => {
        flushQueued.current = false;
        const gone = released.current;
        released.current = new Set();
        const cur = canHistory() ? window.history.state : null;
        if (!cur || !cur.guard || ownsTopEntry()) return;
        const owned = (i: number) => backGuards.current.some((g) => g.idx === i);
        let k = 0;
        while (histIdx.current - k > 0 && gone.has(histIdx.current - k) && !owned(histIdx.current - k)) k += 1;
        if (!k) return;
        selfPops.current += 1;
        if (k === 1) window.history.back();
        else window.history.go(-k);
      });
    };
  }, []);

  const scrollTop = () => {
    const main = document.getElementById('main-scroll');
    if (main) main.scrollTop = 0;
  };

  const commitNav = useCallback((next, replace: boolean, scroll: boolean) => {
    const same = sameNav(navRef.current, next);
    navRef.current = next;
    setNav(next);
    writeHistory(next, replace || same);
    if (scroll) scrollTop();
    // Whether they have a portal to open is asked once this has settled (settleRoute): approval or an admin's assist may come with it.
    if (ROUTES.accessFor(next) === 'contributor') gatePending.current = true;
  }, [writeHistory]);

  // Did a press bring us to this screen, or its address (a link, a refresh, Back)? The portal's pull-ups ask: only after a
  // press may one put an entry of its own in the history (the RULE above).
  const pressed = useRef(false);
  const byPress = useCallback(() => pressed.current, []);
  const go = useCallback((page: string, params = {}, opts?: any) => {
    if (AUTH_REQUIRED_PAGES.has(page) && !realUser && window.CC_AUTH) {
      showSignIn();
      return;
    }
    // The portal belongs to a Contributor. A guest signs in first and then lands on it, as with a link to it (settleRoute, below).
    if (window.CC_AUTH && !realUser && ROUTES.accessFor({ page, params }) === 'contributor') {
      pressed.current = true;
      commitNav({ page, params }, false, true);
      askedFrom.current = true;
      showSignIn();
      return;
    }
    pressed.current = true;
    commitNav({ page, params }, !!(opts && opts.replace), !(opts && opts.keepScroll));
  }, [realUser, commitNav]);

  // Hard reset: the address is REPLACED, not pushed — for transitions where the
  // screen we were on must not be a Back away (sign-out, post-auth routing, a
  // deep link landing on a screen the person may not have).
  const resetNav = useCallback((page: string, params = {}) => {
    pressed.current = false;
    commitNav({ page, params }, true, true);
  }, [commitNav]);

  // One Back press from the platform's own button (Capacitor). Returns false only
  // when there is genuinely nothing left to dismiss, and the caller then exits.
  // The browser's Back button never comes through here: popstate handles it. Closing
  // the overlay unregisters its guard, which pops the guard's own history entry.
  const handleBack = useCallback(() => {
    const guards = backGuards.current;
    if (guards.length) {
      const g = guards[guards.length - 1];
      try { if (g.close() === 'stay') return true; } catch (e) { /* a closed overlay is still handled */ }
      // If close() did not unmount it (a stale guard), drop it ourselves.
      backGuards.current = backGuards.current.filter((x) => x !== g);
      return true;
    }
    // idx 0 is the entry the person arrived on, i.e. the first screen.
    if (canHistory() && histIdx.current > 0) { window.history.back(); return true; }
    return false;
  }, []);

  // The Back arrow a page draws: the screen before this one, the same as the phone's own Back. A page that is the first
  // screen (a shared link, a refresh in a new tab) has none, so there it leads to the map.
  const goBack = useCallback(() => {
    if (canHistory() && histIdx.current > 0) window.history.back();
    else go('home');
  }, [go]);

  // "Browse as Guest" — dismiss the landing screen without signing in.
  // Independent of `authed`: the real-session bootstrap effect only ever
  // sets `authed`/`realUser`, never reads or clears this flag, so a guest
  // who later taps "Continue with Google" from within the app transitions
  // cleanly from guest → real session without a stale guest flag lingering.
  const browseAsGuest = useCallback(() => {
    try { sessionStorage.setItem(GUEST_KEY, '1'); } catch (e) {}
    // A link to a signed-in-only screen (/messages, /dashboard...) shows the sign-in
    // landing; choosing "browse as guest" there must land on the map, not that screen.
    if (window.CC_AUTH && ROUTES.accessFor(navRef.current) !== 'public') commitNav(HOME_NAV, true, true);
    askedFrom.current = false;
    setGuestMode(true);
  }, [commitNav]);
  const stayGuest = useCallback(() => {
    try { sessionStorage.setItem(GUEST_KEY, '1'); } catch (e) {}
    gatePending.current = false;
    setGuestMode(true);
  }, []);
  // The way back: leave guest browsing and show the landing screen, where
  // every way in lives (Google, emailed code). In-app "sign in" prompts use
  // this rather than jumping straight to Google, so a person without a Google
  // account (e.g. an owner on Outlook mail) is never dead-ended.
  const showSignIn = useCallback(() => {
    try { sessionStorage.removeItem(GUEST_KEY); } catch (e) {}
    setGuestMode(false);
  }, []);
  // openCreate(kind) opens a blank create sheet; openCreate(kind, record)
  // opens the same sheet pre-filled to edit that record.
  // A new one: openCreate('event', null, { letsStarter }) presets a Let's gathering; { date: 'YYYY-MM-DD' } the day; { placeId } one of
  // their places; { copy } another listing; { draft } one they kept; { words } what they had begun to say; { asMe } theirs, not an organisation's. An old one: { part, view } is where the editor opens (create.tsx).
  const openCreate = useCallback((kind, record, preset) => {
    setCreateEditing(record || null);
    setCreatePreset(preset || null);
    setCreateKind(kind);
  }, []);
  const closeCreate = useCallback(() => { setCreateKind(null); setCreateEditing(null); setCreatePreset(null); }, []);

  // ── Settle the screen the ADDRESS named against who the person is ─────────
  //  Only for screens reached by URL (a deep link, a refresh, Back/Forward): in-app
  //  go() keeps its own rules. The URL grants nothing; this just routes sensibly and
  //  the real walls (RLS, the admin/RPC guards) stay where they were:
  //    signed-in-only screen, signed out -> the sign-in landing, and the screen is KEPT
  //      so signing in lands right on it (email code: same page; Google: the stashed path)
  //    /dashboard, not a Contributor     -> the Become-a-Contributor nudge (an admin: /admin;
  //      an applicant whose application is pending keeps it: their Dashboard is the "being reviewed" page)
  //    /admin, not an admin              -> the map
  const gatePending = useRef(ROUTES.accessFor(boot.current.nav) !== 'public');
  const authRef = useRef({ authed, role, contributorStatus, guest: guestMode, teamPortalKnown, hasTeamPortal: false });
  authRef.current = { authed, role, contributorStatus, guest: guestMode, teamPortalKnown, hasTeamPortal: teamListings.length + ownListings.length > 0 };
  const settleRoute = useCallback((facts) => {
    if (!gatePending.current || !window.CC_AUTH) return;
    const n = navRef.current;
    const need = ROUTES.accessFor(n);
    if (need === 'public') { gatePending.current = false; return; }
    if (!facts.authed) {
      if (facts.guest) showSignIn();
      return; // keep waiting: the landing is showing and the screen is kept
    }
    // A citizen editor's memberships load after the session. Don't send them
    // to "Become a Contributor" before that answer is in.
    if (need === 'contributor' && facts.role !== 'contributor' && facts.teamPortalKnown !== true) return;
    gatePending.current = false;
    if (need === 'contributor' && facts.role !== 'contributor') {
      if (facts.hasTeamPortal) { /* editor or viewer of a live listing: keep the dashboard */ }
      else if (facts.role === 'admin') resetNav('admin');
      else if (facts.role === 'citizen' && facts.contributorStatus === 'pending') { /* their pending Dashboard */ }
      else { resetNav('apply'); toast(W.t('screen.apply.title') + ' to unlock your portal.', 'gold'); }
    } else if (need === 'admin' && facts.role !== 'admin') {
      resetNav('home');
      toast('That page is for admins.', 'red');
    }
  }, [resetNav, showSignIn, toast]);

  // Back from Google: we are on the site root; carry on to the screen the person
  // was on when they tapped sign-in (stashReturnPath). A deep link in the address bar wins.
  const restoreReturnPath = useCallback(() => {
    const rt = takeReturnPath();
    if (!rt || appPath() !== '/' || navRef.current.page !== 'home') return;
    const r = ROUTES.navFromPath(rt, '');
    if (!r.ok || sameNav(r.nav, HOME_NAV)) return;
    commitNav(r.nav, true, true);
    gatePending.current = ROUTES.accessFor(r.nav) !== 'public';
  }, [commitNav]);

  // A picked team listing, or (for someone who is not themselves a
  // contributor) the first live editor/viewer membership. A contributor's
  // own dashboard is unchanged until they pick another listing.
  const managedListing = (pickedTeamId && teamListings.find((t) => t.id === pickedTeamId))
    || (role !== 'contributor' && !ownListings.length && teamListings[0])
    || null;
  // Owning is a seat on the listing, not a kind of account: an admin can own one too.
  const ownsOne = role === 'contributor' || (!assistMode && ownListings.length > 0);
  const listingRole = managedListing ? managedListing.role : (ownsOne ? 'owner' : null);
  // active org the contributor manages: their real org (signed-in
  // contributor), a listing they edit, an assist-mode/freshly-onboarded org,
  // else demo Grace City. Crash-safe: always resolves to SOME contributor object.
  const activeContributorId = managedListing
    ? managedListing.id
    : myContributor
      ? myContributor.id
      : ((realUser && realUser.ownListingIds && realUser.ownListingIds[0]) || 'c1');
  actingAs = realUser && !assistMode && listingRole === 'owner' && isRealId(activeContributorId) ? activeContributorId : null;
  // The active Contributor's own events / places, whatever their status
  // (cancelled ones stay listed, with Restore). Dashboard only; never a public list.
  const ownEvents = useMemo(() => window.DATA.ownedRows(eventRows, activeContributorId), [eventRows, activeContributorId]);
  const ownPlaces = useMemo(() => window.DATA.ownedRows(placeRows, activeContributorId), [placeRows, activeContributorId]);
  // What a person does on a listing they look after is not counted as interest in it (taps.tsx).
  useEffect(() => {
    if (!window.CCTaps) return;
    window.CCTaps.setOwner((type, id) => (type === 'contributor' ? window.DATA.isMine({ realUser }, id) || (!!realUser && id === activeContributorId)
      : (type === 'event' ? ownEvents : ownPlaces).some((r) => r.id === id)));
  }, [realUser, activeContributorId, ownEvents, ownPlaces]);
  // Look one up by id for its own page. Searches every row we hold, cancelled
  // included: a cancelled row is only ever in memory for its owner (or an admin
  // assisting them), so this cannot hand one to the public.
  const findEvent = useCallback((id) => eventRows.find((e) => e.id === id) || null, [eventRows]);
  const findPlace = useCallback((id) => placeRows.find((p) => p.id === id) || null, [placeRows]);
  const activeContributor =
    (managedListing && managedListing.contributor)
    || (myContributor && myContributor.id === activeContributorId ? myContributor : null)
    || contributors.find((c) => c.id === activeContributorId)
    || contributors[0]
    || { id: 'c1', name: W.t('screen.fallback.ownPartnerName'), profilePhoto: '', coverPhoto: '', bio: '', followerCount: 0, dominantNiche: '', website: '', location: '', socials: {}, gallery: [] };

  const baseUser =
    role === 'admin' ? ADMIN_BASE
    : role === 'contributor'
      ? {
          id: activeContributor.id, name: activeContributor.name, role: 'contributor',
          profilePhoto: activeContributor.profilePhoto, coverPhoto: activeContributor.coverPhoto,
          bio: activeContributor.bio,
          followerCount: activeContributor.followerCount, orgId: activeContributor.id,
        }
      : CITIZEN_BASE;
  // Overlay the signed-in person's real identity: a person who owns an organisation is still themself. (Assist mode and the demo
  // draw the organisation.)
  const user = (realUser && !assistMode)
    ? { ...baseUser,
        id: realUser.id || baseUser.id,
        name: realUser.name || baseUser.name,
        // Empty (not the demo stock face) when the real user has no avatar →
        // Avatar renders their initials. Demo mode keeps baseUser's stock photo.
        profilePhoto: realUser.avatarUrl || '',
        // Real bio (may be empty — honest), never the demo persona's bio.
        bio: myProfileMeta ? (myProfileMeta.bio || '') : '',
        // Personal cover from profiles.cover_photo_urls[0] (Me click-to-change).
        coverPhoto: realUser.coverUrl || '' }
    : baseUser;

  // ── actions ─────────────────────────────────────────────────────
  // An application WAITS for an admin (founder decision D-12, migration 180):
  // nothing of the applicant's is public until they approve it, so submitting
  // lands the person on their pending Dashboard (banner + profile editor), not
  // on the map. Mirrors createEvent/createPlace's geocode-then-write shape
  // (same geocodeAddress helper) and their (form, done) signature so the
  // wizard can show a submitting state instead of navigating before the write
  // actually lands.
  const submitApplication = useCallback((form, done) => {
    const finish = (ok: boolean) => { if (done) done(ok); };
    const kind = contributorKindValue(form.kind);
    // Care / Recovery opts in to the map (#202): no address or pin unless they turned it on. The server enforces the same.
    const offMap = window.CCPresets.keepsOffMap(form);
    const noPin = !!form.noFixedLocation || offMap;
    const app = {
      id: 'app-mine', name: form.orgName, photo: (realUser && realUser.avatarUrl) || '',
      kind: kind, bio: form.bio, category: form.category, weeklyEvents: 1, status: 'pending',
      submittedAt: today(), location: noPin ? '' : form.location,
      lat: noPin ? null : form.lat, lng: noPin ? null : form.lng,
      noFixedLocation: !!form.noFixedLocation,
      website: form.website, socials: form.socials || {}, applicantName: (realUser && realUser.name) || '', isMine: true,
    };
    if (!realUser) {
      setMyApplication(app);
      setApplications((prev) => [app, ...prev.filter((a) => a.id !== 'app-mine')]);
      setContributorStatus('pending');
      toast('Application submitted. An admin will review it.', 'gold');
      go('dashboard');
      finish(true);
      return;
    }
    (async () => {
      try {
        // Prefer the location picker's own pin (user placed/confirmed it
        // directly on the map) over a blind re-geocode of the typed
        // address — MapTiler often can't resolve informal Pretoria
        // addresses, and the picker is the manual-correction path for
        // exactly that. Skip geocoding entirely for a "no fixed location"
        // contributor — there's no address to resolve, and the server
        // nulls physical_* regardless of what's sent here.
        const geo = noPin
          ? null
          : (typeof form.lat === 'number' && typeof form.lng === 'number')
            ? { lat: form.lat, lng: form.lng }
            : await geocodeAddress(form.location);
        const res = await authedFetch('/api/contributor/apply', {
          method: 'POST',
          body: JSON.stringify({
            display_name: form.orgName,
            contributor_kind: kind,
            contributor_category: form.category,
            bio: form.bio,
            no_fixed_location: !!form.noFixedLocation,
            show_on_map: form.showOnMap === true,
            physical_address: noPin ? null : form.location,
            physical_latitude: geo ? geo.lat : null,
            physical_longitude: geo ? geo.lng : null,
            website_url: form.website || null,
            // This route reads only the four original social columns; the
            // other platforms are added from the pending Dashboard
            // (PATCH /api/contributor/application) right after this.
            ...contributorSocialPayload(form.socials || {}, 'create'),
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (res.status === 409 && body.error === 'already_pending') {
            // Already waiting for an admin: take them to the pending Dashboard.
            if (!ownListings.length) setContributorStatus('pending');
            toast('Your application is already being reviewed.', 'gold');
            go('dashboard');
            finish(true);
            return;
          }
          // A 400 from this route is always a field-level message written
          // for the applicant (see /api/contributor/apply) — showing it
          // beats "please try again" when the fix is one field away.
          toast(body.error === 'already_approved'
            ? 'You are already ' + W.term('partner', 'a') + '. Refresh to see your Dashboard.'
            : (res.status === 400 && typeof body.error === 'string' && body.error)
              || 'Could not submit — please try again.', 'red');
          finish(false);
          return;
        }
        setMyApplication({ ...app, id: body.application_id || app.id, status: 'pending' });
        setApplications((prev) => [app, ...prev.filter((a) => a.id !== 'app-mine')]);
        if (!ownListings.length) setContributorStatus('pending');   // a second organisation waits without closing the first
        toast('Application submitted. An admin will review it soon.', 'gold');
        // Serving areas (#259): an applicant with no fixed location may have chosen where they serve. It saves AFTER the
        // application row exists (set_service_areas lets a pending applicant write their own choice), and a failure here
        // never undoes the application: they are told, and can add the areas from the pending Dashboard.
        if (form.noFixedLocation && form.serving && Array.isArray(form.serving.areaIds) && form.serving.areaIds.length) {
          window.CCServing.saveSelection(authedFetch, null, form.serving)
            .then((r) => { if (!r.ok) toast(window.MapV2Strings.serving.applyFailed, 'red'); })
            .catch(() => toast(window.MapV2Strings.serving.applyFailed, 'red'));
        }
        go('dashboard');
        finish(true);
      } catch (e) {
        console.warn('[apply] network error', e);
        toast('Could not submit — please check your connection and try again.', 'red');
        finish(false);
      }
    })();
  }, [realUser, toast, go, ownListings]);

  // Records a decision in local state. For a real admin this runs only AFTER
  // /api/admin/contributors/review succeeded (admin.tsx waits for the server;
  // opts.silent lets it show its own toast). In demo mode there is no server, so
  // approving the demo applicant's own application is what puts it live: it is
  // promoted into a Contributor the way approve_contributor_application does
  // for a real one.
  const reviewApplication = useCallback((id, status, note, opts) => {
    setApplications((prev) => prev.map((a) => (a.id === id ? { ...a, status, reviewNote: note || a.reviewNote, reviewedAt: today() } : a)));
    setMyApplication((m) => (m && m.id === id ? { ...m, status, reviewNote: note, reviewedAt: today() } : m));
    const mine = !realUser ? applications.find((x) => x.id === id && x.isMine) : null;
    if (mine && status === 'rejected') setContributorStatus('rejected');
    if (mine && status === 'approved') {
      setContributorStatus('approved');
      (async () => {
        const geo = mine.noFixedLocation
          ? null
          : (typeof mine.lat === 'number' && typeof mine.lng === 'number')
            ? { lat: mine.lat, lng: mine.lng }
            : await geocodeAddress(mine.location);
        const org = {
          id: uid('c'), name: mine.name || W.t('screen.fallback.ownPartnerName'), role: 'contributor', kind: mine.kind || 'organization', slug: null,
          bio: mine.bio || '', profilePhoto: mine.photo || '', coverPhoto: mine.coverPhoto || '',
          category: mine.category, website: mine.website || '', contactEmail: mine.contactEmail || '',
          location: mine.noFixedLocation ? '' : (mine.location || ''), members: [], followerCount: 0,
          noFixedLocation: !!mine.noFixedLocation,
          dominantNiche: (window.DATA.getItemCategory({ type: 'contributor', category: mine.category }) || { name: 'Community' }).name,
          collaborators: [], socials: mine.socials || {}, isMine: true, verified: true,
          lat: geo ? geo.lat : null, lng: geo ? geo.lng : null,
        };
        setContributors((prev) => [...prev.filter((c) => c.id !== org.id), org]);
        setMyContributor(org);
      })();
    }
    if (!(opts && opts.silent)) toast(status === 'approved' ? 'Application approved — contributor access granted.' : 'Application rejected.', status === 'approved' ? 'green' : 'red');
  }, [toast, realUser, applications]);

  // Demo mode only: the pending Dashboard's profile editor saves into the local
  // application (a real applicant's edits go to /api/contributor/application).
  const updateMyApplication = useCallback((patch) => {
    setMyApplication((m) => (m ? { ...m, ...patch } : m));
    setApplications((prev) => prev.map((a) => (a.id === 'app-mine' ? { ...a, ...patch } : a)));
  }, []);

  // Review a volunteer application; writes through to the volunteers API
  // (which notifies the applicant) for real contributors, with rollback.
  const reviewVolunteer = useCallback((id, status) => {
    const prevRow = volunteerApps.find((v) => v.id === id);
    setVolunteerApps((prev) => prev.map((v) => (v.id === id ? { ...v, status, reviewedAt: today() } : v)));
    toast(status === 'approved' ? 'Volunteer approved — they’ll be notified.' : 'Volunteer application declined.', status === 'approved' ? 'green' : 'gold');
    const slug = myContributor && myContributor.slug;
    if (!realUser || !isRealId(id) || !slug) return;
    (async () => {
      try {
        const res = await authedFetch('/api/contributor/' + slug + '/volunteers', {
          method: 'POST',
          body: JSON.stringify({ action: 'update_status', application_id: id, status }),
        });
        if (!res.ok) throw new Error('volunteer review ' + res.status);
      } catch (e) {
        if (prevRow) setVolunteerApps((prev) => prev.map((v) => (v.id === id ? prevRow : v)));
        toast('Could not save the review — please try again.', 'red');
      }
    })();
  }, [volunteerApps, myContributor, realUser, toast]);

  // Citizen applies to serve at an event/place. The handle segment is only
  // used by the API for the notification deep-link; the contributor is
  // resolved from the entity itself.
  const applyToVolunteer = useCallback((entityType, entityId, orgSlug) => {
    if (!realUser || !isRealId(entityId)) { toast('Volunteer application sent! 🙌', 'green'); return; }
    (async () => {
      try {
        const res = await authedFetch('/api/contributor/' + (orgSlug || 'apply') + '/volunteers', {
          method: 'POST',
          body: JSON.stringify({ action: 'apply', entity_type: entityType, entity_id: entityId }),
        });
        if (res.status === 409) { toast('You have already applied to serve here.', 'gold'); return; }
        const json = await res.json().catch(() => ({}));
        if (!res.ok) { toast(json.error || 'Could not send your application.', 'red'); return; }
        toast('Volunteer application sent! 🙌', 'green');
      } catch (e) { toast('Could not send your application.', 'red'); }
    })();
  }, [realUser, toast]);

  // Resolve a moderation report. UI statuses resolved/removed both persist
  // as 'actioned' (the notes carry the distinction); dismissed maps 1:1.
  const resolveReport = useCallback((id, status, resolution) => {
    const prevRow = reports.find((r) => r.id === id);
    setReports((prev) => prev.map((r) => (r.id === id ? { ...r, status, resolution: resolution || r.resolution, reviewedAt: today() } : r)));
    toast(status === 'resolved' ? 'Report resolved.' : status === 'removed' ? 'Content removed.' : 'Report dismissed.', status === 'dismissed' ? 'gold' : 'green');
    if (!realUser || !isRealId(id)) return;
    (async () => {
      try {
        const res = await authedFetch('/api/admin/reports/' + id, {
          method: 'PATCH',
          body: JSON.stringify({ status: status === 'dismissed' ? 'dismissed' : 'actioned', resolution_notes: resolution || null }),
        });
        if (!res.ok) throw new Error('report patch ' + res.status);
      } catch (e) {
        if (prevRow) setReports((prev) => prev.map((r) => (r.id === id ? prevRow : r)));
        toast('Could not update the report — please try again.', 'red');
      }
    })();
  }, [reports, realUser, toast]);

  // Delete the comment, visitor post or event update a report is about (admin only, after the page's confirm step). The server deletes the comment, resolves
  // the report and logs it; the card changes only once the server has said yes, so the screen never claims a deletion that failed.
  const removeReportedComment = useCallback(async (id) => {
    const prevRow = reports.find((r) => r.id === id);
    if (!prevRow) return false;
    const word = { place_post: 'Post', event_update: 'Update' }[prevRow.targetType] || 'Comment';
    const done = () => {
      setReports((prev) => prev.map((r) => (r.id === id ? { ...r, status: 'removed', resolution: word + ' deleted for violating guidelines.', reviewedAt: today() } : r)));
      toast(word + ' deleted.', 'green');
      return true;
    };
    if (!realUser || !isRealId(id)) return done();
    try {
      const res = await authedFetch('/api/admin/reports/' + id + '/remove-comment', { method: 'POST' });
      if (res.status === 409) { toast('Someone already resolved this report.', 'red'); return false; }
      if (!res.ok) throw new Error('remove comment ' + res.status);
      return done();
    } catch (e) {
      toast('Could not delete the ' + word.toLowerCase() + '. Please try again.', 'red');
      return false;
    }
  }, [reports, realUser, toast]);

  // Broadcast: optimistic local bubble; for a real contributor on a real
  // entity it writes through to the broadcasts API (which fans out
  // notifications + creates the 24h map bubble via DB trigger).
  const sendBroadcast = useCallback((kind: string, id, message) => {
    const setColl = kind === 'event' ? setEvents : setPlaces;
    setColl((prev) => prev.map((x) => (x.id === id ? { ...x, broadcast: { message, minsAgo: 0 } } : x)));
    const slug = myContributor && myContributor.slug;
    if (realUser && isRealId(id) && slug) {
      (async () => {
        try {
          const res = await authedFetch('/api/contributor/' + slug + '/broadcasts', {
            method: 'POST',
            body: JSON.stringify({ entity_type: kind, entity_id: id, body: message }),
          });
          if (!res.ok) throw new Error('broadcast ' + res.status);
          toast('Broadcast sent — bubble live on the map for 24h.', 'gold');
        } catch (e) {
          setColl((prev) => prev.map((x) => (x.id === id ? { ...x, broadcast: null } : x)));
          toast('Broadcast failed — please try again.', 'red');
        }
      })();
      return;
    }
    // Demo: keep the prototype's local notification for flavour.
    setNotifications((prev) => [{ id: uid('n'), type: 'broadcast', title: activeContributor.name + ' sent a broadcast', body: message, time: 'just now', read: false, photo: activeContributor.profilePhoto }, ...prev]);
    toast('Broadcast sent — bubble live on the map for 24h.', 'gold');
  }, [activeContributor, myContributor, realUser, toast]);

  // An update was posted on an event (its first words stand over the pin for a day, as the database keeps them), or its newest
  // one was removed (null). The rest of the app hears of it without a reload.
  const noteUpdate = useCallback((eventId, words) => {
    setEvents((prev) => prev.map((x) => (x.id === eventId
      ? { ...x, broadcast: words && (x.visibility || 'public') === 'public' ? { message: Array.from(words).slice(0, 160).join(''), minsAgo: 0 } : null } : x)));
  }, []);

  // Create event: demo mode stays local; a real signed-in user writes the
  // row through the supabase client (RLS: their own, or an organisation they own or edit). The pin
  // location comes from geocoding the address — no coordinates is still a
  // valid event (it lists, but can't sit on the map yet).
  const createEvent = useCallback((form, done) => {
    // done(ok, row): the created row comes back too (the Suggestions tab links a suggestion to it).
    const finish = (ok: boolean, row?: any) => { if (done) done(ok, row); };
    // asMe (Me's share box): made by the person for themself, whichever organisation is on screen
    const asMe = form.asMe === true;
    if (realUser && !asMe && listingRole === 'viewer') { toast('You can view this listing, not change it.', 'gold'); finish(false); return; }
    if (!realUser || !window.CC_SUPABASE) {
      const instant = (time) => { const d = form.date && time ? new Date(form.date + 'T' + time) : null; return d && !isNaN(d.getTime()) ? d : null; };
      const from = instant(form.time);
      const till = instant(form.endTime);
      const ev = {
        id: uid('e'), title: form.title, category: form.category, description: form.description,
        date: form.date, time: fmtTime(from), endTime: fmtTime(till), time24: form.time || '', endTime24: form.endTime || '',
        startsAt: from ? from.toISOString() : '', endsAt: till ? till.toISOString() : '', status: 'published', visibility: 'public',
        location: form.location, address: form.address,
        organizerName: asMe ? user.name : activeContributor.name, organizerId: asMe ? user.id : activeContributorId,
        isLive: false, isBusy: false, connectCount: 0, considerCount: 0,
        volunteeringEnabled: !!form.volunteeringEnabled,
        placeId: form.placeId || '', purpose: window.EventExtras.cleanPurpose(form.purpose), bringItems: window.EventExtras.cleanBring(form.bring),
        attendeesVisible: ['public', 'authenticated', 'count_only'].includes(form.attendeesVisible)
          ? form.attendeesVisible : 'authenticated',
        coverPhoto: form.coverPhoto || '',
        gallery: form.gallery || [], broadcast: null, website: form.website || '',
        socials: form.socials || {}, tags: form.tags || [],
        letsStarter: window.LETS ? window.LETS.markOf(form.letsStarter) : '',
        mapX: form.mapX || 48, mapY: form.mapY || 50,
      };
      setEvents((prev) => [ev, ...prev]);
      if (form.launchBroadcast) {
        ev.broadcast = { message: form.launchBroadcast, minsAgo: 0 };
        setNotifications((prev) => [{ id: uid('n'), type: 'broadcast', title: activeContributor.name + ' sent a broadcast', body: form.launchBroadcast, time: 'just now', read: false, photo: activeContributor.profilePhoto }, ...prev]);
      }
      toast('Your event is on the map.', 'green');
      finish(true, ev);
      return;
    }
    (async () => {
      try {
        const start = form.date && form.time ? new Date(form.date + 'T' + form.time) : null;
        if (!start || isNaN(start.getTime())) { toast('Please pick a date and start time.', 'red'); finish(false); return; }
        const end = form.endTime ? new Date(form.date + 'T' + form.endTime) : null;
        if (form.needsConfirm) { toast('Check the pin on the map first: is it the right spot?', 'gold'); finish(false); return; }
        // The picker's pin first (the owner saw it), like places and contributors; else a confident geocode; else no pin.
        const geo = pickedPin(form) || await geocodeAddress(form.address || form.location);
        const socials = form.socials || {};
        const row: Record<string, any> = {
          title: form.title,
          description: form.description || '',
          category: form.category,
          date: start.toISOString(),
          end_time: end && !isNaN(end.getTime()) ? end.toISOString() : null,
          location: [form.location, form.address].filter(Boolean).join(', '),
          created_by: realUser.id,
          contributor_id: !asMe && (listingRole === 'owner' || listingRole === 'editor') ? activeContributorId : null,
          image_url: form.coverPhoto || null,
          website_url: webAddress(form.website),
          volunteer_openings: !!form.volunteeringEnabled,
          attendees_visible: ['public', 'authenticated', 'count_only'].includes(form.attendeesVisible)
            ? form.attendeesVisible : 'authenticated',
          latitude: geo ? geo.lat : null,
          longitude: geo ? geo.lng : null,
          ...window.DATA.socialsToRow(socials, 'event'),
        };
        if (window.LETS && window.LETS.markOf(form.letsStarter)) row.lets_starter = form.letsStarter;
        Object.assign(row, window.EventExtras.rowFor(form));
        const more = window.CCStudio.datesOf(form);
        const series = more.length ? window.CCStudio.seriesFor(form, more.length + 1) : null;
        if (series) Object.assign(row, { is_recurring: true, recurring_pattern: series });
        const { data, error } = await window.CC_SUPABASE.from('events').insert(row).select('*').single();
        if (error) throw error;
        const gallery = await syncListingGallery(window.CC_SUPABASE, 'event', data.id, form.gallery, realUser.id);
        const rest = series ? await addDates(data, more, form, realUser.id) : [];
        const told = (await Promise.all([window.CCDetails.save('event', data.id, form.details), window.CCTags.save('event', data.id, form.words)])).every(Boolean);
        setEvents((prev) => [{ ...adaptEvent(data), gallery }, ...rest, ...prev]);
        if (rest.length < more.length) toast('The first date is on the map, but not the others. Open the event to add them.', 'red');
        else toast(geo ? (rest.length ? 'All ' + (rest.length + 1) + ' dates are on the map.' : 'Your event is on the map.') : 'Your event is published. We couldn’t place that address on the map with confidence, so edit it and set the pin.', 'green');
        if (!told) toast(DETAILS_LOST, 'red');
        if (form.launchBroadcast && !asMe && role === 'contributor') sendBroadcast('event', data.id, form.launchBroadcast);
        finish(true, data);
      } catch (e) {
        console.warn('[createEvent]', e);
        const msg = String((e && (e.message || e.details)) || '');
        if (msg.indexOf('lets_event_rate_limited') !== -1) {
          toast('You can start four Let\'s gatherings in 30 days.', 'gold');
        } else if (msg.indexOf('community_event_rate_limited') !== -1) {
          toast('You can share one community event in 30 days.', 'gold');
        } else {
          toast('Could not publish the event — please try again.', 'red');
        }
        finish(false);
      }
    })();
  }, [activeContributor, activeContributorId, user.id, user.name, realUser, role, listingRole, sendBroadcast, toast]);

  // Update event: same field mapping as createEvent, targeted with .eq('id').
  // RLS already grants UPDATE to the owner (or admin) — no server route needed.
  // Re-geocodes only if the location/address text actually changed, so a plain
  // "fix a typo in the description" edit doesn't cost a network round-trip.
  const updateEvent = useCallback((id, form, done) => {
    const finish = (ok: boolean) => { if (done) done(ok); };
    if (realUser && listingRole === 'viewer') { toast('You can view this listing, not change it.', 'gold'); finish(false); return; }
    if (!realUser || !window.CC_SUPABASE) {
      setEvents((prev) => prev.map((e) => (e.id === id ? {
        ...e, title: form.title, category: form.category, description: form.description,
        date: form.date, time: form.time, endTime: form.endTime, location: form.location, address: form.address,
        coverPhoto: form.coverPhoto || '', socials: form.socials || {}, website: form.website || '',
        volunteeringEnabled: !!form.volunteeringEnabled,
        placeId: form.placeId || '', purpose: window.EventExtras.cleanPurpose(form.purpose), bringItems: window.EventExtras.cleanBring(form.bring),
        attendeesVisible: ['public', 'authenticated', 'count_only'].includes(form.attendeesVisible)
          ? form.attendeesVisible : 'authenticated',
        gallery: Array.isArray(form.gallery) ? form.gallery : (e.gallery || []),
      } : e)));
      toast('Event updated.', 'green');
      finish(true);
      return;
    }
    (async () => {
      try {
        const start = form.date && form.time ? new Date(form.date + 'T' + form.time) : null;
        if (!start || isNaN(start.getTime())) { toast('Please pick a date and start time.', 'red'); finish(false); return; }
        const end = form.endTime ? new Date(form.date + 'T' + form.endTime) : null;
        const existing = eventRows.find((e) => e.id === id);
        const newLocation = [form.location, form.address].filter(Boolean).join(', ');
        if (form.needsConfirm) { toast('Check the pin on the map first: is it the right spot?', 'gold'); finish(false); return; }
        const locationChanged = !existing || newLocation !== existing.location;
        const oldPin = existing && typeof existing.lat === 'number' ? { lat: existing.lat, lng: existing.lng } : null;
        // The picker's pin when the form has one (null clears it); otherwise new words are re-placed confidently or not at all.
        const picker = fromPicker(form);
        const picked = pickedPin(form);
        const pinChanged = picker && !samePin(picked, oldPin);
        const geo = picker ? picked : (locationChanged ? await geocodeAddress(form.address || form.location) : null);
        const socials = form.socials || {};
        const row: Record<string, any> = {
          title: form.title,
          description: form.description || '',
          category: form.category,
          date: start.toISOString(),
          end_time: end && !isNaN(end.getTime()) ? end.toISOString() : null,
          location: newLocation,
          image_url: form.coverPhoto || null,
          website_url: webAddress(form.website),
          volunteer_openings: !!form.volunteeringEnabled,
          attendees_visible: ['public', 'authenticated', 'count_only'].includes(form.attendeesVisible)
            ? form.attendeesVisible : 'authenticated',
          ...window.DATA.socialsToRow(socials, 'event'),
        };
        if (picker ? pinChanged : locationChanged) { row.latitude = geo ? geo.lat : null; row.longitude = geo ? geo.lng : null; }
        Object.assign(row, window.EventExtras.rowFor(form, existing));
        // more dates added to an event that is already up: it joins them as one series
        const more = window.CCStudio.datesOf(form);
        if (more.length) Object.assign(row, { is_recurring: true, recurring_pattern: window.CCStudio.seriesFor(form, more.length + 1, existing && existing.seriesId) });
        const { data, error } = await window.CC_SUPABASE.from('events').update(row).eq('id', id).select('*').single();
        if (error) throw error;
        const gallery = await syncListingGallery(window.CC_SUPABASE, 'event', id, form.gallery, realUser.id);
        const rest = more.length ? await addDates(data, more, form, realUser.id) : [];
        const told = (await Promise.all([window.CCDetails.save('event', id, form.details), window.CCTags.save('event', id, form.words)])).every(Boolean);
        setEvents((prev) => rest.concat(prev.map((e) => (e.id === id ? { ...adaptEvent(data), status: e.status, gallery } : e))));
        if (rest.length < more.length) toast('Your changes are saved, but the extra dates are not. Please add them again.', 'red');
        else if (!told) toast(DETAILS_LOST, 'red');
        else toast('Event updated.', 'green');
        finish(true);
      } catch (e) {
        console.warn('[updateEvent]', e);
        toast('Could not save changes — please try again.', 'red');
        finish(false);
      }
    })();
  }, [eventRows, realUser, listingRole, toast]);

  // Cancel/restore: a status flip only, never a delete — a cancelled event
  // stays in the DB and remains directly viewable (RLS explicitly allows
  // status='cancelled' reads), it just drops off primary discovery surfaces.
  const setEventStatus = useCallback((id, status, done) => {
    const finish = (ok: boolean) => { if (done) done(ok); };
    if (realUser && listingRole === 'viewer') { toast('You can view this listing, not change it.', 'gold'); finish(false); return; }
    setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, status } : e)));
    if (!realUser || !window.CC_SUPABASE) { finish(true); return; }
    (async () => {
      try {
        const { error } = await window.CC_SUPABASE.from('events').update({ status }).eq('id', id);
        if (error) throw error;
        toast(status === 'cancelled' ? 'Event cancelled.' : 'Event restored.', 'gold');
        finish(true);
      } catch (e) {
        console.warn('[setEventStatus]', e);
        setEvents((prev) => prev.map((ev) => (ev.id === id ? { ...ev, status: status === 'cancelled' ? 'published' : 'cancelled' } : ev)));
        toast('Could not update the event — please try again.', 'red');
        finish(false);
      }
    })();
  }, [realUser, listingRole, toast]);

  // Create place: places.latitude/longitude are NOT NULL, so a real place
  // needs a geocodable address — we refuse (with guidance) rather than
  // fabricate coordinates.
  const createPlace = useCallback((form, done) => {
    const finish = (ok: boolean, row?: any) => { if (done) done(ok, row); };
    if (realUser && listingRole === 'viewer') { toast('You can view this listing, not change it.', 'gold'); finish(false); return; }
    if (!realUser || !window.CC_SUPABASE) {
      const pl = {
        id: uid('p'), name: form.name, category: form.category, description: form.description,
        address: form.address, organizerName: activeContributor.name, organizerId: activeContributorId,
        coverPhoto: form.coverPhoto || '',
        gallery: form.gallery || [], openHours: form.openHours || '', website: form.website || '', phone: form.phone || '', status: 'published',
        volunteeringEnabled: !!form.volunteeringEnabled, followerCount: 0,
        mapX: form.mapX || 52, mapY: form.mapY || 46, associatedEventIds: [], socials: form.socials || {},
      };
      setPlaces((prev) => [pl, ...prev]);
      toast('Your place is on the map.', 'green');
      finish(true, pl);
      return;
    }
    (async () => {
      try {
        if (form.needsConfirm) { toast('Check the pin on the map first: is it the right spot?', 'gold'); finish(false); return; }
        const geo = pickedPin(form) || await geocodeAddress(form.address);
        if (!geo) { toast('We couldn’t place that address with confidence — add a suburb and city, or set the pin on the map.', 'red'); finish(false); return; }
        const categoryId = await getCategoryId(form.category);
        const row = {
          name: form.name,
          description: form.description || '',
          address: form.address,
          category_id: categoryId,
          custom_category: categoryId ? null : (form.category || null),
          image_url: form.coverPhoto || null,
          open_hours: form.openHours || null,
          phone: (form.phone || '').trim() || null,
          website: webAddress(form.website),
          latitude: geo.lat,
          longitude: geo.lng,
          created_by: realUser.id,
          contributor_id: listingRole === 'owner' || listingRole === 'editor' ? activeContributorId : null,
          volunteer_openings: !!form.volunteeringEnabled,
          ...window.DATA.socialsToRow(form.socials || {}, 'place'),
        };
        const { data, error } = await window.CC_SUPABASE.from('places').insert(row).select('*').single();
        if (error) throw error;
        const gallery = await syncListingGallery(window.CC_SUPABASE, 'place', data.id, form.gallery, realUser.id);
        // The insert returns a raw row (no category embed); resolve the slug locally.
        setPlaces((prev) => [{ ...adaptPlace(data), category: form.category || '', gallery }, ...prev]);
        if ((await Promise.all([window.CCDetails.save('place', data.id, form.details), window.CCTags.save('place', data.id, form.words)])).every(Boolean)) toast('Your place is on the map.', 'green');
        else toast(DETAILS_LOST, 'red');
        finish(true, data);
      } catch (e) {
        console.warn('[createPlace]', e);
        toast('Could not publish the place — please try again.', 'red');
        finish(false);
      }
    })();
  }, [activeContributor, activeContributorId, realUser, listingRole, toast]);

  // Update place: same field mapping as createPlace. Re-geocodes only when
  // the address text actually changed. open_hours/status are new v1 columns
  // (migration 167 — supabase/migrations/167_place_status_open_hours_news_posts.sql).
  const updatePlace = useCallback((id, form, done) => {
    const finish = (ok: boolean) => { if (done) done(ok); };
    if (realUser && listingRole === 'viewer') { toast('You can view this listing, not change it.', 'gold'); finish(false); return; }
    if (!realUser || !window.CC_SUPABASE) {
      setPlaces((prev) => prev.map((p) => (p.id === id ? {
        ...p, name: form.name, category: form.category, description: form.description,
        address: form.address, coverPhoto: form.coverPhoto || '',
        openHours: form.openHours || '', phone: form.phone || '', website: form.website || '', socials: form.socials || {},
        volunteeringEnabled: !!form.volunteeringEnabled,
        gallery: Array.isArray(form.gallery) ? form.gallery : (p.gallery || []),
      } : p)));
      toast('Place updated.', 'green');
      finish(true);
      return;
    }
    (async () => {
      try {
        const existing = placeRows.find((p) => p.id === id);
        if (form.needsConfirm) { toast('Check the pin on the map first: is it the right spot?', 'gold'); finish(false); return; }
        const addressChanged = !existing || form.address !== existing.address;
        const oldPin = existing && typeof existing.lat === 'number' ? { lat: existing.lat, lng: existing.lng } : null;
        const picker = fromPicker(form);
        const picked = pickedPin(form);
        const pinChanged = picker && !samePin(picked, oldPin);
        const geo = picker ? picked : (addressChanged ? await geocodeAddress(form.address) : null);
        // places.latitude/longitude are NOT NULL: a place always keeps a pin the owner can see.
        if ((picker || addressChanged) && !geo) { toast('We couldn’t place that address with confidence — add a suburb and city, or set the pin on the map.', 'red'); finish(false); return; }
        const categoryId = await getCategoryId(form.category);
        const row: Record<string, any> = {
          name: form.name,
          description: form.description || '',
          address: form.address,
          category_id: categoryId,
          custom_category: categoryId ? null : (form.category || null),
          image_url: form.coverPhoto || null,
          open_hours: form.openHours || null,
          phone: (form.phone || '').trim() || null,
          website: webAddress(form.website),
          volunteer_openings: !!form.volunteeringEnabled,
          ...window.DATA.socialsToRow(form.socials || {}, 'place'),
        };
        if (geo && (picker ? pinChanged : addressChanged)) { row.latitude = geo.lat; row.longitude = geo.lng; }
        const { data, error } = await window.CC_SUPABASE.from('places').update(row).eq('id', id).select('*').single();
        if (error) throw error;
        const gallery = await syncListingGallery(window.CC_SUPABASE, 'place', id, form.gallery, realUser.id);
        setPlaces((prev) => prev.map((p) => (p.id === id ? { ...adaptPlace(data), ...window.CCLook.ofPlace(p.look, data.image_url || ''), category: form.category || p.category, status: p.status, gallery } : p)));
        if ((await Promise.all([window.CCDetails.save('place', id, form.details), window.CCTags.save('place', id, form.words)])).every(Boolean)) { if (!form.quiet) toast('Place updated.', 'green'); }
        else toast(DETAILS_LOST, 'red');
        finish(true);
      } catch (e) {
        console.warn('[updatePlace]', e);
        toast('Could not save changes — please try again.', 'red');
        finish(false);
      }
    })();
  }, [placeRows, realUser, listingRole, toast]);

  /** How a place looks, where it differs from its organisation (page-look.tsx; place_looks, migration 235). Answers whether it was kept. */
  const savePlaceLook = useCallback(async (id: string, look: import('./look').PlaceLook) => {
    if (!realUser || !window.CC_SUPABASE) return false;
    const { error } = await window.CC_SUPABASE.from('place_looks').upsert({ place_id: id, ...look }, { onConflict: 'place_id' });
    if (error) { console.warn('[savePlaceLook]', error); return false; }
    setPlaces((prev) => prev.map((p) => (p.id === id ? { ...p, ...window.CCLook.ofPlace(look, p.coverPhoto) } : p)));
    return true;
  }, [realUser]);

  const setPlaceStatus = useCallback((id, status, done) => {
    const finish = (ok: boolean) => { if (done) done(ok); };
    if (realUser && listingRole === 'viewer') { toast('You can view this listing, not change it.', 'gold'); finish(false); return; }
    setPlaces((prev) => prev.map((p) => (p.id === id ? { ...p, status } : p)));
    if (!realUser || !window.CC_SUPABASE) { finish(true); return; }
    (async () => {
      try {
        const { error } = await window.CC_SUPABASE.from('places').update({ status }).eq('id', id);
        if (error) throw error;
        toast(status === 'cancelled' ? 'Place cancelled.' : 'Place restored.', 'gold');
        finish(true);
      } catch (e) {
        console.warn('[setPlaceStatus]', e);
        setPlaces((prev) => prev.map((p) => (p.id === id ? { ...p, status: status === 'cancelled' ? 'published' : 'cancelled' } : p)));
        toast('Could not update the place — please try again.', 'red');
        finish(false);
      }
    })();
  }, [realUser, listingRole, toast]);

  // Onboarding: for a real (admin-approved) contributor this persists the
  // profile via /api/contributor/setup (+ the contributor-profile route for
  // logo/address/socials), then flips the in-app surface to their dashboard.
  const completeOnboarding = useCallback((form, done) => {
    const finish = (ok: boolean) => { if (done) done(ok); };
    const localOrg = {
      id: (myContributor && myContributor.id) || uid('c'),
      name: form.name || (myApplication && myApplication.name) || W.t('screen.fallback.ownPartnerName'),
      role: 'contributor', kind: 'organization', slug: null,
      bio: form.bio, profilePhoto: form.profilePhoto || '', coverPhoto: form.coverPhoto || '',
      category: form.category, website: form.website, contactEmail: form.contactEmail || '',
      location: form.noFixedLocation ? '' : (form.location || ''), members: form.members || [], followerCount: 0,
      noFixedLocation: !!form.noFixedLocation,
      dominantNiche: (window.DATA.getItemCategory({ type: 'contributor', category: form.category }) || { name: 'Community' }).name,
      collaborators: [], socials: form.socials || {}, isMine: true, verified: true,
    };
    if (!realUser) {
      // Demo mode still geocodes (same helper, same MapTiler key) so a
      // demo contributor shows up on the map exactly like a real one —
      // this is also what makes the flow deterministically e2e-testable
      // without a live Supabase session. Prefers the location picker's own
      // pin (see submitApplication) over a blind re-geocode. Skipped
      // entirely for a "no fixed location" contributor — no pin by design.
      (async () => {
        const geo = form.noFixedLocation
          ? null
          : (typeof form.lat === 'number' && typeof form.lng === 'number')
            ? { lat: form.lat, lng: form.lng }
            : await geocodeAddress(form.location);
        const org = { ...localOrg, lat: geo ? geo.lat : null, lng: geo ? geo.lng : null };
        setContributors((prev) => [...prev, org]);
        setMyContributor(org);
        setRole('contributor');
        toast('Welcome aboard! Your contributor profile is live.', 'green');
        go('dashboard');
        finish(true);
      })();
      return;
    }
    (async () => {
      try {
        const asUrl = (v) => (v && v.trim() ? (/^https?:\/\//i.test(v.trim()) ? v.trim() : 'https://' + v.trim()) : null);
        const setupRes = await authedFetch('/api/contributor/setup', {
          method: 'POST',
          body: JSON.stringify({
            display_name: form.name || W.t('screen.fallback.ownPartnerName'),
            contact_email: form.contactEmail || null,
            website_url: asUrl(form.website),
            bio: form.bio || null,
          }),
        });
        if (!setupRes.ok) {
          const body = await setupRes.json().catch(() => ({}));
          toast(body.error || 'Could not complete setup — please try again.', 'red');
          finish(false);
          return;
        }
        // Best-effort extras — profile route is additive and allowlisted.
        // Geocode (or use the location picker's own pin) so this step's
        // address doesn't leave physical_latitude/longitude stale against
        // whatever apply.tsx wrote earlier — the route has always accepted
        // these two fields, this call just never sent them before.
        const socials = form.socials || {};
        let onboardGeo = form.noFixedLocation
          ? null
          : (typeof form.lat === 'number' && typeof form.lng === 'number')
            ? { lat: form.lat, lng: form.lng }
            : null;
        if (!form.noFixedLocation && !onboardGeo && form.location) onboardGeo = await geocodeAddress(form.location);
        await authedFetch('/api/contributor/profile', {
          method: 'POST',
          body: JSON.stringify({
            bio: form.bio || undefined,
            website_url: asUrl(form.website) || undefined,
            contributor_no_fixed_location: !!form.noFixedLocation,
            physical_address: form.noFixedLocation ? null : (form.location || undefined),
            physical_latitude: form.noFixedLocation ? null : (onboardGeo ? onboardGeo.lat : undefined),
            physical_longitude: form.noFixedLocation ? null : (onboardGeo ? onboardGeo.lng : undefined),
            logo_url: form.profilePhoto && /^https:\/\//i.test(form.profilePhoto) ? form.profilePhoto : undefined,
            ...contributorSocialPayload(socials, 'create'),
            contributor_contact_email: form.contactEmail || undefined,
          }),
        }).catch(() => {});
        // Refresh identity from the DB (slug included) so the dashboard is real.
        const { data: prof } = await readOrganisations((columns) => window.CC_SUPABASE
          .from('contributors')
          .select<string, any>(columns)
          .eq('id', activeContributorId)
          .maybeSingle());
        const org = prof ? { ...adaptContributor(prof), isMine: true } : localOrg;
        setContributors((prev) => {
          const byId = new Map(prev.map((c) => [c.id, c]));
          byId.set(org.id, org);
          return [...byId.values()];
        });
        setMyContributor(org);
        setRole('contributor');
        toast('Welcome aboard! Your contributor profile is live.', 'green');
        go('dashboard');
        finish(true);
      } catch (e) {
        console.warn('[onboarding]', e);
        toast('Could not complete setup — please try again.', 'red');
        finish(false);
      }
    })();
  }, [myApplication, myContributor, activeContributorId, realUser, toast, go]);

  // Edit-later counterpart to completeOnboarding: /api/contributor/profile
  // already existed and already allowlists exactly these fields server-side
  // (bio, website, socials, address, logo, gallery) — it was just never
  // called again after the one-time onboarding wizard. Same route, reused.
  // Re-geocodes only when the address text actually changed (same guard
  // shape as updateEvent/updatePlace) — otherwise an address edit here
  // would silently leave the map pin at its old location.
  const updateContributorProfile = useCallback((fields, done) => {
    const finish = (ok: boolean) => { if (done) done(ok); };
    const asUrl = (v) => (v && v.trim() ? (/^https?:\/\//i.test(v.trim()) ? v.trim() : 'https://' + v.trim()) : null);
    const locationChanged = fields.location !== undefined && fields.location !== activeContributor.location;
    const payload: Record<string, any> = {
      bio: fields.bio ?? undefined,
      website_url: fields.website !== undefined ? asUrl(fields.website) : undefined,
      contributor_no_fixed_location: fields.noFixedLocation !== undefined ? !!fields.noFixedLocation : undefined,
      open_to_collaborate: fields.openToCollaborate !== undefined ? !!fields.openToCollaborate : undefined,
      physical_address: fields.noFixedLocation ? null : (fields.location ?? undefined),
      logo_url: fields.profilePhoto && /^https:\/\//i.test(fields.profilePhoto) ? fields.profilePhoto : undefined,
      ...(fields.socials ? contributorSocialPayload(fields.socials, 'update') : {}),
      gallery_urls: fields.gallery ?? undefined,
      contributor_contact_email: fields.contactEmail !== undefined ? (fields.contactEmail || null) : undefined,
    };
    // the owner's alone, and only once the database has them (migration 235)
    if (listingRole !== 'editor' && fields.pageColour !== undefined) Object.assign(payload, { page_colour: fields.pageColour || null, page_plain: !!fields.pagePlain });
    if (listingRole !== 'editor' && fields.pageAccent !== undefined && fields.pageGround !== undefined) Object.assign(payload, { page_accent: fields.pageAccent || null, page_ground: fields.pageGround || null });
    if (listingRole === 'editor' && fields.category !== undefined) payload.contributor_category = fields.category || null;
    if (!realUser) {
      setMyContributor((prev) => prev ? { ...prev, bio: fields.bio, website: fields.website, contactEmail: fields.contactEmail !== undefined ? fields.contactEmail : prev.contactEmail, location: fields.noFixedLocation ? '' : fields.location, noFixedLocation: !!fields.noFixedLocation, openToCollaborate: fields.openToCollaborate !== undefined ? !!fields.openToCollaborate : !!prev.openToCollaborate, profilePhoto: fields.profilePhoto || prev.profilePhoto, socials: fields.socials || prev.socials, gallery: fields.gallery || prev.gallery } : prev);
      toast('Profile updated.', 'green');
      finish(true);
      return;
    }
    if (listingRole === 'viewer') {
      toast('You can view this listing, not change it.', 'gold');
      finish(false);
      return;
    }
    const editorSave = listingRole === 'editor';
    const slug = activeContributor && activeContributor.slug;
    if (editorSave && !slug) {
      toast('Could not save this listing — please try again.', 'red');
      finish(false);
      return;
    }
    (async () => {
      try {
        if (!fields.noFixedLocation && locationChanged) {
          const geo = await geocodeAddress(fields.location);
          payload.physical_latitude = geo ? geo.lat : null;
          payload.physical_longitude = geo ? geo.lng : null;
        } else if (fields.noFixedLocation) {
          payload.physical_latitude = null;
          payload.physical_longitude = null;
        }
        const res = await authedFetch(editorSave ? '/api/contributor/' + encodeURIComponent(slug) + '/profile' : '/api/contributor/profile', { method: 'POST', body: JSON.stringify(payload) });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          toast(body.error || 'Could not save your profile — please try again.', 'red');
          finish(false);
          return;
        }
        const { data: prof } = await readOrganisations((columns) => window.CC_SUPABASE
          .from('contributors')
          .select<string, any>(columns)
          .eq('id', activeContributorId)
          .maybeSingle());
        if (prof) {
          const org = { ...adaptContributor(prof), isMine: !editorSave };
          setContributors((prev) => { const byId = new Map(prev.map((c) => [c.id, c])); byId.set(org.id, org); return [...byId.values()]; });
          if (editorSave) setTeamListings((prev) => prev.map((t) => (t.id === org.id ? { ...t, contributor: org } : t)));
          else { setMyContributor(org); setOwnListings((prev) => prev.map((o) => (o.id === org.id ? org : o))); }
        }
        if (await window.CCTags.save('contributor', activeContributorId, fields.words)) { if (!fields.quiet) toast('Profile updated.', 'green'); }
        else toast(TAGS_LOST, 'red');
        finish(true);
      } catch (e) {
        console.warn('[updateContributorProfile]', e);
        toast('Could not save your profile — please try again.', 'red');
        finish(false);
      }
    })();
  }, [activeContributor, activeContributorId, listingRole, realUser, toast]);

  // ── Cover photos ── consumes the already-built, tested multi-photo store
  // (/api/contributor/cover-photos: POST upload+append, PATCH reorder/
  // caption, DELETE by index; up to 5, first = the public hero image). This
  // had no dashboard UI at all until now.
  const applyCoverPhotos = useCallback((photos) => {
    const put = (c) => ({ ...c, ...coverOf(photos, !!c.pagePlain) });
    setMyContributor((prev) => (prev ? put(prev) : prev));
    setContributors((prev) => prev.map((c) => (c.id === activeContributorId ? put(c) : c)));
    setOwnListings((prev) => prev.map((c) => (c.id === activeContributorId ? put(c) : c)));
  }, [activeContributorId]);

  /** A new picture in place of the first one, which is the cover people see. The others stay as they are. */
  const changeCoverPhoto = useCallback((file, done) => {
    (async () => {
      try {
        applyCoverPhotos(await uploadImage(file, { scope: 'contributor-cover', first: true }));
        toast(window.MapV2Strings.me.face.keptCover, 'green');
        done(true);
      } catch (e) {
        toast((e && e.message) || window.MapV2Strings.me.face.failed, 'red');
        done(false);
      }
    })();
  }, [toast, applyCoverPhotos]);

  const addCoverPhoto = useCallback((file, caption, done) => {
    const finish = (ok: boolean) => { if (done) done(ok); };
    if (!realUser) { toast('Sign in to upload a cover photo.', 'gold'); finish(false); return; }
    (async () => {
      try {
        const photos = await uploadImage(file, { scope: 'contributor-cover', caption });
        applyCoverPhotos(photos);
        toast('Cover photo added.', 'green');
        finish(true);
      } catch (e) {
        toast((e && e.message) || 'Could not upload your cover photo.', 'red');
        finish(false);
      }
    })();
  }, [realUser, toast, applyCoverPhotos]);

  const deleteCoverPhoto = useCallback((index, done) => {
    const finish = (ok: boolean) => { if (done) done(ok); };
    if (!realUser) { finish(false); return; }
    (async () => {
      try {
        const res = await authedFetch('/api/contributor/cover-photos?index=' + index, { method: 'DELETE' });
        if (!res.ok) { toast('Could not remove that photo — please try again.', 'red'); finish(false); return; }
        const { photos } = await res.json();
        applyCoverPhotos(photos);
        finish(true);
      } catch (e) {
        toast('Could not remove that photo — please try again.', 'red');
        finish(false);
      }
    })();
  }, [realUser, toast, applyCoverPhotos]);

  /** The covers as one list, in one go: their order, their words, and what matters in each (page-look.tsx). Answers whether it went through. */
  const saveCoverPhotos = useCallback(async (photos: import('./look').Cover[]) => {
    try {
      const res = await authedFetch('/api/contributor/cover-photos', { method: 'PATCH', body: JSON.stringify({ photos }) });
      if (!res.ok) return false;
      applyCoverPhotos((await res.json()).photos);
      return true;
    } catch (e) { return false; }
  }, [applyCoverPhotos]);

  const updateCoverPhotoCaption = useCallback((index, caption, done) => {
    const finish = (ok: boolean) => { if (done) done(ok); };
    if (!realUser) { finish(false); return; }
    const current = (activeContributor.coverPhotos || []).map((p, i) => (i === index ? { ...p, caption } : p));
    (async () => {
      try {
        const res = await authedFetch('/api/contributor/cover-photos', { method: 'PATCH', body: JSON.stringify({ photos: current }) });
        if (!res.ok) { toast('Could not save that caption — please try again.', 'red'); finish(false); return; }
        const { photos } = await res.json();
        applyCoverPhotos(photos);
        finish(true);
      } catch (e) {
        toast('Could not save that caption — please try again.', 'red');
        finish(false);
      }
    })();
  }, [realUser, toast, applyCoverPhotos, activeContributor]);

  // ── News posts ──  A contributor-authored update feed shown on their own
  // listing page — separate from the ephemeral 24h Broadcast map bubble.
  // Requires migration 167 (supabase/migrations/167_place_status_open_hours_news_posts.sql).
  const createNewsPost = useCallback((form, done) => {
    const finish = (ok: boolean, row?: any) => { if (done) done(ok, row); };
    if (realUser && listingRole === 'viewer') { toast('You can view this listing, not change it.', 'gold'); finish(false); return; }
    const photos = Array.isArray(form.photos) ? form.photos : [];
    const firstImage = (photos[0] && photos[0].preview) || form.image || '';
    if (!realUser || !window.CC_SUPABASE) {
      setNewsPosts((prev) => [{
        id: uid('n'), contributorId: activeContributorId, title: form.title, body: form.body,
        image: firstImage, media: photos.map((p) => ({ url: p.preview || '', alt: p.alt || '' })),
        momentLive: !!form.asMoment, date: form.date || today(), createdAt: new Date().toISOString(),
      }, ...prev]);
      toast(form.asMoment ? 'Post published, and a Moment is up for today.' : 'News post published.', 'green');
      finish(true);
      return;
    }
    (async () => {
      let up = '';           // the post, once it is stored: without its photos it is taken out again, so trying again makes no second one
      try {
        const authorId = activeContributorId;
        const row = {
          contributor_id: authorId,
          title: form.title,
          body: form.body,
          image_url: form.image || null,
          post_date: form.date || today(),
        };
        const { data, error } = await window.CC_SUPABASE.from('news_posts').insert(row).select('*').single();
        if (error) throw error;
        up = data.id;
        const media = [];
        for (let i = 0; i < photos.length; i++) {
          const p = photos[i];
          if (!p || !p.file) continue;
          const url = await uploadImage(p.file, { scope: 'profile-post', entityId: data.id });
          const alt = String(p.alt || '').trim().slice(0, 300);
          const { error: mediaErr } = await window.CC_SUPABASE.from('news_post_media').insert({
            post_id: data.id, url, kind: 'image', alt, sort_order: i,
          });
          if (mediaErr) throw mediaErr;
          media.push({ url, alt });
        }
        up = '';
        if (media.length) {
          const { error: imgErr } = await window.CC_SUPABASE.from('news_posts').update({ image_url: media[0].url }).eq('id', data.id);
          if (imgErr) console.warn('[createNewsPost] image_url', imgErr);
          data.image_url = media[0].url;
        }
        let momentLive = false;
        if (form.asMoment && window.CCMoments) {
          const momentBody = (form.title || form.body || '').slice(0, 280);
          const momentImage = (media[0] && media[0].url) || null;
          const aboutPlace = form.aboutPlaceId && typeof form.aboutPlaceId === 'string' ? form.aboutPlaceId : null;
          const aboutEvent = !aboutPlace && form.aboutEventId && typeof form.aboutEventId === 'string' ? form.aboutEventId : null;
          const { data: momentRow, error: momentErr } = await window.CC_SUPABASE.from('moments').insert({
            contributor_id: authorId,
            body: momentBody || 'Update',
            image_url: momentImage,
            news_post_id: data.id,
            about_place_id: aboutPlace,
            about_event_id: aboutEvent,
          }).select('id').single();
          if (momentErr) {
            // Cap or RLS: post still stands; tell the author.
            console.warn('[createNewsPost] moment', momentErr);
            toast('Post published, but the Moment could not be added.', 'gold');
          } else {
            momentLive = !!momentRow;
          }
        }
        const adapted = adaptNewsPost(Object.assign({}, data, { media, moment_live: momentLive }));
        setNewsPosts((prev) => [adapted, ...prev]);
        if (momentLive) toast('Post published, and a Moment is up for today.', 'green');
        else if (!form.asMoment) toast('News post published.', 'green');
        finish(true, data);
      } catch (e) {
        console.warn('[createNewsPost]', e);
        if (up) await window.CC_SUPABASE.from('news_posts').delete().eq('id', up);
        toast('Could not publish that post — please try again.', 'red');
        finish(false);
      }
    })();
  }, [activeContributorId, realUser, listingRole, toast]);

  const updateNewsPost = useCallback((id, form, done) => {
    const finish = (ok: boolean) => { if (done) done(ok); };
    if (realUser && listingRole === 'viewer') { toast('You can view this listing, not change it.', 'gold'); finish(false); return; }
    setNewsPosts((prev) => prev.map((n) => (n.id === id ? { ...n, title: form.title, body: form.body, image: form.image || n.image, date: form.date || n.date } : n)));
    if (!realUser || !window.CC_SUPABASE) { finish(true); return; }
    (async () => {
      try {
        const row: Record<string, unknown> = { title: form.title, body: form.body, post_date: form.date || today() };
        if (form.image !== undefined) row.image_url = form.image || null;      // the form does not hold the picture: an edit of the words keeps it
        const { error } = await window.CC_SUPABASE.from('news_posts').update(row).eq('id', id);
        if (error) throw error;
        toast('News post updated.', 'green');
        finish(true);
      } catch (e) {
        console.warn('[updateNewsPost]', e);
        toast('Could not save changes — please try again.', 'red');
        finish(false);
      }
    })();
  }, [realUser, listingRole, toast]);

  const deleteNewsPost = useCallback((id, done) => {
    const finish = (ok: boolean) => { if (done) done(ok); };
    if (realUser && listingRole === 'viewer') { toast('You can view this listing, not change it.', 'gold'); finish(false); return; }
    const prevPosts = newsPosts;
    setNewsPosts((prev) => prev.filter((n) => n.id !== id));
    if (!realUser || !window.CC_SUPABASE) { finish(true); return; }
    (async () => {
      try {
        const { error } = await window.CC_SUPABASE.from('news_posts').delete().eq('id', id);
        if (error) throw error;
        toast('News post removed.', 'gold');
        finish(true);
      } catch (e) {
        console.warn('[deleteNewsPost]', e);
        setNewsPosts(prevPosts);
        toast('Could not remove that post — please try again.', 'red');
        finish(false);
      }
    })();
  }, [newsPosts, realUser, listingRole, toast]);

  // Send: optimistic append, then write through for real conversations. The
  // temp id is swapped for the DB id on success so realtime dedup works.
  const sendMessage = useCallback((convId, text) => {
    const stamp = new Date().toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' });
    const tempId = uid('m');
    setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, messages: [...c.messages, { id: tempId, from: 'me', text, time: stamp, date: 'Today' }], lastMessage: text, lastTime: 'now', unread: 0 } : c)));
    if (!realUser || !isRealId(convId)) return;
    (async () => {
      try {
        const res = await authedFetch('/api/conversations/' + convId + '/messages', { method: 'POST', body: JSON.stringify({ body: text }) });
        if (!res.ok) throw new Error('send failed');
        const json = await res.json().catch(() => ({}));
        if (json.message && json.message.id) {
          setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, messages: c.messages.map((m) => (m.id === tempId ? { ...m, id: json.message.id } : m)) } : c)));
        }
      } catch (e) {
        setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, messages: c.messages.filter((m) => m.id !== tempId) } : c)));
        toast('Message not sent — please try again.', 'red');
      }
    })();
  }, [realUser, toast]);

  // Open: zero the unread badge, mark read server-side, and (re)load the
  // thread. Mock conversations keep their local messages untouched.
  const openConversation = useCallback((convId) => {
    setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, unread: 0 } : c)));
    if (!realUser || !isRealId(convId)) return;
    authedFetch('/api/conversations/' + convId + '/read', { method: 'PATCH' }).catch(() => {});
    (async () => {
      try {
        const res = await authedFetch('/api/conversations/' + convId + '/messages?limit=100');
        if (!res.ok) return;
        const json = await res.json();
        const msgs = (json.messages || []).map((m) => adaptMessage(m, realUser.id));
        setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, messages: msgs, messagesLoaded: true } : c)));
      } catch (e) { /* keep whatever is shown — thread load is best-effort */ }
    })();
  }, [realUser]);

  const acceptRequest = useCallback((convId) => {
    if (!realUser || !isRealId(convId)) return;
    (async () => {
      try {
        const res = await authedFetch('/api/conversations/' + convId, { method: 'PATCH', body: JSON.stringify({ action: 'accept' }) });
        if (!res.ok) { toast('Could not accept request.', 'red'); return; }
        setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, status: 'active' } : c)));
      } catch (e) { toast('Could not accept request.', 'red'); }
    })();
  }, [realUser, toast]);

  const rejectRequest = useCallback((convId) => {
    if (!realUser || !isRealId(convId)) return;
    (async () => {
      try {
        const res = await authedFetch('/api/conversations/' + convId, { method: 'PATCH', body: JSON.stringify({ action: 'reject' }) });
        if (!res.ok) { toast('Could not decline request.', 'red'); return; }
        setConversations((prev) => prev.filter((c) => c.id !== convId));
        go('messages');
      } catch (e) { toast('Could not decline request.', 'red'); }
    })();
  }, [realUser, toast, go]);

  const muteConversation = useCallback((convId) => {
    if (!realUser || !isRealId(convId)) return;
    setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, muted: true } : c)));
    authedFetch('/api/conversations/' + convId, { method: 'PATCH', body: JSON.stringify({ action: 'mute' }) })
      .catch(() => {
        setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, muted: false } : c)));
        toast('Could not mute conversation.', 'red');
      });
  }, [realUser, toast]);

  const unmuteConversation = useCallback((convId) => {
    if (!realUser || !isRealId(convId)) return;
    setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, muted: false } : c)));
    authedFetch('/api/conversations/' + convId, { method: 'PATCH', body: JSON.stringify({ action: 'unmute' }) })
      .catch(() => {
        setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, muted: true } : c)));
        toast('Could not unmute conversation.', 'red');
      });
  }, [realUser, toast]);

  /** stay: true where the person is not in Messages (the portal), so they are not taken there. */
  const blockUser = useCallback((blockedId, convId, stay?: boolean) => {
    if (!realUser || !isRealId(blockedId)) return;
    (async () => {
      try {
        const res = await authedFetch('/api/blocks', { method: 'POST', body: JSON.stringify({ blocked_id: blockedId }) });
        if (!res.ok) { const j = await res.json().catch(() => ({})); toast(j.error || 'Could not block user.', 'red'); return; }
        if (convId) setConversations((prev) => prev.filter((c) => c.id !== convId));
        if (!stay) go('messages');
        toast('User blocked.', 'green');
      } catch (e) { toast('Could not block user.', 'red'); }
    })();
  }, [realUser, go, toast]);

  const openMessagesPanel = useCallback((convId: string) => {
    setMessagesPanelOpen(true);
    setMessagesPanelConvId(convId || null);
  }, []);
  const closeMessagesPanel = useCallback(() => {
    setMessagesPanelOpen(false);
    setMessagesPanelConvId(null);
  }, []);
  const toggleMessagesPanel = useCallback(() => {
    setMessagesPanelOpen((open) => {
      if (open) { setMessagesPanelConvId(null); return false; }
      return true;
    });
  }, []);

  // Start (or resume) a DM. For a real signed-in user with a real recipient
  // profile UUID this creates/fetches the conversation server-side (block +
  // permission rules enforced by the API); otherwise it stays a local mock.
  // Slice B: open the floating panel (full /messages stays for deep links).
  const startConversationWith = useCallback((name, photo, isOrg, recipientId) => {
    if (realUser && recipientId && isRealId(recipientId)) {
      if (window.DATA.isMine({ realUser }, recipientId)) { toast('That’s your own profile — no need to message yourself.', 'gold'); return; }
      const existing = conversations.find((c) => c.participantId === recipientId);
      if (existing) { openMessagesPanel(existing.id); return; }
      (async () => {
        try {
          const res = await authedFetch('/api/conversations', { method: 'POST', body: JSON.stringify({ recipient_id: recipientId }) });
          const json = await res.json().catch(() => ({}));
          if (!res.ok) { toast(json.error || 'Could not start the conversation.', 'red'); return; }
          const convId = json.conversation_id;
          setConversations((prev) => (prev.some((c) => c.id === convId) ? prev : [{
            id: convId, isOrg: !!isOrg, participantId: recipientId, participantName: name,
            participantPhoto: photo || '', lastMessage: 'Start the conversation…', lastTime: 'now',
            unread: 0, status: 'active', messages: [], messagesLoaded: false,
          }, ...prev]));
          openMessagesPanel(convId);
        } catch (e) { toast('Could not start the conversation.', 'red'); }
      })();
      return;
    }
    const existing = conversations.find((c) => c.participantName === name);
    if (existing) { openMessagesPanel(existing.id); return; }
    const id = uid('conv');
    setConversations((prev) => [{ id, isOrg: !!isOrg, participantName: name, participantPhoto: photo, lastMessage: 'Start the conversation…', lastTime: 'now', unread: 0, messages: [] }, ...prev]);
    openMessagesPanel(id);
  }, [conversations, realUser, openMessagesPanel, toast]);

  // Write to somebody without leaving the screen (Explore's message sheet): the conversation is started or found, the words are
  // sent, and both are in Messages. `as`: an organisation of theirs, or '' for the person. Answers whether it was really sent.
  const writeMessage = useCallback(async (to: { id: string; name: string; photo: string; isOrg: boolean }, text: string, as: string): Promise<boolean> => {
    if (!realUser || !isRealId(to.id)) return false;
    const headers = { 'x-contributor-id': as || 'person' };   // anything that is not an organisation of theirs means themself (lib/contributors/own.ts)
    try {
      const res = await authedFetch('/api/conversations', { method: 'POST', headers, body: JSON.stringify({ recipient_id: to.id }) });
      const started = await res.json().catch(() => ({}));
      if (!res.ok || !started.conversation_id) return false;
      const id: string = started.conversation_id;
      const sent = await authedFetch('/api/conversations/' + id + '/messages', { method: 'POST', headers, body: JSON.stringify({ body: text }) });
      if (!sent.ok) return false;
      setConversations((prev) => [{
        id, isOrg: to.isOrg, participantId: to.id, participantName: to.name, participantPhoto: to.photo, unread: 0, status: 'active', messages: [], messagesLoaded: false,
        ...(prev.find((c) => c.id === id) || {}), lastMessage: text, lastTime: 'now',
      }, ...prev.filter((c) => c.id !== id)]);
      return true;
    } catch { return false; }
  }, [realUser]);

  // A genuine guest (Supabase is configured, nobody is signed in) has nowhere to keep a follow, a save, a consider or a
  // connect: say so, with a "Sign in" button on the toast, BEFORE any optimistic flip (issue #201), instead of flipping a
  // heart that is gone on the next refresh. Demo mode (no CC_AUTH at all) keeps its local-only toggle.
  const guestCannot = useCallback((message: string) => {
    if (realUser || !window.CC_AUTH) return false;
    toast(message, 'gold', { label: 'Sign in', onClick: showSignIn });
    return true;
  }, [realUser, toast, showSignIn]);

  // Connect (attending) and Consider (considering) are two states of ONE rsvps
  // row, so they're mutually exclusive. Each toggle updates the UI optimistically,
  // then (for a real signed-in user on a real event) writes through to the API
  // and rolls back on failure. The backend RPCs only add/remove their own state
  // (safe_rsvp 409s if any row exists; toggle_consider noops on an attending row),
  // so a state transition clears the other side first — clearing 'considering' via
  // the consider endpoint (not rsvp DELETE) so we don't log a false cancellation.
  const toggleConnect = useCallback((eventId) => {
    if (guestCannot('Sign in to connect.')) return;
    const wasConnected = connected.has(eventId);
    const wasConsidering = considering.has(eventId);
    setConnected((prev) => { const n = new Set(prev); wasConnected ? n.delete(eventId) : n.add(eventId); return n; });
    if (!wasConnected && wasConsidering) setConsidering((prev) => { const n = new Set(prev); n.delete(eventId); return n; });

    if (!realUser || !isRealId(eventId)) return; // demo / mock event → local only

    (async () => {
      try {
        if (wasConnected) {
          const res = await authedFetch('/api/rsvp', { method: 'DELETE', body: JSON.stringify({ event_id: eventId }) });
          if (!res.ok) throw new Error('rsvp delete');
        } else {
          if (wasConsidering) {
            const c = await authedFetch('/api/consider', { method: 'POST', body: JSON.stringify({ event_id: eventId }) });
            if (!c.ok) throw new Error('clear considering');
          }
          const res = await authedFetch('/api/rsvp', { method: 'POST', body: JSON.stringify({ event_id: eventId }) });
          if (res.status === 409 && (await res.json().catch(() => ({}))).remaining === 0) {
            // no room left: whoever was considering it still is
            setConnected((prev) => { const n = new Set(prev); n.delete(eventId); return n; });
            if (wasConsidering) {
              const back = await authedFetch('/api/consider', { method: 'POST', body: JSON.stringify({ event_id: eventId }) });
              if (back.ok) setConsidering((prev) => new Set(prev).add(eventId));
            }
            toast('This event is full.', 'gold');
            return;
          }
          if (!res.ok) throw new Error('rsvp post');
        }
      } catch (e) {
        setConnected((prev) => { const n = new Set(prev); wasConnected ? n.add(eventId) : n.delete(eventId); return n; });
        if (!wasConnected && wasConsidering) setConsidering((prev) => { const n = new Set(prev); n.add(eventId); return n; });
        toast('Could not save — please try again.', 'red');
      }
    })();
  }, [connected, considering, realUser, toast, guestCannot]);

  const toggleConsider = useCallback((eventId) => {
    if (guestCannot("Sign in to show you're considering it.")) return;
    const wasConnected = connected.has(eventId);
    const wasConsidering = considering.has(eventId);
    setConsidering((prev) => { const n = new Set(prev); wasConsidering ? n.delete(eventId) : n.add(eventId); return n; });
    if (!wasConsidering && wasConnected) setConnected((prev) => { const n = new Set(prev); n.delete(eventId); return n; });

    if (!realUser || !isRealId(eventId)) return;

    (async () => {
      try {
        if (wasConsidering) {
          const res = await authedFetch('/api/consider', { method: 'POST', body: JSON.stringify({ event_id: eventId }) });
          if (!res.ok) throw new Error('consider remove');
        } else {
          if (wasConnected) {
            const d = await authedFetch('/api/rsvp', { method: 'DELETE', body: JSON.stringify({ event_id: eventId }) });
            if (!d.ok) throw new Error('clear attending');
          }
          const res = await authedFetch('/api/consider', { method: 'POST', body: JSON.stringify({ event_id: eventId }) });
          if (!res.ok) throw new Error('consider add');
        }
      } catch (e) {
        setConsidering((prev) => { const n = new Set(prev); wasConsidering ? n.add(eventId) : n.delete(eventId); return n; });
        if (!wasConsidering && wasConnected) setConnected((prev) => { const n = new Set(prev); n.add(eventId); return n; });
        toast('Could not save — please try again.', 'red');
      }
    })();
  }, [connected, considering, realUser, toast, guestCannot]);

  const toggleFollow = useCallback((orgId, name) => {
    if (guestCannot('Sign in to follow.')) return;
    const was = followedOrgs.has(orgId);
    setFollowedOrgs((prev) => { const n = new Set(prev); was ? n.delete(orgId) : n.add(orgId); return n; });
    toast(was ? ('Unfollowed' + (name ? ' ' + name : '')) : ('Now following' + (name ? ' ' + name : '')), 'gold');
    // a person: following back makes a friend, unfollowing one leaves a follower
    const person = (was ? citizenFriends : newFollowers).find((p) => p.id === orgId);
    const move = (back: boolean) => {
      if (!person) return;
      const gone = (l) => l.filter((p) => p.id !== orgId);
      const [take, give] = was === back ? [setNewFollowers, setCitizenFriends] : [setCitizenFriends, setNewFollowers];
      take(gone);
      give((l) => gone(l).concat(person));
    };
    move(false);
    if (!realUser || !isRealId(orgId)) return;
    (async () => {
      try {
        const res = await authedFetch('/api/follow', { method: was ? 'DELETE' : 'POST', body: JSON.stringify({ followee_id: orgId }) });
        if (!res.ok && res.status !== 409) throw new Error('follow'); // 409 = already following ≈ success
      } catch (e) {
        setFollowedOrgs((prev) => { const n = new Set(prev); was ? n.add(orgId) : n.delete(orgId); return n; });
        move(true);
        toast('Could not save — please try again.', 'red');
      }
    })();
  }, [followedOrgs, citizenFriends, newFollowers, realUser, toast, guestCannot]);

  const togglePlaceFollow = useCallback((placeId, name) => {
    if (guestCannot('Sign in to follow.')) return;
    const was = followedPlaces.has(placeId);
    setFollowedPlaces((prev) => { const n = new Set(prev); was ? n.delete(placeId) : n.add(placeId); return n; });
    toast(was ? ('Unfollowed' + (name ? ' ' + name : '')) : ('Now following' + (name ? ' ' + name : '')), 'gold');
    if (!realUser || !isRealId(placeId)) return; // mock places stay local until real places land
    (async () => {
      try {
        const res = await authedFetch('/api/place-follow', { method: was ? 'DELETE' : 'POST', body: JSON.stringify({ place_id: placeId }) });
        if (!res.ok && res.status !== 409) throw new Error('place follow');
      } catch (e) {
        setFollowedPlaces((prev) => { const n = new Set(prev); was ? n.add(placeId) : n.delete(placeId); return n; });
        toast('Could not save — please try again.', 'red');
      }
    })();
  }, [followedPlaces, realUser, toast, guestCannot]);

  // P2-04 Save. kind: 'contributor' | 'place' (an Event keeps its Consider bookmark). Optimistic, then written with the
  // signed-in client under RLS (saved-lib.tsx); a failure rolls the heart back and says why. Demo mode stays local.
  const toggleSave = useCallback((kind, id, name) => {
    if (guestCannot('Sign in to save.')) return;
    const isPlace = kind === 'place';
    const set = isPlace ? savedPlaces : savedContributors;
    const setSet = isPlace ? setSavedPlaces : setSavedContributors;
    const was = set.has(id);
    const flip = (on: boolean) => setSet((prev) => { const n = new Set(prev); on ? n.add(id) : n.delete(id); return n; });
    flip(!was);
    toast(was ? ('Removed' + (name ? ' ' + name : '') + ' from your saved list') : ('Saved' + (name ? ' ' + name : '') + '. Only you can see this.'), 'gold');
    const sb = window.CC_SUPABASE;
    if (!realUser || !isRealId(id) || !sb || !window.CCSaved) return;
    (async () => {
      try {
        if (was) await window.CCSaved.remove(sb, realUser.id, kind, id);
        else if ((await window.CCSaved.add(sb, realUser.id, kind, id)) === 'limit') {
          flip(false);
          toast('You can save up to ' + window.CCSaved.MAX + ' listings. Remove one to save another.', 'red');
        }
      } catch {
        flip(was);
        toast('Could not save — please try again.', 'red');
      }
    })();
  }, [savedContributors, savedPlaces, realUser, toast, guestCannot]);

  // Dismiss a map broadcast bubble for this user only (per-user, ~24h).
  const dismissBubble = useCallback((bubbleId, eventId) => {
    const target = events.find((e) => e.id === eventId);
    const prevBroadcast = target ? target.broadcast : null;
    setEvents((prev) => prev.map((e) => (e.id === eventId ? { ...e, broadcast: null } : e)));
    if (!realUser || !isRealId(bubbleId)) return;
    (async () => {
      try {
        const res = await authedFetch('/api/map/bubbles/' + bubbleId + '/dismiss', { method: 'POST' });
        if (!res.ok) throw new Error('dismiss');
      } catch (e) {
        setEvents((prev) => prev.map((e) => (e.id === eventId ? { ...e, broadcast: prevBroadcast } : e)));
        toast('Could not dismiss — please try again.', 'red');
      }
    })();
  }, [events, realUser, toast]);

  // ── Vision: deduplicated event impression tracking ────────────────
  //  Calls record_event_impression() RPC (SECURITY DEFINER) which inserts
  //  into event_impressions (deduped by PK) and increments impression_count
  //  only on the first view. Fire-and-forget — no UI effect.
  const trackImpression = useCallback((eventId) => {
    const sb = window.CC_SUPABASE;
    if (!sb || !realUser || !isRealId(eventId)) return;
    sb.rpc('record_event_impression', { p_user_id: realUser.id, p_event_id: eventId })
      .then(({ error }) => { if (error) console.warn('[trackImpression]', error.message); });
  }, [realUser]);

  // ── Kingdom Projects / Impact Ideas ───────────────────────────────
  //  Read path: anon-callable get_community_ideas RPC (controlled fields).
  //  Replace the demo seeds whenever the RPC answers (even with []) so a
  //  reachable backend always shows the REAL board, never mock ideas.
  const fetchIdeas = useCallback(async () => {
    const sb = window.CC_SUPABASE;
    if (!sb) return;
    try {
      const { data, error } = await sb.rpc('get_community_ideas');
      if (!error && Array.isArray(data)) setIdeas(data.map(adaptIdea));
    } catch (e) { /* fail open — keep current list */ }
  }, []);

  // Toggle a vote ("Collaborate") on an idea. Real ideas require a real
  // signed-in session (the RPC is authenticated-only); demo/mock ideas
  // toggle locally so the prototype experience still works offline.
  const toggleIdeaVote = useCallback((ideaId) => {
    const idea = ideas.find((i) => i.id === ideaId);
    if (!idea) return;
    if (!isRealId(ideaId)) {
      setIdeas((prev) => prev.map((i) => (i.id === ideaId ? { ...i, votedByMe: !i.votedByMe, votes: i.votes + (i.votedByMe ? -1 : 1) } : i)));
      return;
    }
    if (!realUser) { toast('Sign in to vote on ideas.', 'gold'); return; }
    const was = idea.votedByMe;
    setIdeas((prev) => prev.map((i) => (i.id === ideaId ? { ...i, votedByMe: !was, votes: i.votes + (was ? -1 : 1) } : i)));
    (async () => {
      try {
        const { data, error } = await window.CC_SUPABASE.rpc('vote_on_idea', { p_idea_id: ideaId });
        if (error) throw error;
        // Reconcile with the authoritative count from the RPC.
        setIdeas((prev) => prev.map((i) => (i.id === ideaId ? { ...i, votedByMe: !!data.voted, votes: data.vote_count } : i)));
        if (data.action === 'added' && data.threshold_reached) {
          toast('This idea has reached its vote goal! 🎉', 'green');
        }
      } catch (e) {
        setIdeas((prev) => prev.map((i) => (i.id === ideaId ? { ...i, votedByMe: was, votes: i.votes + (was ? 1 : -1) } : i)));
        toast('Could not save your vote — please try again.', 'red');
      }
    })();
  }, [ideas, realUser, toast]);

  // Submit a new Impact Idea. Real users write through (then re-sync the
  // board); demo users get a local-only idea so the flow stays explorable.
  const submitIdea = useCallback((form, done) => {
    if (!realUser) {
      const local = {
        id: uid('idea'), title: form.title, description: form.description, category: form.category || '',
        votes: 0, threshold: form.voteThreshold || 50, status: 'voting', tier: form.tier || 'community',
        tierLabel: form.tierLabel || '', votedByMe: false, authorName: user.name, authorPhoto: user.profilePhoto,
        collaborators: null, createdAt: today(), lat: null, lng: null,
      };
      setIdeas((prev) => [local, ...prev]);
      toast('Need added to the board (demo) — sign in to make it real.', 'gold');
      if (done) done(true);
      return;
    }
    (async () => {
      try {
        const res = await authedFetch('/api/suggestions', {
          method: 'POST',
          body: JSON.stringify({
            title: form.title,
            body: form.description,
            page_url: window.location.origin + appUrl('/community'),
            tier: form.tier,
            vote_threshold: form.voteThreshold,
            category: form.category || undefined,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) { toast(json.error || 'Could not post your idea.', 'red'); if (done) done(false); return; }
        toast('Need suggested! 💡', 'green');
        fetchIdeas();
        if (done) done(true);
      } catch (e) {
        toast('Could not post your idea — please try again.', 'red');
        if (done) done(false);
      }
    })();
  }, [realUser, user, toast, fetchIdeas]);

  // Lead schedules the kickoff (founder decision: NO placeholder dates —
  // the event is born only when the lead picks a real date). The RPC creates
  // the event at the idea's location, auto-RSVPs every voter and notifies them.
  const scheduleKingdomProject = useCallback((ideaId, dateIso, endIso, location, done) => {
    const finish = (ok: boolean) => { if (done) done(ok); };
    if (!realUser || !isRealId(ideaId) || !window.CC_SUPABASE) {
      toast('Sign in to schedule this project.', 'gold');
      finish(false);
      return;
    }
    (async () => {
      try {
        const { error } = await window.CC_SUPABASE.rpc('schedule_kingdom_project', {
          p_idea_id: ideaId, p_date: dateIso, p_end: endIso || null, p_location: location || null,
        });
        if (error) throw error;
        toast('Kickoff scheduled — all voters are connected automatically! 🗓', 'green');
        fetchIdeas();
        finish(true);
      } catch (e) {
        toast((e && e.message) || 'Could not schedule — please try again.', 'red');
        finish(false);
      }
    })();
  }, [realUser, toast, fetchIdeas]);

  // Admin confirms an In Process project (suggestions_update_admin RLS).
  const confirmIdea = useCallback((ideaId) => {
    if (!realUser || !isRealId(ideaId) || !window.CC_SUPABASE) {
      setIdeas((prev) => prev.map((i) => (i.id === ideaId ? { ...i, status: 'confirmed' } : i)));
      toast('Project confirmed. 🎉', 'green');
      return;
    }
    (async () => {
      try {
        const { error } = await window.CC_SUPABASE.from('suggestions').update({ idea_status: 'confirmed' }).eq('id', ideaId);
        if (error) throw error;
        toast('Project confirmed. 🎉', 'green');
        fetchIdeas();
      } catch (e) { toast('Could not confirm — please try again.', 'red'); }
    })();
  }, [realUser, toast, fetchIdeas]);

  const markNotifsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    if (!realUser) return;
    authedFetch('/api/notifications', { method: 'PATCH', body: JSON.stringify({ all: true }) }).catch(() => {});
  }, [realUser]);

  // Mark ONE notification read (row tap), then deep-link via the caller.
  const readNotification = useCallback((id) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    if (!realUser || !isRealId(id)) return;
    authedFetch('/api/notifications', { method: 'PATCH', body: JSON.stringify({ id }) }).catch(() => {});
  }, [realUser]);

  const assistLoginAs = useCallback((cid) => {
    const c = contributors.find((x) => x.id === cid);
    if (!c) return;
    setMyContributor(c);
    setAssistMode(true);
    setRole('contributor');
    go('dashboard');
    toast('Assist mode — you are now viewing as ' + c.name, 'gold');
  }, [contributors, go, toast]);

  const exitAssist = useCallback(() => {
    setAssistMode(false);
    setMyContributor(ownListings[0] || null);
    setRole('admin');
    go('admin');
    toast('Returned to your admin account.', 'gold');
  }, [go, toast, ownListings]);

  // ── auth actions ────────────────────────────────────────────────
  //  In production these are backed by Supabase Google OAuth (see
  //  supabase-auth.js). Here they set local session state.
  const signIn = useCallback((intent) => {
    // intent: 'citizen' (default) | 'contributor'
    // Real path: Google OAuth via Supabase. This navigates away to Google
    // and returns to the app; the bootstrap effect below resolves the
    // session + role on return. Contributor access is
    // still only granted after apply -> admin-approval -> onboarding.
    if (window.CC_AUTH) {
      // Returned so callers (e.g. the landing screen's button) can reset
      // their own loading state in a .finally() \u2014 this never rejects, it
      // always resolves once the redirect attempt is settled either way.
      stashReturnPath(); // Google returns to the site root; remember the screen
      return window.CC_AUTH.signInWithGoogle(intent).catch((e) => {
        console.error('[signIn]', e);
        toast('Sign-in failed \u2014 please try again.', 'red');
      });
    }
    // No Supabase configured \u2192 we CANNOT authenticate a real person. Never
    // fake a session (that previously dropped users into a fictitious persona).
    // Fail honestly so a misconfigured deploy is obvious and fixable.
    console.error('[signIn] CC_AUTH unavailable \u2014 Supabase env not configured (config.js).');
    toast('Sign-in is temporarily unavailable. Please try again shortly.', 'red');
    return Promise.resolve();
  }, [toast]);

  // Email-code sign-in. The landing screen maps a rejection to a plain-language
  // message, so these just hand the promise through. Success needs no follow-up
  // here: supabase-js fires SIGNED_IN and the bootstrap effect below resolves
  // the profile + role (and an owner's listing landing), exactly as for Google.
  const sendEmailCode = useCallback((email) => {
    if (!window.CC_AUTH) return Promise.reject(new Error('Sign-in is not configured.'));
    stashReturnPath(); // the emailed link (a fallback to the code) returns to the site root
    return window.CC_AUTH.sendEmailCode(email);
  }, []);
  const verifyEmailCode = useCallback((email, token) => (
    window.CC_AUTH ? window.CC_AUTH.verifyEmailCode(email, token) : Promise.reject(new Error('Sign-in is not configured.'))
  ), []);

  const signOut = useCallback(() => {
    window.useKept.clear();      // what one person was writing is not for the next one on this phone
    if (window.CC_AUTH) { window.CC_AUTH.signOut().catch(() => {}); }
    setRealUser(null);
    setAuthed(false);
    setGuestMode(false);
    setRole('citizen');
    setMyContributor(null);
    setMyApplication(null);
    setContributorStatus('not_applied');
    setAssistMode(false);
    setTeamListings([]);
    setOwnListings([]);
    setPickedTeamId(null);
    setTeamPortalKnown(false);
    resetNav('home');
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
    try { sessionStorage.removeItem(GUEST_KEY); } catch (e) {}
    try { sessionStorage.removeItem(RETURN_KEY); } catch (e) {}
  }, [resetNav]);

  // ── real Supabase session bootstrap (no-op in demo mode) ──
  //  Source of truth when CC_AUTH is present: resolves the session + role on
  //  load and on every auth change (incl. the OAuth redirect return).
  useEffect(() => {
    if (!window.CC_AUTH) return;
    let active = true;
    // Every screen has a real URL, so a deep link (/dashboard/events, /admin, ...)
    // has already opened its screen (the nav state starts from the address bar).
    // Once the session and role resolve, settleRoute() checks that the person may
    // be there: a Contributor stays on their Dashboard, anyone else is nudged to
    // apply. It runs once per URL-originated screen (gatePending), so a later auth
    // event (a token refresh) never yanks the person back.
    // A listing made FOR the person (Google Form intake, or admin Create) is never attached
    // by signing in (C10). Once the session resolves we only ASK whether one is waiting
    // (GET /api/contributor/claim, read-only); the confirm screen (listing-claim.tsx) is the
    // only thing that runs the claim. Best-effort, once per page load; "Decide later" is
    // remembered for the browser session.
    let askedAboutListing = false;
    const askOnce = (s) => {
      if (askedAboutListing) return;
      askedAboutListing = true;
      askAboutListing(s.user.id, false, () => active);
    };
    const apply = async () => {
      try {
        const s = await window.CC_AUTH.loadSession();
        if (!active) return;
        if (s) {
          setRealUser({ id: s.user.id, name: s.name, avatarUrl: s.avatarUrl, coverUrl: s.coverUrl || '', email: s.user.email, nameIsFallback: !!s.nameIsFallback, ownListingIds: s.ownListingIds || [] });
          setAuthed(true);
          setRole(s.role || 'citizen');
          setContributorStatus(s.contributorStatus || 'not_applied');
          if (s.routeToApply) { window.CC_AUTH.clearPendingIntent(); resetNav('apply'); }
          else {
            restoreReturnPath();
            settleRoute({ authed: true, role: s.role || 'citizen', contributorStatus: s.contributorStatus || 'not_applied' });
          }
          askOnce(s);
        } else {
          setRealUser(null);
          setAuthed(false);
        }
      } finally {
        // Resolved either way (signed in, signed out, or loadSession threw), so
        // the loading splash never outlives the first attempt.
        setAuthResolved(true);
      }
    };
    apply();
    // Safety net: if the session lookup hangs (offline, slow network), drop the
    // splash after 8 s and show the landing rather than spinning forever.
    const splashTimer = setTimeout(() => setAuthResolved(true), 8000);
    const sub = window.CC_AUTH.onAuthChange((event) => {
      if (event === 'SIGNED_OUT') { setRealUser(null); setAuthed(false); setRole('citizen'); setContributorStatus('not_applied'); }
      else { apply(); }
    });
    return () => {
      active = false;
      clearTimeout(splashTimer);
      if (sub && sub.data && sub.data.subscription) sub.data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    try {
      if (authed) localStorage.setItem(SESSION_KEY, JSON.stringify({ authed: true, role }));
      else localStorage.removeItem(SESSION_KEY);
    } catch (e) {}
  }, [authed, role]);

  // ── Seed real interaction state for a signed-in user ─────────────
  //  Replace the mock connected/considering/followed seeds with the user's
  //  ACTUAL rows so the buttons reflect reality (filled hearts for what they've
  //  already done). Read directly through the authed client (RLS-scoped to the
  //  caller); no dedicated endpoint needed. Best-effort: on error we keep
  //  whatever state we have rather than blanking the UI.
  useEffect(() => {
    const sb = window.CC_SUPABASE;
    if (!sb || !realUser) {
      setCitizenFriends([]);
      setNewFollowers([]);
      return undefined;
    }
    let active = true;
    (async () => {
      try {
        const uidv = realUser.id;
        const [rsvpRes, followRes, placeRes] = await Promise.all([
          sb.from('rsvps').select('event_id,status').eq('user_id', uidv),
          sb.from('follows').select('followee_id').eq('follower_id', uidv),
          sb.from('place_follows').select('place_id').eq('user_id', uidv),
        ]);
        if (!active) return;
        if (rsvpRes.data) {
          setConnected(new Set(rsvpRes.data.filter((r) => r.status === 'attending').map((r) => r.event_id)));
          setConsidering(new Set(rsvpRes.data.filter((r) => r.status === 'considering').map((r) => r.event_id)));
        }
        if (followRes.data) setFollowedOrgs(new Set(followRes.data.map((f) => f.followee_id)));
        if (placeRes.data) setFollowedPlaces(new Set(placeRes.data.map((p) => p.place_id)));
        // Mutual citizen friends (mig 206). Empty until the RPC exists / signs in.
        const people = async (fn: string) => {
          try {
            const r = await sb.rpc(fn, { p_limit: 100 });
            if (r.error || !Array.isArray(r.data)) return [];
            const fallbackName = (W && W.term) ? W.term('user', 'One') : 'Someone';
            return r.data.map((p) => ({
              id: p.id,
              name: (typeof p.display_name === 'string' && p.display_name.trim()) ? p.display_name.trim() : fallbackName,
              profilePhoto: typeof p.avatar_url === 'string' ? p.avatar_url : '',
              handle: typeof p.handle === 'string' ? p.handle : '',
            })).filter((p) => p.id);
          } catch (e) { return []; }
        };
        const [friends, fresh] = await Promise.all([people('list_my_friends'), people('list_my_new_followers')]);
        if (!active) return;
        setCitizenFriends(friends);
        setNewFollowers(fresh);
      } catch (e) { /* seeding is best-effort */ }
    })();
    return () => { active = false; };
  }, [realUser]);

  // Native push token → /api/push-token (DM + other FCM delivery). No-op on web.
  useEffect(() => {
    const Cap = window.CapCore;
    const Push = window.CapPush;
    if (!realUser || !Cap || !Push || !Cap.isNativePlatform || !Cap.isNativePlatform()) return undefined;
    let gone = false;
    let regHandle = null;
    (async () => {
      try {
        const perm = await Push.requestPermissions();
        if (gone || !perm || perm.receive !== 'granted') return;
        regHandle = await Push.addListener('registration', async (token) => {
          if (gone || !token || !token.value) return;
          const platform = Cap.getPlatform && Cap.getPlatform() === 'ios' ? 'ios' : 'android';
          try {
            await authedFetch('/api/push-token', {
              method: 'POST',
              body: JSON.stringify({ token: token.value, platform }),
            });
          } catch (e) { /* best-effort */ }
        });
        await Push.register();
      } catch (e) { /* push optional */ }
    })();
    return () => {
      gone = true;
      try { if (regHandle && regHandle.remove) regHandle.remove(); } catch (e) { /* */ }
    };
  }, [realUser]);

  // ── Seed the person's private saves (P2-04) ───────────────────────
  //  Their own rows only (RLS). Signing out EMPTIES the lists, so the next person on a shared phone never sees them.
  useEffect(() => {
    const sb = window.CC_SUPABASE;
    if (!realUser) {
      if (window.CC_AUTH) { setSavedContributors(new Set()); setSavedPlaces(new Set()); }
      return undefined;
    }
    if (!sb || !window.CCSaved) return undefined;
    let active = true;
    window.CCSaved.load(sb, realUser.id)
      .then((s) => { if (active) { setSavedContributors(s.contributors); setSavedPlaces(s.places); } })
      .catch(() => { /* seeding is best-effort */ });
    return () => { active = false; };
  }, [realUser]);

  // ── Own profile meta (bio / discoverable / notification prefs) ────
  //  Kept OUTSIDE realUser so updating it never re-triggers the
  //  realUser-keyed fetch effects.
  useEffect(() => {
    const sb = window.CC_SUPABASE;
    if (!sb || !realUser) { setMyProfileMeta(null); return; }
    let active = true;
    (async () => {
      try {
        // notification_prefs is a private column (migs 176/177): it comes
        // from the caller-row RPC; bio/discoverable/handle are public.
        const [pub, priv] = await Promise.all([
          sb.from('profiles').select('bio, discoverable, handle, profile_video_url').eq('id', realUser.id).maybeSingle(),
          sb.rpc('get_my_profile_private').select('notification_prefs').maybeSingle(),
        ]);
        const data = pub.data;
        // discoverable DEFAULT false in DB — never treat null/undefined as public.
        if (active && data) setMyProfileMeta({
          bio: data.bio || '',
          discoverable: !!data.discoverable,
          handle: data.handle || '',
          profileVideoUrl: data.profile_video_url || '',
          notificationPrefs: (priv.data && priv.data.notification_prefs) || {},
        });
      } catch (e) { /* meta is best-effort */ }
    })();
    return () => { active = false; };
  }, [realUser]);

  // ── What the person says about themself (person_details, migration 230) ──
  //  Their own row only. `ready` is false until the table can be read, and nothing that needs it is offered (me-person.tsx).
  //  Without a database (the demo) it is kept for the visit.
  useEffect(() => {
    const sb = window.CC_SUPABASE;
    if (!sb) { setMyDetails((prev) => ({ ...prev, ready: true })); return undefined; }
    setMyDetails(NO_DETAILS);
    if (!realUser) return undefined;
    let active = true;
    (async () => {
      try {
        const { data, error } = await sb.from('person_details').select('home_area, website_url, instagram_handle, whatsapp_number, message_from, looking_for').eq('profile_id', realUser.id).maybeSingle();
        if (!active || error) return;
        const d: Partial<Record<'home_area' | 'website_url' | 'instagram_handle' | 'whatsapp_number', string>> & { message_from?: PersonDetails['messageFrom']; looking_for?: string[] } = data || {};
        setMyDetails({
          ready: true, homeArea: d.home_area || '', website: d.website_url || '', instagram: d.instagram_handle || '', whatsapp: d.whatsapp_number || '',
          messageFrom: d.message_from || 'everyone', lookingFor: Array.isArray(d.looking_for) ? d.looking_for : [],
        });
      } catch (e) { /* not offered this time */ }
    })();
    return () => { active = false; };
  }, [realUser && realUser.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  /** Keeps some of it. True when it is saved; what was there comes back when it is not. */
  const saveMyDetails = useCallback(async (patch: Partial<PersonDetails>): Promise<boolean> => {
    const before = myDetails;
    setMyDetails((prev) => ({ ...prev, ...patch }));
    const sb = window.CC_SUPABASE;
    if (!sb) return true;
    const row: Record<string, string | string[] | null> = { profile_id: realUser ? realUser.id : '', updated_at: new Date().toISOString() };
    const has = (key: keyof PersonDetails) => Object.prototype.hasOwnProperty.call(patch, key);
    if (has('homeArea')) row.home_area = patch.homeArea || null;
    if (has('website')) row.website_url = patch.website || null;
    if (has('instagram')) row.instagram_handle = patch.instagram || null;
    if (has('whatsapp')) row.whatsapp_number = patch.whatsapp || null;
    if (has('messageFrom')) row.message_from = patch.messageFrom || 'everyone';
    if (has('lookingFor')) row.looking_for = patch.lookingFor || [];
    try {
      const { error } = await sb.from('person_details').upsert(row, { onConflict: 'profile_id' });
      if (error) throw error;
      return true;
    } catch (e) {
      setMyDetails(before);
      return false;
    }
  }, [realUser, myDetails]);

  /** An editor or a viewer takes themself off a team (leave_team, migration 230). True when they are off it. */
  const leaveTeam = useCallback(async (contributorId: string): Promise<boolean> => {
    const sb = window.CC_SUPABASE;
    if (!sb) return false;
    try {
      const { data, error } = await sb.rpc('leave_team', { p_contributor_id: contributorId });
      if (error || data !== true) return false;
    } catch (e) { return false; }
    setPickedTeamId((prev) => (prev === contributorId ? null : prev));
    setTeamListings((prev) => prev.filter((t) => t.id !== contributorId));
    return true;
  }, []);

  // ── Real admin data (Phase 3): applications, reports, platform stats ──
  useEffect(() => {
    if (!realUser || role !== 'admin') { setAdminStats(null); return; }
    let active = true;
    (async () => {
      try {
        const res = await authedFetch('/api/admin/contributor-applications');
        if (!res.ok) return;
        const json = await res.json();
        if (active && Array.isArray(json.data)) setApplications(json.data);
      } catch (e) { /* fail open — demo list stays */ }
    })();
    (async () => {
      try {
        const res = await authedFetch('/api/admin/reports');
        if (!res.ok) return;
        const json = await res.json();
        if (active && Array.isArray(json.reports)) setReports(json.reports.map(adaptReport));
      } catch (e) { /* fail open */ }
    })();
    (async () => {
      try {
        const res = await authedFetch('/api/admin/users?page=1');
        if (!res.ok) return;
        const json = await res.json();
        if (active && json.meta) setAdminStats({ totalUsers: json.meta.total || 0 });
      } catch (e) { /* overview falls back to demo counts */ }
    })();
    return () => { active = false; };
  }, [realUser, role]);

  // ── The listings this person looks after ─────────────────────────
  //  Owner, editor or viewer is a seat on an organisation (team_memberships, migrations 193 and 229), and a person can hold several.
  //  The ones they own become the choice in the portal, with the last one they used on this phone first; the ones they only help
  //  with stay in teamListings. Assist mode is left untouched.
  useEffect(() => {
    const sb = window.CC_SUPABASE;
    if (!sb || !realUser) {
      setTeamListings([]);
      setOwnListings([]);
      setTeamPortalKnown(true);
      return undefined;
    }
    let active = true;
    setTeamPortalKnown(false);
    (async () => {
      try {
        const { data: rows, error } = await sb
          .from('team_memberships')
          .select('contributor_id, role')
          .eq('member_id', realUser.id)
          .eq('status', 'active')
          .in('role', ['owner', 'editor', 'viewer']);
        if (!active) return;
        if (error) throw error;
        const ids = [...new Set((rows || []).map((r) => r.contributor_id).filter(Boolean))];
        if (!ids.length) { setTeamListings([]); setOwnListings([]); return; }
        const { data: orgs, error: orgError } = await readOrganisations((columns) => sb
          .from('contributors')
          .select<string, any>(columns + ', contributor_status, contributor_hidden, deleted_at')
          .in('id', ids));
        if (!active) return;
        if (orgError) throw orgError;
        const byId = new Map((orgs || []).map((p) => [p.id, p]));
        const seats = (rows || []).map((r) => {
          const p = byId.get(r.contributor_id);
          if (!p || p.contributor_status !== 'approved' || p.deleted_at) return null;
          if (r.role !== 'owner' && p.contributor_hidden === true) return null;
          return { id: p.id, role: r.role, contributor: adaptContributor(p) };
        }).filter(Boolean);
        setTeamListings(seats.filter((t) => t.role !== 'owner'));
        const own = seats.filter((t) => t.role === 'owner').map((t) => ({ ...t.contributor, isMine: true }));
        setOwnListings(own);
        if (!own.length) return;
        let last = null;
        try { last = localStorage.getItem(ACTING_KEY); } catch (e) { /* the first one */ }
        setMyContributor((prev) => {
          const same = prev && own.find((o) => o.id === prev.id);
          return same ? { ...prev, ...same } : own.find((o) => o.id === last) || own[0];
        });
        setContributors((prev) => {
          const map = new Map(prev.map((c) => [c.id, c]));
          own.forEach((o) => map.set(o.id, { ...(map.get(o.id) || {}), ...o }));
          return [...map.values()];
        });
      } catch (e) {
        if (active) { setTeamListings([]); setOwnListings([]); }
      } finally {
        if (active) setTeamPortalKnown(true);
      }
    })();
    return () => { active = false; };
  }, [realUser]);

  // Which listing the portal shows. One they own is remembered on this phone; one they help with is for now.
  const pickTeamListing = useCallback((id) => {
    const own = ownListings.find((o) => o.id === id);
    if (own) {
      setMyContributor((prev) => (prev && prev.id === own.id ? prev : own));
      try { localStorage.setItem(ACTING_KEY, own.id); } catch (e) { /* asked again next time */ }
    }
    setPickedTeamId(own ? null : id || null);
  }, [ownListings]);

  // ── Real contributor dashboard data (Phase 3) ─────────────────────
  //  1. /api/manage/events → real per-event connect/consider/view counts.
  //  2. /api/contributor/<slug>/dashboard + analytics → stats, activity, week.
  useEffect(() => {
    const teamPortal = listingRole === 'editor' || listingRole === 'viewer';
    if (!realUser || (!teamPortal && listingRole !== 'owner')) { setContributorDash(null); return; }
    let active = true;
    (async () => {
      try {
        const res = await authedFetch('/api/manage/events');
        if (!res.ok) return;
        const json = await res.json();
        const byId = new Map<string, any>(((json && json.events) || []).map((e) => [e.id, e]));
        if (!active || !byId.size) return;
        setEvents((prev) => prev.map((e) => (byId.has(e.id)
          ? { ...e, connectCount: byId.get(e.id).attendee_count, considerCount: byId.get(e.id).consider_count, viewCount: byId.get(e.id).view_count }
          : e)));
      } catch (e) { /* counts stay unknown (null), so nothing shows a number nobody counted */ }
    })();
    // City reach: province snapshots of everyone connected to my events
    // (rsvps.location_snapshot, populated by safe_rsvp since migration 132).
    (async () => {
      try {
        const sb = window.CC_SUPABASE;
        if (!sb) return;
        const { data } = await sb
          .from('rsvps')
          .select('location_snapshot, events!inner(contributor_id)')
          .eq('events.contributor_id', activeContributorId)
          .not('location_snapshot', 'is', null);
        if (!active || !Array.isArray(data)) return;
        const counts = {};
        data.forEach((r) => { counts[r.location_snapshot] = (counts[r.location_snapshot] || 0) + 1; });
        setCityReach(Object.entries<number>(counts).map(([area, count]) => ({ area, count })).sort((a, b) => b.count - a.count));
      } catch (e) { /* reach card shows honest empty */ }
    })();
    const slug = teamPortal
      ? (activeContributor && activeContributor.slug)
      : (myContributor && myContributor.slug);
    if (slug && !teamPortal) {
      (async () => {
        try {
          const res = await authedFetch('/api/contributor/' + slug + '/volunteers');
          if (!res.ok) return;
          const json = await res.json();
          if (active && Array.isArray(json.volunteers)) setVolunteerApps(json.volunteers.map(adaptVolunteer));
        } catch (e) { /* manager shows demo seeds */ }
      })();
    }
    if (slug) {
      (async () => {
        try {
          const [dashRes, weekRes] = await Promise.all([
            authedFetch('/api/contributor/' + slug + '/dashboard?period=30'),
            authedFetch('/api/contributor/' + slug + '/analytics?period=7'),
          ]);
          const dash = dashRes.ok ? await dashRes.json() : null;
          const week = weekRes.ok ? await weekRes.json() : null;
          if (!active || (!dash && !week)) return;
          setContributorDash({
            stats: dash ? dash.stats : null,
            recentActivity: dash ? dash.recent_activity : [],
            topEvent: dash ? dash.top_event : null,
            week: week ? week.series : null,
            weekTotals: week ? week.totals : null,
          });
        } catch (e) { /* dashboard shows honest demo placeholders */ }
      })();
    }
    return () => { active = false; };
  }, [realUser, role, myContributor, listingRole, activeContributorId, activeContributor]);

  // ── Real Impact Ideas (Phase 3) ───────────────────────────────────
  //  Re-runs after sign-in so voted_by_me reflects the real user.
  useEffect(() => { fetchIdeas(); }, [fetchIdeas, realUser]);

  // ── Real notifications + conversations (Phase 3) ─────────────────
  //  For a real signed-in user these REPLACE the demo seeds even when empty:
  //  showing another (mock) person's inbox to a real user would be dishonest.
  useEffect(() => {
    if (!realUser) return;
    let active = true;
    (async () => {
      try {
        const res = await authedFetch('/api/notifications');
        if (!res.ok) return;
        const json = await res.json();
        if (active && Array.isArray(json.notifications)) setNotifications(json.notifications.map(adaptNotification));
      } catch (e) { /* fail open — keep current list */ }
    })();
    (async () => {
      try {
        const res = await authedFetch('/api/conversations');
        if (!res.ok) return;
        const json = await res.json();
        if (active && Array.isArray(json.conversations)) setConversations(json.conversations.map(adaptConversation));
      } catch (e) { /* fail open */ }
    })();
    return () => { active = false; };
  }, [realUser]);

  // ── Realtime: incoming messages for the OPEN thread ───────────────
  //  Own sends are appended optimistically (and deduped by id swap), so only
  //  the other side's inserts are appended here. If realtime isn't enabled on
  //  the messages table this simply never fires — the thread still loads on open.
  useEffect(() => {
    const sb = window.CC_SUPABASE;
    const pageConv = nav.page === 'messages' ? nav.params.convId : null;
    const convId = pageConv || (messagesPanelOpen ? messagesPanelConvId : null);
    if (!sb || !realUser || !convId || !isRealId(convId)) return;
    const me = realUser.id;
    const ch = sb.channel('cc-msgs-' + convId)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: 'conversation_id=eq.' + convId }, (payload) => {
        const m = payload && payload.new;
        if (!m || m.sender_id === me) return;
        setConversations((prev) => prev.map((c) => {
          if (c.id !== convId || c.messages.some((x) => x.id === m.id)) return c;
          return { ...c, messages: [...c.messages, adaptMessage(m, me)], lastMessage: m.body, lastTime: 'now' };
        }));
        authedFetch('/api/conversations/' + convId + '/read', { method: 'PATCH' }).catch(() => {});
      })
      .subscribe();
    return () => { try { sb.removeChannel(ch); } catch (e) { /* already gone */ } };
  }, [nav, realUser, messagesPanelOpen, messagesPanelConvId]);

  // ── Realtime: inbox badge + preview for non-open conversations ────
  //  Subscribes to all message inserts visible to the user (RLS-filtered).
  //  Own inserts are skipped; for messages in other conversations the unread
  //  badge increments and the preview line updates without a page refresh.
  //  Uses a navRef so the subscription outlives navigation changes.
  useEffect(() => {
    const sb = window.CC_SUPABASE;
    if (!sb || !realUser) return;
    const me = realUser.id;
    const ch = sb.channel('cc-inbox')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload) => {
        const m = payload && payload.new;
        if (!m || m.sender_id === me) return;
        const convId = m.conversation_id;
        const currentNav = navRef.current;
        const panelOpen = messagesPanelConvIdRef.current === convId;
        const isOpen = (currentNav.page === 'messages' && currentNav.params && currentNav.params.convId === convId) || panelOpen;
        setConversations((prev) => {
          if (!prev.some((c) => c.id === convId)) return prev;
          return prev.map((c) => {
            if (c.id !== convId) return c;
            return { ...c, lastMessage: m.body, lastTime: 'now', unread: isOpen ? c.unread : (c.unread || 0) + 1 };
          });
        });
      })
      .subscribe();
    return () => { try { sb.removeChannel(ch); } catch (e) { /* already gone */ } };
  }, [realUser]);

  // ── Live events + map bubbles (Phase 2) ──────────────────────────
  //  Replace the demo events with the real public feed when reachable, then
  //  attach any active broadcast bubbles (anon RPC). Fails open: on any error
  //  we keep the demo data so the app still runs offline / without the API.
  useEffect(() => {
    // API base is an OPTIONAL prefix: '' means same-origin (the standard
    // Vercel topology where this static app and the API ship together). We
    // ALWAYS fetch — `fetch('/api/v1/events')` is a valid same-origin request.
    // (Guarding on a truthy base previously skipped every fetch in production,
    // leaving the map blank once the mock arrays were removed.)
    const base = (window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || '';
    let active = true;

    // 1) Real events — set as soon as they arrive (do NOT wait on bubbles).
    (async () => {
      try {
        const res = await fetch(base + window.DATA.eventsFeedPath());
        if (!res.ok) return;
        const json = await res.json();
        const adapted = ((json && json.data) || []).map(adaptEvent);
        if (active) setEvents((prev) => window.DATA.mergeRowsById(prev, adapted));
      } catch (e) { console.warn('[events] live fetch failed', e); } finally { setFeedsSettled((f) => ({ ...f, events: true })); }
    })();

    // 1b) Real places at real coordinates (NOT NULL lat/lng → anchor directly).
    (async () => {
      try {
        const res = await fetch(base + '/api/v1/places?limit=100');
        if (!res.ok) return;
        const json = await res.json();
        const adapted = ((json && json.data) || []).map(adaptPlace);
        if (active) setPlaces((prev) => window.DATA.mergeRowsById(prev, adapted));
      } catch (e) { console.warn('[places] live fetch failed', e); } finally { setFeedsSettled((f) => ({ ...f, places: true })); }
    })();

    // 2) Real Contributors — merge into the directory so real events/places
    //    resolve their organiser identity (name + logo). On id collision the
    //    real row wins; merge (not replace) is harmless now that seeds are empty.
    (async () => {
      try {
        const res = await fetch(base + '/api/v1/contributors?limit=100');
        if (!res.ok) return;
        const json = await res.json();
        const adapted = ((json && json.data) || []).map(adaptContributor);
        if (!active || !adapted.length) return;
        setContributors((prev) => {
          const byId = new Map(prev.map((c) => [c.id, c]));
          adapted.forEach((c) => byId.set(c.id, c));
          return [...byId.values()];
        });
      } catch (e) { /* directory is optional — org falls back to its name */ } finally { setFeedsSettled((f) => ({ ...f, contributors: true })); }
    })();

    // 3) Active map bubbles (anon RPC) — attach to whatever events are loaded.
    (async () => {
      try {
        const sb = window.CC_SUPABASE;
        if (!sb) return;
        const { data } = await sb.rpc('get_active_map_bubbles');
        if (!active || !Array.isArray(data) || !data.length) return;
        const byEvent = new Map(data.map((b) => [b.event_id, b]));
        setEvents((prev) => prev.map((e) => (byEvent.has(e.id)
          ? { ...e, broadcast: { message: byEvent.get(e.id).body, minsAgo: 0, bubbleId: byEvent.get(e.id).id } }
          : e)));
      } catch (e) { /* bubbles are optional */ }
    })();

    return () => { active = false; };
  }, []);

  // Unread Moment rings (D19 superseded 2026-12-17 / mig 219–220).
  // Live ids from /api/v1/moments/live; seen = moment_views (signed-in) ∪ localStorage (guest).
  // Default ring on Contributor avatar; about_place_id / about_event_id narrows to that pin.
  useEffect(() => {
    const M = window.CCMoments;
    if (!M || !M.refreshLive) return undefined;
    let alive = true;
    const apply = () => {
      if (!alive) return;
      setContributors((prev) => prev.map((c) => { const next = M.ringOf(c.id, c.id); return c.moment === next ? c : Object.assign({}, c, { moment: next }); }));
      // a place and an event wear their own, and their Contributor's
      const own = (prev) => prev.map((o) => { const next = M.ringOf(o.id, o.organizerId || ''); return o.moment === next ? o : Object.assign({}, o, { moment: next }); });
      setPlaces(own);
      setEvents(own);
    };
    const run = () => {
      const viewerId = realUser && realUser.id;
      const base = (window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || '';
      M.refreshLive({
        baseUrl: base,
        sb: viewerId ? window.CC_SUPABASE : null,
        viewerId: viewerId || null,
      }).then(apply).catch(apply);
    };
    run();
    const unsub = M.onChange(apply);
    const tick = setInterval(run, 5 * 60 * 1000);
    return () => { alive = false; unsub(); clearInterval(tick); };
  }, [realUser]);

  // ── The owner's own events + places, every status (C1 / C1b) ─────────
  //  /api/v1/* is the PUBLIC feed: published rows only, so a cancelled event or
  //  place fell out of its owner's dashboard on the next reload and could never be
  //  restored. A Contributor (or an admin assisting one: activeContributorId is
  //  the assisted org) therefore also reads their own rows straight from
  //  Supabase with the signed-in session, scoped by contributor_id. RLS already
  //  allows exactly this (events: published/cancelled, or it is their own or their team's, or
  //  admin; places: readable) and gives nobody anyone else's drafts, so no
  //  migration and no service_role. The rows merge into the same list the public
  //  feed fills; `events` / `places` stay published-only, so the map is untouched.
  const ownerId = realUser && isRealId(activeContributorId) ? activeContributorId : null;
  useEffect(() => {
    const sb = window.CC_SUPABASE;
    if (!sb || !ownerId) return undefined;
    let active = true;
    setOwnerRowsSettled(false);
    (async () => {
      try {
        const teamNews = listingRole === 'editor' || listingRole === 'viewer';
        const [ev, pl, news] = await Promise.all([
          sb.from('events').select('*').eq('contributor_id', ownerId).limit(500),
          // A raw places row carries category_id, not the slug the API embeds.
          readPlaces((columns) => sb.from('places').select<string, any>(columns).eq('contributor_id', ownerId).limit(500)),
          teamNews
            ? sb.from('news_posts').select('*').eq('contributor_id', ownerId).order('post_date', { ascending: false }).limit(100)
            : Promise.resolve({ data: null, error: null }),
        ]);
        if (!active) return;
        if (ev.error) console.warn('[owner events] read failed', ev.error);
        else {
          const adapted = (ev.data || []).map(adaptEvent);
          const withGal = await loadListingGalleries(sb, 'event', adapted);
          setEvents((prev) => window.DATA.mergeRowsById(prev, withGal));
        }
        if (pl.error) console.warn('[owner places] read failed', pl.error);
        else {
          const adapted = (pl.data || []).map((r) =>
            adaptPlace({ ...r, category: r.categories ? r.categories.slug : null }));
          const withGal = await loadListingGalleries(sb, 'place', adapted);
          setPlaces((prev) => window.DATA.mergeRowsById(prev, withGal));
        }
        if (!news.error && Array.isArray(news.data)) {
          setNewsPosts((prev) => {
            const incoming = news.data.map(adaptNewsPost);
            const ids = new Set(incoming.map((n) => n.id));
            return [...incoming, ...prev.filter((n) => !ids.has(n.id))];
          });
        }
      } catch (e) { console.warn('[owner rows] read failed', e); } finally { if (active) setOwnerRowsSettled(true); }
    })();
    return () => { active = false; };
  }, [ownerId, listingRole]);

  // Admin Listings tab: reflect a hide/unhide on this admin's own map and
  // Kingdom Discovery straight away (everyone else's next
  // /api/v1/contributors read already excludes hidden listings).
  const syncListingVisibility = async ({ id, slug, hidden }) => {
    if (hidden) { setContributors((prev) => prev.filter((c) => c.id !== id)); return; }
    if (!slug) return;
    try {
      const base = (window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || '';
      const res = await fetch(base + '/api/v1/contributors/' + encodeURIComponent(slug));
      const json = res.ok ? await res.json() : null;
      if (!json || !json.data || !json.data.profile) return;
      const listing = adaptContributor(json.data.profile);
      setContributors((prev) => [...prev.filter((c) => c.id !== listing.id), listing]);
    } catch (e) { /* it shows on the next load */ }
  };

  // News posts: public SELECT RLS (like places/broadcasts), so a direct
  // client read is consistent with the map-bubbles read just above — no
  // dedicated API route needed. Requires migration 167.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const sb = window.CC_SUPABASE;
        if (!sb) return;
        const { data, error } = await sb.from('news_posts').select('*').order('post_date', { ascending: false }).limit(200);
        if (error) throw error;
        if (active && Array.isArray(data)) setNewsPosts(data.map(adaptNewsPost));
      } catch (e) { /* table may not exist yet until migration 167 is applied — feed stays empty */ }
    })();
    return () => { active = false; };
  }, []);

  const unreadNotifs = notifications.filter((n) => !n.read).length;
  const unreadMsgs = conversations.reduce((a, c) => a + c.unread, 0);

  // Reflect a freshly-uploaded avatar immediately (header + profile). The
  // /api/avatar route already persisted it to profiles.avatar_url, so this is
  // just the optimistic in-session overlay for citizen/admin. No-op in demo mode.
  // Copy (or, on a phone, hand to the share sheet) the real address of a screen. The
  // native shell's own origin is not a web address, so it shares the public site.
  const shareLink = useCallback(async (n) => {
    const path = pathOf(n || navRef.current);
    if (path === null) { toast('This page has no shareable link yet.', 'red'); return; }
    const isNative = !!(window.CapCore && window.CapCore.isNativePlatform && window.CapCore.isNativePlatform());
    // The web link carries the prefix when the app is served under one (appUrl). The native shell is bundled
    // at its own root, so its link is the public site's address from the mobile build's config.js
    // (PUBLIC_ORIGIN + PUBLIC_BASE_PATH; today's https://www.citizenscentral.co.za until a build sets them).
    const url = ROUTES.publicUrl(path, { native: isNative, webOrigin: window.location.origin });
    if (url === null) { toast('This page has no shareable link yet.', 'red'); return; }
    // Counted on the listing once the link has really been handed over (a closed share sheet is no share).
    const at = n || navRef.current;
    const kind = at && { profile: 'contributor', event: 'event', place: 'place' }[at.page];
    const handed = () => { if (kind && at.params && at.params.id && window.CCTaps) window.CCTaps.shared(kind, at.params.id); };
    try {
      if (navigator.share && /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent)) { await navigator.share({ url }); handed(); return; }
    } catch (e) {
      if (e && e.name === 'AbortError') return; // the person closed the share sheet
    }
    try { await navigator.clipboard.writeText(url); handed(); toast('Link copied', 'gold'); }
    catch (e) { toast('Copy this link: ' + url, 'gold'); }
  }, [pathOf, toast]);

  const updateAvatar = useCallback((url) => {
    setRealUser((prev) => (prev ? { ...prev, avatarUrl: url } : prev));
  }, []);

  // Reflect a freshly-uploaded personal cover (Me click-to-change / Settings). /api/cover already persisted it. An organisation this
  // person owns has a cover of its own (addCoverPhoto).
  const updateCover = useCallback((url) => {
    if (!url) return;
    setRealUser((prev) => (prev ? { ...prev, coverUrl: url } : prev));
  }, []);

  // Intro video on Me + /u (mig 208). POST/DELETE /api/profile-video already persisted.
  const updateProfileVideo = useCallback((url: string) => {
    setMyProfileMeta((prev) => (prev ? { ...prev, profileVideoUrl: url || '' } : prev));
  }, []);

  const clearProfileVideo = useCallback(async () => {
    if (!window.CC_AUTH) throw new Error('Sign in to remove your intro video.');
    const token = await window.CC_AUTH.getAccessToken();
    if (!token) throw new Error('Sign in to remove your intro video.');
    const base = (window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || '';
    const res = await fetch(base + '/api/profile-video', {
      method: 'DELETE', headers: { Authorization: 'Bearer ' + token },
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error((body && body.error) || 'Could not remove your intro video.');
    }
    updateProfileVideo('');
  }, [updateProfileVideo]);

  // ── Settings write paths ──────────────────────────────────────────
  //  Own-row profiles updates go straight through the RLS client (the
  //  addendum's pattern for simple user-scoped writes).
  const saveProfile = useCallback((fields, done) => {
    const finish = (ok: boolean) => { if (done) done(ok); };
    if (!realUser || !window.CC_SUPABASE) { toast('Profile saved', 'green'); finish(true); return; }
    (async () => {
      try {
        // A blank name leaves full_name alone: an email-code sign-up has none
        // yet, and the readable stand-in the UI shows (displayNameFor) must
        // never be saved by accident.
        const patch: Record<string, any> = {};
        if (fields.bio !== undefined) patch.bio = fields.bio;
        if (fields.name) patch.full_name = fields.name;
        // Handle claim (mig 107 / Slice A step 3): lowercase a-z0-9_, 3–30.
        // Blank clears; invalid shape is refused client-side before the write.
        if (Object.prototype.hasOwnProperty.call(fields, 'handle')) {
          const raw = (fields.handle || '').trim().toLowerCase().replace(/^@/, '');
          if (!raw) {
            patch.handle = null;
          } else if (!(window.CC_ROUTES && window.CC_ROUTES.isHandle && window.CC_ROUTES.isHandle(raw))) {
            toast('Handles use 3–30 lowercase letters, numbers, or underscores.', 'red');
            finish(false);
            return;
          } else {
            patch.handle = raw;
          }
        }
        const { error } = await window.CC_SUPABASE
          .from('profiles')
          .update(patch)
          .eq('id', realUser.id);
        if (error) {
          if (error.code === '23505' || /handle|unique|duplicate/i.test(error.message || '')) {
            toast('That @handle is already taken.', 'red');
            finish(false);
            return;
          }
          throw error;
        }
        if (fields.name) setRealUser((prev) => (prev ? { ...prev, name: fields.name, nameIsFallback: false } : prev));
        setMyProfileMeta((prev) => ({
          ...(prev || {}),
          ...(fields.bio !== undefined ? { bio: fields.bio } : {}),
          ...(Object.prototype.hasOwnProperty.call(fields, 'handle')
            ? { handle: patch.handle || '' }
            : {}),
        }));
        toast('Profile saved', 'green');
        finish(true);
      } catch (e) { toast('Could not save your profile — please try again.', 'red'); finish(false); }
    })();
  }, [realUser, toast]);

  const setDiscoverable = useCallback((value) => {
    setMyProfileMeta((prev) => ({ ...(prev || {}), discoverable: value }));
    if (!realUser || !window.CC_SUPABASE) return;
    (async () => {
      try {
        const { error } = await window.CC_SUPABASE.from('profiles').update({ discoverable: value }).eq('id', realUser.id);
        if (error) throw error;
      } catch (e) {
        setMyProfileMeta((prev) => ({ ...(prev || {}), discoverable: !value }));
        toast('Could not update your privacy setting.', 'red');
      }
    })();
  }, [realUser, toast]);

  const saveNotificationPref = useCallback((key, value) => {
    let previous;
    setMyProfileMeta((prev) => {
      if (!prev) return prev;
      previous = (prev.notificationPrefs || {})[key];
      return { ...prev, notificationPrefs: { ...(prev.notificationPrefs || {}), [key]: value } };
    });
    if (!realUser) return;
    (async () => {
      try {
        const res = await authedFetch('/api/notifications/preferences', {
          method: 'PATCH',
          body: JSON.stringify({ notification_prefs: { [key]: value } }),
        });
        if (!res.ok) throw new Error('prefs ' + res.status);
      } catch (e) {
        setMyProfileMeta((prev) => {
          if (!prev) return prev;
          const next = { ...(prev.notificationPrefs || {}) };
          if (previous === undefined) delete next[key];
          else next[key] = previous;
          return { ...prev, notificationPrefs: next };
        });
        toast('Could not save that preference.', 'red');
      }
    })();
  }, [realUser, toast]);

  // ── Browser Back / Forward (popstate) ───────────────────────────────
  //  The browser's own stack walks the screens now. Cases, in order:
  //   0. A history.back() we made ourselves (an overlay closed by a button popped its
  //      own guard entry): nothing to do but note where we are.
  //   1. Back with an overlay open: its guard entry was just popped, so close the
  //      overlay and stay on the screen. Nothing is pushed back (see the RULE above). One that answers 'stay' is
  //      still open, and its entry is stepped onto again.
  //   2. We landed on a guard entry no open overlay owns (a leftover: an overlay under
  //      another one was closed first). Going Back, step over it, since it is only a copy
  //      of the screen below it; going Forward, make it an ordinary entry.
  //   3. A screen: restore it exactly (history.state.nav), or parse the address, then
  //      check the person may be there (settleRoute).
  useEffect(() => {
    if (!canHistory()) return undefined;
    const onPop = (e) => {
      const st = e.state && e.state.cc ? e.state : null;
      const from = histIdx.current;
      histIdx.current = st && typeof st.idx === 'number' ? st.idx : 0;
      if (selfPops.current > 0) { selfPops.current -= 1; return; }
      const goingBack = histIdx.current < from;
      // The loaded listing entry is still under the map. Stepping onto it would
      // show the listing again; one more Back leaves Connect, as the second Back
      // from the map always has.
      if (goingBack && listingLifted.current && histIdx.current === 0) {
        listingLifted.current = false;
        // One step back from the map (idx 1) is the loaded entry. Leave Connect.
        // Firefox can drop the in-between entries and land here in a single Back,
        // with no history state. Showing the map keeps that Back inside the app.
        // Leaving immediately is what painted the blank page.
        if (from > 1 || !st) {
          navRef.current = HOME_NAV;
          setNav(HOME_NAV);
          scrollTop();
          gatePending.current = false;
          settleRoute(authRef.current);
          return;
        }
        window.history.back();
        return;
      }
      const guards = backGuards.current;
      let closed = null;
      if (guards.length && goingBack) {
        closed = guards[guards.length - 1];
        backGuards.current = guards.slice(0, -1);
        let stays = false;
        try { stays = closed.close() === 'stay'; } catch (err) { /* a closed overlay is still handled */ }
        // It is still open: its entry is only one step ahead, so step onto it again (nothing is pushed).
        if (stays) {
          backGuards.current = guards;
          if (closed.idx > histIdx.current) { selfPops.current += 1; window.history.go(closed.idx - histIdx.current); }
          return;
        }
      }
      const leftover = !!(st && st.guard) && !ownsTopEntry();
      // The overlay's own entry was the one just popped when we are back on the same
      // screen. If the screen was replaced under the overlay, follow the entry instead.
      if (closed && closed.idx !== -1 && !leftover && st && sameNav(st.nav, plainNav(navRef.current))) return;
      let state = st;
      if (leftover) {
        if (goingBack && histIdx.current > 0) { window.history.back(); return; }
        try {
          state = { cc: 1, idx: state.idx, nav: state.nav };
          window.history.replaceState(state, '', window.location.pathname + window.location.search + window.location.hash);
        } catch (err) { /* the entry just keeps its flag */ }
      }
      let next = state && state.nav && ROUTES.PAGES.indexOf(state.nav.page) !== -1 ? state.nav : null;
      if (!next) next = ROUTES.navFromPath(appPath(), window.location.search).nav;
      // The same screen once more is no step anybody took (a pull-up opened over the section it was asked for from): the next one is.
      if (goingBack && !closed && histIdx.current > 0 && sameNav(plainNav(next), plainNav(navRef.current))) { window.history.back(); return; }
      // The map entry was stored at the listing address so Firefox will not reload.
      // Other browsers can show "/" once we have landed on it. Firefox reloads if
      // this entry's URL changes, so it keeps the listing address.
      if (state && state.lifted && !/firefox/i.test(navigator.userAgent)) {
        try { window.history.replaceState({ cc: 1, idx: state.idx, nav: HOME_NAV }, '', appUrl('/')); } catch (err) { /* the address can stay */ }
      }
      // from one section of the portal to another the page stays where it is, as when the section was pressed
      const sameScreen = next.page === 'dashboard' && navRef.current.page === 'dashboard';
      pressed.current = false;
      navRef.current = next;
      setNav(next);
      if (!sameScreen) scrollTop();
      if (askedFrom.current) {
        askedFrom.current = false;
        if (!authRef.current.authed) { stayGuest(); return; }
      }
      // A guest walks back to a screen they were already shown (Me, Settings) without being asked to sign in for it.
      const need = ROUTES.accessFor(next);
      const seen = need === 'auth' && authRef.current.guest && !authRef.current.authed && !!(state && state.cc);
      gatePending.current = need !== 'public' && !seen;
      settleRoute(authRef.current);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [settleRoute]);

  // ── The platform's own Back button (Capacitor / Android) ─────────────
  //  Registering a 'backButton' listener overrides Capacitor's default
  //  (history.back(), else exit), so the whole decision is ours: close the topmost
  //  overlay, else step back through the screens, else exit the app from the first one.
  useEffect(() => {
    const isNative = !!(window.CapCore && window.CapCore.isNativePlatform && window.CapCore.isNativePlatform());
    if (!isNative || !window.CapApp || !window.CapApp.addListener) return undefined;
    let handle = null, cancelled = false;
    Promise.resolve(window.CapApp.addListener('backButton', () => {
      if (handleBack()) return;
      if (window.CapApp.exitApp) window.CapApp.exitApp();
    })).then((hnd) => {
      if (cancelled) { if (hnd && hnd.remove) hnd.remove(); } else handle = hnd;
    }).catch(() => {});
    return () => { cancelled = true; if (handle && handle.remove) handle.remove(); };
  }, [handleBack]);

  // ── App links (QA plan PR G) ─────────────────────────────────────────
  //  An https link to a Connect screen (https://219.co.za/citizens/connect/e/<id>, a shared listing, a sign-in
  //  return) opens the native app once Android has verified the App Link (the release key's assetlinks.json on the
  //  219.co.za front door, A8). Capacitor hands it over as 'appUrlOpen' while the app runs, and as
  //  App.getLaunchUrl() when the link started the app. routes.tsx routeFromAppLink turns it into a screen (null for
  //  anything that is not ours, the sign-in callback included), and the screen opens the way a tap opens it, go(), so
  //  a screen that needs a signed-in person still asks for sign-in, and Back returns to where the person was. The
  //  launch link is read once per app start, whatever re-renders follow.
  const goRef = useRef(go);
  goRef.current = go;
  const launchLinkRead = useRef(false);
  useEffect(() => {
    const isNative = !!(window.CapCore && window.CapCore.isNativePlatform && window.CapCore.isNativePlatform());
    if (!isNative || !window.CapApp || !window.CapApp.addListener) return undefined;
    const open = (url) => {
      const r = ROUTES.routeFromAppLink(url);
      if (r) goRef.current(r.nav.page, r.nav.params);
    };
    let handle = null, cancelled = false;
    Promise.resolve(window.CapApp.addListener('appUrlOpen', (data) => open(data && data.url))).then((hnd) => {
      if (cancelled) { if (hnd && hnd.remove) hnd.remove(); } else handle = hnd;
    }).catch(() => {});
    if (!launchLinkRead.current && window.CapApp.getLaunchUrl) {
      launchLinkRead.current = true;
      Promise.resolve(window.CapApp.getLaunchUrl()).then((res) => { if (!cancelled) open(res && res.url); }).catch(() => {});
    }
    return () => { cancelled = true; if (handle && handle.remove) handle.remove(); };
  }, []);

  // ── Page load: stamp the arrival entry, and tidy the address ───────────────
  //  The entry the person arrived on IS the first screen: it is only REPLACED (state
  //  stamped, address made canonical), never added to. Nothing is pushed on page load
  //  (the RULE above), so Back from the first screen leaves Connect, as it should, and
  //  from the second screen lands on the first. Old and alias addresses
  //  (/index.html, /map, ?c=<slug>, a trailing slash, an unknown tab) are replaced by
  //  the canonical one. A reload keeps its depth, so Back/Forward still line up.
  //
  //  A shared listing (/e/<id>, /p/<id>, /c/<slug>) is the only entry a fresh tab has, so
  //  Back from it would leave Connect. The map goes UNDER it the first time the visitor
  //  taps or presses a key, inside that gesture: the map is pushed, then the listing
  //  again, and the entry that loaded this document keeps its own URL. Rewriting that
  //  entry's URL with replaceState makes Firefox load a blank page on Back (the map
  //  never mounts). Back from the map steps over the loaded entry, so the second Back
  //  still leaves Connect. A Back before any interaction simply leaves, as on any web page.
  useEffect(() => {
    const b = boot.current;
    let disarm = () => {};
    if (canHistory()) {
      const here = b.legacy || !b.ok ? appUrl(b.canonical) : window.location.pathname + window.location.search + window.location.hash;
      try {
        // A reload while an overlay's guard entry was on top: the overlay is gone, so
        // the entry becomes an ordinary one (the stamp below carries no guard flag).
        histIdx.current = b.state && typeof b.state.idx === 'number' ? b.state.idx : 0;
        window.history.replaceState({ cc: 1, idx: histIdx.current, nav: plainNav(b.nav) }, '', here);
      } catch (e) { /* history is best-effort; the screen is already open */ }
      if (!b.state && b.ok && ROUTES.isEntityRoute(b.nav)) {
        const arm = () => {
          disarm();
          try {
            const cur = window.history.state;
            // Nothing to do if something already moved on, or the link turned out to be
            // nothing (an unknown /c/<slug> falls back to the map: no listing to put it under).
            if (histIdx.current !== 0 || !cur || cur.idx !== 0 || !ROUTES.isEntityRoute(navRef.current)) return;
            const listing = window.location.pathname + window.location.search + window.location.hash;
            // Both entries keep the listing address. A push to "/" makes Firefox
            // load that address on Back, and the map screen never mounts (blank page).
            window.history.pushState({ cc: 1, idx: 1, nav: HOME_NAV, lifted: true }, '', listing);
            window.history.pushState({ cc: 1, idx: 2, nav: plainNav(navRef.current) }, '', listing);
            histIdx.current = 2;
            listingLifted.current = true;
          } catch (e) { /* the listing simply stays the first entry */ }
        };
        disarm = () => {
          document.removeEventListener('click', arm, true);
          document.removeEventListener('keydown', arm, true);
        };
        // Capture phase: runs before the app's own handler for the same tap, so any
        // entry that tap pushes lands on top of the two.
        document.addEventListener('click', arm, true);
        document.addEventListener('keydown', arm, true);
      }
    }
    if (!b.ok) toast("That link doesn't match anything in Connect, so here is the map.", 'gold');
    // A shared public link (/e/<id>, /c/<slug>, /discover...) opens for a signed-out
    // visitor as a guest, not behind the sign-in screen.
    if (!authed && b.ok && b.nav.page !== 'home' && ROUTES.accessFor(b.nav) === 'public') browseAsGuest();
    return () => disarm();
  }, []);

  // The screen the address named is checked against who the person is as soon as
  // that is known (and again if they sign in later from the landing), and so is the portal when a press opens it.
  useEffect(() => {
    if (authResolved) settleRoute({ authed, role, contributorStatus, guest: guestMode, teamPortalKnown, hasTeamPortal: teamListings.length > 0 });
  }, [authResolved, authed, role, contributorStatus, guestMode, teamPortalKnown, teamListings, nav.page, settleRoute]);

  // ── A Contributor listing link: /c/<slug> (and the old /index.html?c=<slug>) ──
  //  The route carries a slug until we know whose it is. Resolve it directly (so it
  //  works beyond the directory's first page), add it to the directory, and swap the
  //  screen for that Contributor's profile, keeping /c/<slug> in the address bar.
  useEffect(() => {
    // Validated again here: a nav can also come back out of history.state, and a slug
    // is only ever put into a request path once it matches the route table's own rule.
    const slug = nav.page === 'profile' && !nav.params.id && ROUTES.isSlug(nav.params.slug) ? nav.params.slug : null;
    if (!slug) return undefined;
    let active = true;
    (async () => {
      let listing = null;
      try {
        const base = (window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || '';
        const res = await fetch(base + '/api/v1/contributors/' + slug);
        const json = res.ok ? await res.json() : null;
        if (json && json.data && json.data.profile) listing = adaptContributor(json.data.profile);
      } catch (e) { /* reported below */ }
      if (!active) return;
      if (!listing) {
        toast('That ' + W.term('partner') + ' listing could not be found.', 'red');
        commitNav(HOME_NAV, true, true);
        return;
      }
      setContributors((prev) => [...prev.filter((c) => c.id !== listing.id), listing]);
      contributorsRef.current = [...contributorsRef.current.filter((c) => c.id !== listing.id), listing];
      commitNav({ page: 'profile', params: { id: listing.id } }, true, true);
    })();
    return () => { active = false; };
  }, [nav.page, nav.params.slug, nav.params.id]);

  // ── An event or place opened by link that the public lists do not hold ─────
  //  /e/<id> and /p/<id> work for anything published, not just the first 100 rows the
  //  map loaded: a past event, a place beyond the page. Events come from
  //  /api/v1/events/<id> (published and public only, 404 otherwise); places straight
  //  from Supabase (published only, whoever asks). The Contributor's own cancelled or
  //  private rows were already loaded by the owner read above. entityStatus() tells a
  //  page whether to show "loading" or "not found".
  const lookupRef = useRef(new Set());
  useEffect(() => {
    const kind = nav.page === 'event' || nav.page === 'place' ? nav.page : null;
    const id = nav.params && nav.params.id;
    if (!kind || !isRealId(id)) return;
    const key = kind + ':' + id;
    const have = kind === 'event' ? eventRows.some((e) => e.id === id) : placeRows.some((x) => x.id === id);
    if (have || lookupRef.current.has(key)) return;
    if (!feedsSettled[kind === 'event' ? 'events' : 'places']) return; // still arriving: it is probably in there
    lookupRef.current.add(key);
    (async () => {
      try {
        if (kind === 'event') {
          const base = (window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || '';
          const res = await fetch(base + '/api/v1/events/' + id);
          const json = res.ok ? await res.json() : null;
          if (json && json.data && json.data.id === id) setEvents((prev) => window.DATA.mergeRowsById(prev, [adaptEvent(json.data)]));
        } else if (window.CC_SUPABASE) {
          const { data } = await readPlaces((columns) => window.CC_SUPABASE.from('places').select<string, any>(columns).eq('id', id).eq('status', 'published').maybeSingle());
          if (data) setPlaces((prev) => window.DATA.mergeRowsById(prev, [adaptPlace({ ...data, category: data.categories ? data.categories.slug : null })]));
        }
      } catch (e) { /* shown as not found below */ }
      setEntityLookup((m) => ({ ...m, [key]: true }));
    })();
  }, [nav.page, nav.params.id, eventRows, placeRows, feedsSettled]);
  const entityStatus = useCallback((kind, id) => {
    if (kind === 'profile') {
      if (!id) return 'loading';   // a /c/<name> link whose Contributor is still being looked up (below)
      if (contributors.some((c) => c.id === id)) return 'ready';
      return feedsSettled.contributors || !isRealId(id) ? 'missing' : 'loading';
    }
    const rows = kind === 'event' ? eventRows : placeRows;
    if (rows.some((x) => x.id === id)) return 'ready';
    if (!isRealId(id)) return 'missing';
    const ownerReady = ownerRowsSettled || (authResolved && !ownerId);
    if (!feedsSettled[kind === 'event' ? 'events' : 'places'] || !ownerReady || !entityLookup[kind + ':' + id]) return 'loading';
    return 'missing';
  }, [eventRows, placeRows, contributors, feedsSettled, ownerRowsSettled, entityLookup, authResolved, ownerId]);

  // ── Tab / history title ───────────────────────────────────────────────
  useEffect(() => {
    const p = nav.params || {};
    let name;
    if (nav.page === 'event') { const e = eventRows.find((x) => x.id === p.id); name = e && e.title; }
    else if (nav.page === 'place') { const x = placeRows.find((y) => y.id === p.id); name = x && x.name; }
    else if (nav.page === 'profile') { const c = contributors.find((y) => y.id === p.id); name = c && c.name; }
    // the page this address was served with has a title of its own (scripts/search-head.js): it stays for as long as the address does
    document.title = SERVED && appPath() === SERVED.path ? SERVED.title : ROUTES.titleFor(nav, name);
  }, [nav, eventRows, placeRows, contributors]);

  useEffect(() => { window.__cc = { go, setRole, openCreate, closeCreate, setNav, submitApplication, reviewApplication, completeOnboarding, createEvent, createPlace, sendBroadcast }; });

  const value = {
    authed, signIn, signOut, sendEmailCode, verifyEmailCode,
    guestMode, browseAsGuest, showSignIn, authResolved,
    role, setRole, nav, go, goBack, byPress, resetNav, handleBack, registerBackGuard,
    user, activeContributor, activeContributorId,
    listingRole, ownListings, teamListings, pickTeamListing, leaveTeam, myDetails, saveMyDetails,
    events, places, feedsSettled, ownEvents, ownPlaces, findEvent, findPlace, entityStatus, shareLink,
    contributors, applications, conversations, notifications,
    ideas, toggleIdeaVote, submitIdea, scheduleKingdomProject, confirmIdea,
    citizens: window.DATA.citizens,
    volunteerApps, reviewVolunteer, applyToVolunteer, cityReach, reports, resolveReport, removeReportedComment,
    assistMode, assistLoginAs, exitAssist,
    myApplication, myContributor, contributorDash,
    contributorStatus, setContributorStatus, updateMyApplication,
    connected, considering, followedOrgs, followedPlaces, citizenFriends, newFollowers, savedContributors, savedPlaces,
    realUser,
    isAdmin: role === 'admin', isContributor: ownsOne, isCitizen: role === 'citizen',
    // A citizen whose Contributor application is waiting for an admin (D-12): their Dashboard is the "being reviewed" page.
    isPendingApplicant: role === 'citizen' && contributorStatus === 'pending',
    unreadNotifs, unreadMsgs, toasts, toast,
    pendingListing, clearPendingListing, snoozePendingListing, askAboutListing,
    createKind, createEditing, createPreset, openCreate, closeCreate, readClosedDays, updateAvatar, updateCover, updateProfileVideo, clearProfileVideo,
    updateEvent, setEventStatus, updatePlace, savePlaceLook, setPlaceStatus,
    updateContributorProfile, addCoverPhoto, saveCoverPhotos, changeCoverPhoto, deleteCoverPhoto, updateCoverPhotoCaption,
    newsPosts, createNewsPost, updateNewsPost, deleteNewsPost,
    adminStats, myProfileMeta, saveProfile, setDiscoverable, saveNotificationPref,
    creationStyle, setCreationStyle, bubbleStyle, setBubbleStyle,
    submitApplication, reviewApplication, completeOnboarding, syncListingVisibility,
    createEvent, createPlace, sendBroadcast, noteUpdate, sendMessage, openConversation, startConversationWith, writeMessage,
    messagesPanelOpen, messagesPanelConvId, openMessagesPanel, closeMessagesPanel, toggleMessagesPanel,
    acceptRequest, rejectRequest, muteConversation, unmuteConversation, blockUser,
    toggleConnect, toggleConsider, toggleFollow, togglePlaceFollow, toggleSave, dismissBubble, markNotifsRead, readNotification,
    trackImpression,
  };
  return React.createElement(AppCtx.Provider, { value }, children);
}

function useApp() {
  const ctx = useContext(AppCtx);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

// ── useBackGuard(active, onBack) ──────────────────────────────────
//  Declares "while I am open, a Back press should close me, not navigate".
//  Guards are consumed LIFO, so nested overlays unwind in the order a user
//  expects. Deliberately reads the context directly instead of useApp() so
//  a component rendered outside the provider degrades to a no-op.
function useBackGuard(active: boolean, onBack: Fn) {
  const ctx = useContext(AppCtx);
  const cb = useRef(onBack);
  cb.current = onBack;
  const register = ctx && ctx.registerBackGuard;
  useEffect(() => {
    if (!active || !register) return undefined;
    return register(() => (cb.current ? cb.current() : undefined));
  }, [active, register]);
}

window.AppProvider = AppProvider;
window.useApp = useApp;
window.AppContext = AppCtx;      // the page editor draws a listing as it will be, over the same app (studio.tsx)
window.useBackGuard = useBackGuard;
window.authedFetch = authedFetch;
window.uploadImage = uploadImage;
export { geocodeAddress, viewCentre, reverseGeocode, AppProvider, useApp, AppCtx, useBackGuard, authedFetch, uploadImage };
