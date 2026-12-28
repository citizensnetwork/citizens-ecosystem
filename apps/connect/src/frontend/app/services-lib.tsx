// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Offer services: the pure part (migration 222)
//  ------------------------------------------------------------------
//  A citizen turns on "Offer services" in Me and lists what they offer, in broad categories that nest into niches
//  (founder, 2026-12-22). Organisers find them from event creation, the "Planning an event?" card in Explore and search.
//  Offering a service does not make anyone a Contributor; that still comes only with a place or an event.
//
//  CATEGORIES mirrors supabase/migrations/222_offered_services.sql and what 233 adds to it (a test pins them together). The database is the
//  wall (RLS): anyone reads LIVE services, only the provider writes theirs, and Kids & care waits for an admin check.
//  This file holds the list, the text rules, the search match, the ranking and the reads and writes; services.tsx paints.
// ════════════════════════════════════════════════════════════════════
// Each niche carries a few extra words that people type when they look for it ("sound hire" finds PA hire).
const CATEGORIES = [
  { id: 'sound-av', name: 'Sound, lighting & AV', icon: 'Speaker', niches: [
    { id: 'pa-hire', name: 'PA hire', words: ['sound', 'speakers', 'speaker', 'audio', 'pa', 'mics', 'microphones'] },
    { id: 'sound-engineer', name: 'Sound engineer', words: ['sound', 'audio', 'mixing', 'technician'] },
    { id: 'lighting', name: 'Lighting', words: ['lights', 'stage'] },
    { id: 'screens', name: 'Screens & projectors', words: ['projector', 'screen', 'led', 'av'] },
    { id: 'live-streaming', name: 'Live streaming', words: ['stream', 'streaming', 'broadcast', 'online'] },
  ] },
  { id: 'food-drink', name: 'Food & drink', icon: 'UtensilsCrossed', niches: [
    { id: 'catering', name: 'Catering', words: ['food', 'caterer', 'caterers', 'meals', 'braai'] },
    { id: 'coffee-drinks', name: 'Coffee & drinks', words: ['coffee', 'barista', 'drinks', 'tea'] },
    { id: 'cakes-baking', name: 'Cakes & baking', words: ['cake', 'cakes', 'baker', 'bakery', 'baking'] },
    { id: 'food-trucks', name: 'Food trucks', words: ['truck', 'food'] },
  ] },
  { id: 'venues', name: 'Venues & spaces', icon: 'Building2', niches: [
    { id: 'halls', name: 'Halls', words: ['hall', 'venue', 'venues'] },
    { id: 'outdoor-venues', name: 'Outdoor & farm venues', words: ['farm', 'garden', 'outdoor', 'venue', 'venues'] },
    { id: 'conference-rooms', name: 'Conference rooms', words: ['conference', 'boardroom', 'meeting', 'venue'] },
  ] },
  { id: 'transport', name: 'Transport', icon: 'Bus', niches: [
    { id: 'bus-hire', name: 'Bus & minibus hire', words: ['bus', 'buses', 'minibus', 'taxi', 'transport'] },
    { id: 'shuttles', name: 'Shuttles', words: ['shuttle', 'transport', 'lift', 'lifts'] },
    { id: 'trucks-moving', name: 'Trucks & moving', words: ['truck', 'bakkie', 'moving', 'delivery'] },
  ] },
  { id: 'music-worship', name: 'Music & worship', icon: 'Music', niches: [
    { id: 'worship-band', name: 'Worship band', words: ['band', 'worship', 'music'] },
    { id: 'solo-musician', name: 'Solo musician', words: ['musician', 'singer', 'pianist', 'guitarist', 'music'] },
    { id: 'dj', name: 'DJ', words: ['dj', 'music'] },
    { id: 'choir', name: 'Choir', words: ['choir', 'singers'] },
  ] },
  { id: 'photo-media', name: 'Photo, video & design', icon: 'Camera', niches: [
    { id: 'photography', name: 'Photography', words: ['photographer', 'photos', 'photo'] },
    { id: 'videography', name: 'Videography', words: ['video', 'videographer', 'filming'] },
    { id: 'graphic-design', name: 'Graphic design', words: ['design', 'designer', 'poster', 'flyer', 'logo'] },
    { id: 'printing-banners', name: 'Printing & banners', words: ['printing', 'print', 'banner', 'banners', 'flyers'] },
  ] },
  { id: 'decor-hire', name: 'Décor & hire', icon: 'Flower2', niches: [
    { id: 'decor-flowers', name: 'Décor & flowers', words: ['decor', 'flowers', 'florist', 'decoration'] },
    { id: 'tents-marquees', name: 'Tents & marquees', words: ['tent', 'tents', 'marquee', 'gazebo'] },
    { id: 'tables-chairs', name: 'Tables & chairs', words: ['tables', 'chairs', 'furniture'] },
    { id: 'jumping-castles', name: 'Jumping castles', words: ['jumping', 'castle', 'bouncy'] },
  ] },
  { id: 'kids-care', name: 'Kids & care', icon: 'Baby', review: true, niches: [
    { id: 'kids-programmes', name: 'Kids\u2019 programmes', words: ['kids', 'children', 'programme', 'program'] },
    { id: 'face-painting', name: 'Face painting', words: ['face', 'painting', 'kids'] },
    { id: 'childminding', name: 'Childminding', words: ['childcare', 'nanny', 'babysitting', 'creche'] },
    { id: 'first-aid', name: 'First aid', words: ['medic', 'medics', 'paramedic', 'nurse'] },
    { id: 'tutoring', name: 'Tutoring & lessons', words: ['tutor', 'tutors', 'teacher', 'teaching', 'lesson', 'maths', 'homework'] },
  ] },
  { id: 'speakers-hosts', name: 'Speakers & hosts', icon: 'Mic', niches: [
    { id: 'speakers', name: 'Speakers', words: ['speaker', 'preacher', 'keynote'] },
    { id: 'mcs', name: 'MCs', words: ['mc', 'host', 'emcee'] },
    { id: 'facilitators', name: 'Facilitators', words: ['facilitator', 'trainer', 'workshop'] },
  ] },
  { id: 'event-help', name: 'Event help', icon: 'ClipboardList', niches: [
    { id: 'planning', name: 'Planning & coordination', words: ['planner', 'coordinator', 'organiser'] },
    { id: 'security', name: 'Security', words: ['guards', 'guard'] },
    { id: 'cleaning', name: 'Cleaning', words: ['cleaner', 'cleaners'] },
    { id: 'ushering', name: 'Ushering', words: ['ushers', 'usher', 'welcome'] },
  ] },
];

const HEADLINE_MAX = 80;
const DETAILS_MAX = 500;
const MAX_SERVICES = 20;
// eslint-disable-next-line no-control-regex
const BAD_LINE = /[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;
// eslint-disable-next-line no-control-regex
const BAD_TEXT = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;
// Words that say nothing about WHICH service ("sound hire" is about sound).
const STOP = new Set(['hire', 'for', 'and', 'the', 'near', 'me', 'my', 'a', 'an', 'in', 'to', 'of', 'services', 'service', 'someone', 'need', 'looking']);

const BY_NICHE = Object.create(null);
CATEGORIES.forEach((c) => c.niches.forEach((n) => { BY_NICHE[n.id] = { niche: n, category: c }; }));

function category(id) {
  for (let i = 0; i < CATEGORIES.length; i++) if (CATEGORIES[i].id === id) return CATEGORIES[i];
  return null;
}
function niche(id) { return BY_NICHE[id] ? BY_NICHE[id].niche : null; }
function categoryOfNiche(id) { return BY_NICHE[id] ? BY_NICHE[id].category : null; }
function needsReview(nicheId) { const c = categoryOfNiche(nicheId); return !!(c && c.review); }

/** A headline as it is saved: one line, no control or direction-override characters, trimmed, at most 80 characters. */
function cleanHeadline(text) {
  return String(text == null ? '' : text).replace(BAD_LINE, ' ').replace(/\s+/g, ' ').trim().slice(0, HEADLINE_MAX);
}
/** Details as saved: line breaks kept, other control characters dropped, trimmed, at most 500 characters. */
function cleanDetails(text) {
  return String(text == null ? '' : text).replace(BAD_TEXT, '').trim().slice(0, DETAILS_MAX);
}

const tokens = (q) => String(q == null ? '' : q).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .split(/[^a-z0-9]+/).filter((t) => t.length >= 2 && !STOP.has(t));
const nameTokens = (s: string) => tokens(s);

/**
 * The niches a search is about, best first: "sound hire" gives PA hire and Sound engineer. A niche scores one point for
 * each word of the search that starts one of its name's words or its extra words. Nothing for a search with no real word.
 */
function matchQuery(q: string) {
  const want = tokens(q);
  if (!want.length) return [];
  const scored: { id: string; score: number; order: number }[] = [];
  CATEGORIES.forEach((c, ci) => c.niches.forEach((n, ni) => {
    const words = nameTokens(n.name).concat(n.words || []).concat(nameTokens(c.name));
    let score = 0;
    want.forEach((w) => { if (words.some((x) => x === w || (w.length >= 3 && x.indexOf(w) === 0))) score += 1; });
    if (score) scored.push({ id: n.id, score, order: ci * 100 + ni });
  }));
  return scored.sort((a, b) => b.score - a.score || a.order - b.order).map((s) => s.id);
}

/** Metres between two { lat, lng } points (haversine), NaN when either is missing. */
function metres(a, b) {
  if (!a || !b || typeof a.lat !== 'number' || typeof b.lat !== 'number' || typeof a.lng !== 'number' || typeof b.lng !== 'number') return NaN;
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** One provider per row, nearest first from `near` (where the event or the map is); rows with no area come last. */
function rank(list, near) {
  const seen = new Set();
  return (Array.isArray(list) ? list : [])
    .filter((s) => s && s.id && !seen.has(s.id) && seen.add(s.id))
    .map((s) => ({ s, m: metres(near, s) }))
    .sort((a, b) => {
      const am = Number.isFinite(a.m), bm = Number.isFinite(b.m);
      if (am !== bm) return am ? -1 : 1;
      if (am && a.m !== b.m) return a.m - b.m;
      return String(a.s.name).localeCompare(String(b.s.name));
    })
    .map((x) => Object.assign({}, x.s, { metres: x.m }));
}

/** A row from offered_services (with the provider and the area embedded) as the app's shape. */
function fromRow(r) {
  if (!r || typeof r.id !== 'string') return null;
  const p = r.provider || {};
  const a = r.area || {};
  return {
    id: r.id,
    providerId: typeof r.provider_id === 'string' ? r.provider_id : (p.id || ''),
    name: typeof p.full_name === 'string' && p.full_name.trim() ? p.full_name.trim() : '',
    photo: window.UI && window.UI.safeUrl ? window.UI.safeUrl(p.avatar_url || '') : '',
    nicheId: r.category_id,
    headline: typeof r.headline === 'string' ? r.headline : '',
    details: typeof r.details === 'string' ? r.details : '',
    areaId: typeof r.area_id === 'string' ? r.area_id : '',
    areaName: typeof a.name === 'string' ? a.name : '',
    lat: typeof a.centroid_lat === 'number' ? a.centroid_lat : null,
    lng: typeof a.centroid_lng === 'number' ? a.centroid_lng : null,
    status: r.status || 'live',
  };
}

/** What a save sends: the cleaned fields, a cleared details or area as null. */
function rowFor(form, providerId) {
  const row: Record<string, any> = {
    category_id: String((form && form.nicheId) || ''),
    headline: cleanHeadline(form && form.headline),
    details: cleanDetails(form && form.details) || null,
    area_id: (form && form.areaId) || null,
  };
  if (providerId) row.provider_id = providerId;
  return row;
}
/** Is a form ready to save? A niche, and a headline of 3 characters or more. */
function formReady(form) {
  return !!(form && niche(form.nicheId) && cleanHeadline(form.headline).length >= 3);
}

const SELECT = 'id, provider_id, category_id, headline, details, area_id, status, created_at,'
  + ' provider:profiles!offered_services_provider_id_fkey(id, full_name, avatar_url),'
  + ' area:service_areas(name, centroid_lat, centroid_lng)';
const missingTable = (err) => !!err && (err.code === '42P01' || err.code === 'PGRST205' || err.code === 'PGRST200'
  || (/offered_services|service_categories/.test(String(err.message || '')) && /does not exist|schema cache|relationship/.test(String(err.message || ''))));

const rows = (data) => (Array.isArray(data) ? data.map(fromRow).filter(Boolean) : []);

/** Live services in these niches (RLS returns only live ones to everyone but the provider and an admin). */
async function listLive(sb, nicheIds) {
  const ids = (nicheIds || []).filter((id) => niche(id));
  if (!sb || !ids.length) return { list: [], missing: false };
  const { data, error } = await sb.from('offered_services').select(SELECT).in('category_id', ids).eq('status', 'live').limit(200);
  if (error) { if (missingTable(error)) return { list: [], missing: true }; throw error; }
  return { list: rows(data), missing: false };
}
/**
 * Live services for words somebody typed: those in the niches the words are about, and those whose own line or details hold one of
 * the words (founder, 2026-12-26: search matches what people typed). `tokens` leaves only letters and digits, so nothing typed can
 * change the question that is asked.
 */
async function findLive(sb: typeof window.CC_SUPABASE, words: string) {
  const want: string[] = tokens(words).filter((t: string) => t.length >= 3).slice(0, 6);
  if (!sb || !want.length) return { list: [], missing: false };
  const byNiche = await listLive(sb, matchQuery(words));
  if (byNiche.missing) return byNiche;
  const { data, error } = await sb.from('offered_services').select(SELECT).eq('status', 'live')
    .or(want.map((t) => 'headline.ilike.%' + t + '%,details.ilike.%' + t + '%').join(',')).limit(100);
  if (error) { if (missingTable(error)) return { list: [], missing: true }; throw error; }
  const seen = new Set<string>();
  return { list: rows(data).concat(byNiche.list).filter((s) => !!s && !seen.has(s.id) && !!seen.add(s.id)), missing: false };
}
async function listMine(sb, uid) {
  if (!sb || !uid) return { list: [], missing: false };
  const { data, error } = await sb.from('offered_services').select(SELECT).eq('provider_id', uid).order('created_at', { ascending: true });
  if (error) { if (missingTable(error)) return { list: [], missing: true }; throw error; }
  return { list: rows(data), missing: false };
}
async function listReview(sb) {
  if (!sb) return { list: [], missing: false };
  const { data, error } = await sb.from('offered_services').select(SELECT).eq('status', 'review').order('created_at', { ascending: true });
  if (error) { if (missingTable(error)) return { list: [], missing: true }; throw error; }
  return { list: rows(data), missing: false };
}
async function save(sb, uid, form, existing) {
  const row = rowFor(form, existing ? null : uid);
  const q = existing && existing.id
    ? sb.from('offered_services').update(row).eq('id', existing.id)
    : sb.from('offered_services').insert(Object.assign(row, { status: 'live' }));
  const { data, error } = await q.select(SELECT).single();
  if (error) throw error;
  return fromRow(data);
}
/** Turn services on or off: live or paused (a Kids & care niche that is not yet checked goes back to waiting). */
async function setStatus(sb, ids, status: string) {
  if (!sb || !ids.length) return;
  const { error } = await sb.from('offered_services').update({ status: status === 'paused' ? 'paused' : 'live' }).in('id', ids);
  if (error) throw error;
}
async function remove(sb, id) {
  const { error } = await sb.from('offered_services').delete().eq('id', id);
  if (error) throw error;
}
async function approve(sb, id) {
  const { error } = await sb.from('offered_services').update({ approved_at: new Date().toISOString(), status: 'live' }).eq('id', id);
  if (error) throw error;
}
/** Cities, towns and suburbs to choose a serving area from (service_areas, migration 195), in their list order. */
async function listAreas(sb) {
  if (!sb) return [];
  const { data, error } = await sb.from('service_areas').select('id, name, level, parent_id, sort').order('sort', { ascending: true }).limit(1000);
  if (error || !Array.isArray(data)) return [];
  return data.filter((a) => a && typeof a.id === 'string' && typeof a.name === 'string');
}

export const CCServicesLib = {
  CATEGORIES, HEADLINE_MAX, DETAILS_MAX, MAX_SERVICES,
  category, niche, categoryOfNiche, needsReview, cleanHeadline, cleanDetails, matchQuery, metres, rank, fromRow, rowFor,
  formReady, missingTable, listLive, findLive, listMine, listReview, save, setStatus, remove, approve, listAreas,
};
window.CCServicesLib = CCServicesLib;
