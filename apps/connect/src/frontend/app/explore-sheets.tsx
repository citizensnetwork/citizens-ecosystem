// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Explore, what it reads and the sheets it opens (founder's drawing, approved 2026-12-26)
//  ------------------------------------------------------------------
//    useExplore   everything Explore and its pull-up are drawn from: the listings around the chosen city, the running pop-ups, the
//                 watch-and-listen items of connected channels, the live services, and what this device remembers
//    answersTo    what answers the words somebody typed, kind by kind, and what is only close to them
//    useSheets    a stack of sheets over whatever is open: a listing, a message, all businesses, the artists, a post, what belongs on
//                 your Explore, what you are looking for, what to look out for, the city, the calendar and who offers a service
//
//  "Directions" is only on a listing opened over the map; everywhere else that button is "Show on map" (founder, 2026-12-26).
//  A message goes out for real, as yourself, or as an organisation you own when it is written to a person.
//
//  What is shown is decided in explore-lib, how it looks in explore-kit. Words: MapV2Strings.ex. Public surface: window.ExploreSheets.
// ════════════════════════════════════════════════════════════════════
import type { ReactNode } from 'react';
import type { Family, WhereId, Row, Point, From, Kept, Eye, Sources, PopUpIn, PostIn, EventIn, PersonIn, TopicId, RoomId, Room, Reason } from './explore-lib';
import type { Watch, Line, Act, Chip, Sender, IconName } from './explore-kit';

const h = React.createElement;
const { useState, useEffect, useMemo, useCallback } = React;
const L = window.ExploreLib;
const K = window.ExploreKit;
const W = L.W;
const Q = window.MapV2Strings.quietCorner;

/** What Explore asks of the app's store (store.tsx). */
export interface App {
  events: EventIn[]; places: Sources['places']; contributors: PersonIn[]; newsPosts: PostIn[];
  feedsSettled: { events: boolean; places: boolean; contributors: boolean };
  user: { name?: string; profilePhoto?: string } | null; realUser: { id: string } | null; ownListings: PersonIn[]; isContributor: boolean; isAdmin?: boolean;
  connected: Set<string>; considering: Set<string>; followedOrgs: Set<string>; followedPlaces: Set<string>; savedContributors: Set<string>; savedPlaces: Set<string>;
  toggleConsider: (id: string) => void; toggleFollow: (id: string, name: string) => void; togglePlaceFollow: (id: string, name: string) => void;
  toggleSave: (kind: string, id: string, name: string) => void; shareLink: (n: { page: string; params: { id: string } }) => void;
  writeMessage: (to: { id: string; name: string; photo: string; isOrg: boolean }, text: string, as: string) => Promise<boolean>;
  go: (page: string, params?: Record<string, string>) => void; openCreate: (kind: string) => void; showSignIn: () => void;
  toast: (words: string, tone?: string, action?: { label: string; onClick: () => void }) => void;
}
interface Service { id: string; providerId: string; name: string; photo: string; nicheId: string; headline: string; areaName: string; lat: number | null; lng: number | null }
interface Group { id: string; name: string; icon: IconName; list: Service[] }
export interface Explore {
  app: App; now: number; city: string; middle: string; whole: boolean; from: From | null; loaded: boolean; setCity: (name: string) => void; cities: string[];
  all: Row[]; rows: Row[]; find: (key: string) => Row | null; watch: Watch[]; services: Group[]; families: Family[]; kept: Kept; keep: (k: Partial<Kept>) => void;
}

const WHOLE = '*';                    // "All of South Africa", chosen for this visit
const PICK = 'cc_ex_city';
const AGAIN = 5 * 60000;              // channels and services are read again after this
const SERVICE_ICON: Record<string, IconName> = { 'sound-av': 'speaker', 'food-drink': 'food', venues: 'hall', transport: 'bus', 'music-worship': 'music', 'photo-media': 'camera', 'decor-hire': 'flower', 'kids-care': 'baby', 'speakers-hosts': 'mic', 'event-help': 'list' };

const readPick = () => { try { return window.sessionStorage.getItem(PICK) || ''; } catch { return ''; } };

// ── channels and services: read once for whoever shows them ─────────
interface Extra { posts: SocialRow[]; services: Service[]; families: Family[]; at: number }
interface SocialRow { id: string; contributor_id: string; kind: string; title: string; url: string; thumbnail_url: string | null; published_at: string | null; starts_at?: string | null; body?: string | null; pictures?: string[] | null; video_url?: string | null; account: { platform: string } | { platform: string }[] | null }
let extra: Extra = { posts: [], services: [], families: [], at: 0 };
let reading: Promise<Extra> | null = null;
async function readExtra(): Promise<Extra> {
  const sb = window.CC_SUPABASE;
  if (!sb) return extra;
  const S = window.CCServicesLib;
  const niches = S.CATEGORIES.flatMap((c) => c.niches.map((n) => n.id));
  // what plays, from every connected channel; asked again without what an older database doesn't have yet (migration 239)
  const channels = (more: string) => Promise.resolve(sb.from('contributor_social_posts').select('id, contributor_id, kind, title, url, thumbnail_url, published_at, starts_at' + more + ', account:contributor_social_accounts!contributor_social_posts_account_fk(platform)')
    .eq('show_in_explore', true).neq('kind', 'post').order('published_at', { ascending: false }).limit(60));
  const [posts, services, families] = await Promise.all([
    channels(', body, pictures, video_url').then((r) => (r.error ? channels('') : r)).then((r) => (r.error ? extra.posts : (r.data as unknown as SocialRow[]) || [])).catch(() => extra.posts),
    S.listLive(sb, niches).then((r) => r.list as Service[]).catch(() => extra.services),
    Promise.resolve(sb.from('search_words').select('id, icon, words').order('sort')).then((r) => (r.error ? extra.families : (r.data as unknown as Family[]) || [])).catch(() => extra.families),
  ]);
  extra = { posts, services, families, at: Date.now() };
  return extra;
}
function useExtra() {
  const [data, setData] = useState(extra);
  useEffect(() => {
    let here = true;
    if (Date.now() - extra.at > AGAIN) {
      if (!reading) reading = readExtra().finally(() => { reading = null; });
      reading.then((d) => { if (here) setData(d); });
    }
    return () => { here = false; };
  }, []);
  return data;
}

const PLATFORM: Record<string, string> = { youtube: 'YouTube', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok' };
const one = <V,>(v: V | V[] | null): V | null => (Array.isArray(v) ? v[0] || null : v);

/**
 * `at`: measure from here instead (the pull-up: the person, or the listing that is open). `spot`: what is around this listing,
 * wherever the chosen city is (the pull-up of a pin).
 */
function useExplore(at?: From | null, spot?: Point | null): Explore {
  const app = window.useApp() as unknown as App;
  const popUps = window.PopUps.useLive() as PopUpIn[];
  const area = window.ConnectChrome.useArea();
  const [pick, setPick] = useState(readPick);
  const [now, setNow] = useState(() => Date.now());
  const [kept, setKept] = useState(L.readKept);
  const more = useExtra();
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);

  const Loc = window.CCLocation;
  const name = pick === WHOLE ? '' : pick || area;
  const city = Loc.CITIES.find((c) => c.name === name) || null;
  const user = window.MapV2Explore.lastView().user as { lat: number; lng: number } | null;
  const uLat = user ? user.lat : null;
  const uLng = user ? user.lng : null;
  const from = useMemo<From | null>(() => {
    if (at) return at;
    const me = uLat !== null && uLng !== null ? { lat: uLat, lng: uLng } : null;
    if (me && (!city || Loc.haversineKm(me, city) <= Loc.CITY_RADIUS_KM)) return { ...me, mine: true };
    return city ? { lat: city.lat, lng: city.lng, mine: false } : null;
  }, [at, uLat, uLng, city, Loc]);

  const { events, places, contributors } = app;
  const words = window.CCTags.useWords();      // the tags every listing carries: a row reads its own (tags-lib.tsx)
  const all = useMemo(() => L.rowsOf({ events, places, contributors }, popUps, now, from), [events, places, contributors, popUps, now, from, words]);     // eslint-disable-line react-hooks/exhaustive-deps
  const centre = spot || city;
  const rows = useMemo(() => L.around(all, centre, Loc.CITY_RADIUS_KM), [all, centre, Loc]);
  const byKey = useMemo(() => new Map(all.map((r) => [r.key, r])), [all]);
  const find = useCallback((key: string) => byKey.get(key) || null, [byKey]);
  const cities = useMemo(() => Loc.CITIES.filter((c) => c.name === name || all.some((r) => r.pinned && Loc.haversineKm(r, c) <= Loc.CITY_RADIUS_KM)).map((c) => c.name), [Loc, all, name]);

  const watch = useMemo<Watch[]>(() => more.posts.map((p): Watch | null => {
    const owner = rows.find((r) => r.type === 'contributor' && r.id === p.contributor_id);
    const url = window.UI.safeUrl(p.url);
    const on = (one(p.account) || { platform: '' }).platform;
    return owner && url && PLATFORM[on] && p.kind !== 'post' ? { id: p.id, title: p.title, sub: [owner.title, PLATFORM[on]].join(', '), owner: owner.id, tone: owner.tone || '',
      entry: { id: p.id, kind: p.kind, title: p.title, url, thumbnail: p.thumbnail_url, published_at: p.published_at, starts_at: p.starts_at, text: p.body || undefined, pictures: p.pictures || undefined, video: p.video_url || undefined, owner: owner.id, platform: on } } : null;
  }).filter((x): x is Watch => !!x), [more.posts, rows]);
  const services = useMemo<Group[]>(() => {
    const S = window.CCServicesLib;
    const near = (s: Service) => !centre || typeof s.lat !== 'number' || Loc.cityScope(s, centre, Loc.CITY_RADIUS_KM) !== 'out';
    return S.CATEGORIES.map((c) => ({ id: c.id, name: c.name, icon: SERVICE_ICON[c.id] || 'list', list: S.rank(more.services.filter((s) => near(s) && c.niches.some((n) => n.id === s.nicheId) && !window.DATA.isMine(app, s.providerId)), from) as Service[] })).filter((c) => c.list.length);
  }, [more.services, centre, from, Loc, app]);

  const keep = useCallback((k: Partial<Kept>) => setKept((was) => { const next = { ...was, ...k }; L.writeKept(next); return next; }), []);
  const setCity = useCallback((next: string) => {
    setPick(next || WHOLE);
    const c = Loc.CITIES.find((x) => x.name === next);
    try {
      window.sessionStorage.setItem(PICK, next || WHOLE);
      if (c) { window.sessionStorage.setItem('cc_area_pick', c.name); window.sessionStorage.setItem('cc_area_pending', JSON.stringify({ name: c.name, lat: c.lat, lng: c.lng })); }
    } catch { /* private mode: it holds while the page is open */ }
    if (c) window.dispatchEvent(new CustomEvent('cc-set-area', { detail: { name: c.name, lat: c.lat, lng: c.lng } }));
  }, [Loc]);
  const f = app.feedsSettled;
  return { app, now, city: city ? city.name : '', middle: at || !city ? '' : city.name, whole: !city, from, loaded: f.events && f.places && f.contributors, setCity, cities, all, rows, find, watch, services, families: more.families, kept, keep };
}

// ── what answers a search ───────────────────────────────────────────
/** Everything that says the words, kind by kind. `close`: what says a word of the same family. `none`: nothing says them, whatever is close. */
function answersTo(x: Explore, q: string) {
  const words = L.wordsOf(q);
  const said = q.trim() ? L.reasonsFor(q, x.families) : { own: [], close: [] };
  const open = (r: { room: Room; reason: Reason }) => reasonsIn(x, r.room).indexOf(r.reason) !== -1;
  const niches: string[] = words.length ? window.CCServicesLib.matchQuery(q) : [];
  const starts = said.own.filter(open);
  const rows = L.once(L.searchRows(x.rows, q)).slice(0, 30);
  const watch = words.length ? x.watch.filter((m) => L.hits(words, m.title + ' ' + m.sub)) : [];
  const posts = words.length ? x.app.newsPosts.filter((p) => !!p.title && x.rows.some((r) => r.type === 'contributor' && r.id === p.contributorId) && L.hits(words, p.title + ' ' + (p.body || ''))).slice(0, 10) : [];
  const services = words.length ? x.services.filter((g) => L.hits(words, g.name) || g.list.some((o) => niches.indexOf(o.nicheId) !== -1 || L.hits(words, o.headline))) : [];
  return { words, starts, rows, watch, posts, services, none: !starts.length && !rows.length && !watch.length && !posts.length && !services.length,
    close: { rows: L.once(L.closeRows(x.rows, q, x.families)).slice(0, 12), starts: said.close.filter(open) } };
}
export type Answers = ReturnType<typeof answersTo>;

// ── who a message can go to, and as whom ────────────────────────────
export interface To { id: string; name: string; photo: string; isOrg: boolean }
/** Who runs a listing, when somebody reads what is written to them. Never yourself, and never a demo listing. */
function runs(x: Explore, r: Row): To | null {
  const id = r.type === 'contributor' ? r.id : r.ownerId;
  if (!id || window.ListingPages.isDemo({ organizerId: id }) || window.DATA.isMine(x.app, id)) return null;
  const org = x.app.contributors.find((c) => c.id === id);
  if (!org && !r.ownerName) return null;
  return { id, name: org ? org.name || '' : r.ownerName, photo: org ? org.profilePhoto || '' : '', isOrg: !!org };
}
/** Yourself always. An organisation you own, only towards a person: Connect has no conversation between two organisations yet. */
function sendersFor(app: App, to: To): Sender[] {
  const name = (app.user && app.user.name) || W.msg.you;
  const me: Sender = { id: '', name: name.trim().split(/\s+/)[0], full: name, role: W.msg.you, photo: (app.user && app.user.profilePhoto) || '', person: true, colour: 'var(--ex-person)' };
  return [me].concat(to.isOrg ? [] : (app.ownListings || []).map((o): Sender => ({ id: o.id, name: o.name || '', full: o.name || '', role: W.msg.run, photo: o.profilePhoto || '', person: false, colour: 'var(--ex-business)' })));
}
/** `first`: words to start from, theirs to change. */
function MessageBody({ x, to, done, first }: { x: Explore; to: To; done: () => void; first?: string }) {
  const [text, setText] = useState(first || '');
  const [as, setAs] = useState('');
  const [busy, setBusy] = useState(false);
  const list = sendersFor(x.app, to);
  const who = list.find((s) => s.id === as) || list[0];
  const go = async () => {
    const said = text.trim();
    if (!said) { x.app.toast(W.msg.empty, 'gold'); return; }
    setBusy(true);
    const ok = await x.app.writeMessage(to, said, who.id);
    setBusy(false);
    if (ok) { x.app.toast(W.msg.sent, 'gold'); done(); } else x.app.toast(W.msg.failed, 'red');
  };
  return h(React.Fragment, null, h(K.Field, { label: W.msg.label, hint: W.msg.hint, value: text, type: setText }), h(K.Send, { who, list, pick: setAs, go, busy }));
}

// ── what a listing says and can do ──────────────────────────────────
export interface Doors { open: (key: string) => void; page: (r: Row, part?: string) => void; toMap: (r: Row) => void; onMap: boolean; connect: (id: string) => void }
function actsOf(x: Explore, r: Row, d: Doors): Act[] {
  const { app } = x;
  const mine = r.type === 'contributor' && window.DATA.isMine(app, r.id);
  const out: Act[] = [];
  if (r.type === 'event') {
    const on = app.connected.has(r.id);
    const maybe = app.considering.has(r.id);
    out.push({ id: 'connect', label: on ? W.act.connected : W.act.connect, icon: 'heart', on, go: () => d.connect(r.id) });
    out.push({ id: 'consider', label: maybe ? W.act.considering : W.act.consider, icon: 'save', on: maybe, go: () => app.toggleConsider(r.id) });
  } else if (!mine) {
    const place = r.type === 'place';
    const on = (place ? app.followedPlaces : app.followedOrgs).has(r.id);
    const kept = (place ? app.savedPlaces : app.savedContributors).has(r.id);
    out.push({ id: 'follow', label: on ? W.act.following : W.act.follow, icon: 'heart', on, go: () => (place ? app.togglePlaceFollow : app.toggleFollow)(r.id, r.title) });
    out.push({ id: 'save', label: kept ? W.act.saved : W.act.save, icon: 'save', on: kept, go: () => app.toggleSave(r.type, r.id, r.title) });
  }
  const spot = spotOf(x, r);
  const way = d.onMap && spot ? window.CCLocation.directionsFor(spot).url : '';
  if (way) out.push({ id: 'directions', label: W.act.directions, icon: 'nav', href: way });
  const pin = d.onMap ? null : pinOf(x, r);
  if (pin) out.push({ id: 'map', label: W.act.map, icon: 'map', go: () => d.toMap(pin) });
  out.push({ id: 'share', label: W.act.share, icon: 'share', go: () => { const t = window.EntityCardUtils.profileTarget({ type: r.type, id: r.id }); app.shareLink({ page: t.page, params: t.params }); } });
  return out;
}
/** The pin the map has for a listing: its own, or the first place its Contributor has there. A Contributor has one of their own only while they are out. */
const pinOf = (x: Explore, r: Row) => spotOf(x, r.type === 'contributor' && !r.out ? { ...r, pinned: false } : r);
/** Where a listing is: its own spot, or the first place its Contributor has. */
function spotOf(x: Explore, r: Row): Row | null {
  if (r.pinned) return r;
  return r.type === 'contributor' ? L.nearest(x.all.filter((p) => p.type === 'place' && p.ownerId === r.id && p.pinned))[0] || null : null;
}
function factsOf(x: Explore, r: Row, d: Doors): Line[] {
  const s = r.out ? null : L.stat(r, x.now);       // somebody who is out has a card that says so (pop-ups.tsx, SpotCard)
  const out: Line[] = [];
  const when = r.type === 'event' && r.start ? L.whenLine(r.start) : '';
  if (s) {
    out.push({ key: r.type === 'event' ? 'when' : 'hours', icon: r.type === 'event' ? 'cal' : 'clock', title: s.text, gold: r.type === 'event', sub: r.type === 'event' ? (when !== s.text ? when : '') : r.hours && r.hours !== s.text ? r.hours : W.own,
      go: () => (r.type === 'event' ? d.open('cal') : d.page(r)) });
  }
  if (r.ownerId === window.ListingPages.DEMO_OWNER_ID) {
    const lp = window.MapV2Strings.sheet.lp;
    out.push({ key: 'demo', icon: 'info', title: r.type === 'event' ? lp.demoEvent : lp.demoPlace });
  }
  const host = r.type !== 'contributor' ? x.find('contributor:' + r.ownerId) : null;
  if (host) out.push({ key: 'host', face: { name: host.title, photo: host.photo, colour: K.colourOf(host) }, title: host.title, sub: W.runs, go: () => d.open('l:' + host.key) });
  return out;
}
/** What is coming up at a place, or from a Contributor, the events they run with somebody else too. */
function hostedBy(x: Explore, r: Row) {
  if (r.type === 'event') return [];
  const C = window.CCCohosts;
  const ran = new Set(r.type === 'contributor' && C ? x.app.events.filter((e) => C.isHostOf(e, r.id)).map((e) => e.id) : []);
  return L.soonest(L.once(x.all.filter((e) => e.type === 'event' && (r.type === 'place' ? e.placeId === r.id : e.ownerId === r.id || ran.has(e.id)))));
}
/** A Contributor's event, with whoever else runs it. */
function withHosts(x: Explore, r: Row, e: Row, line: Line): Line {
  const ev = r.type === 'contributor' ? x.app.events.find((o) => o.id === e.id) as EventIn & { coHostIds?: string[] } | undefined : undefined;
  const names = ev ? [e.ownerId].concat(ev.coHostIds || []).filter((id, i, all) => id && id !== r.id && all.indexOf(id) === i).map((id) => { const c = x.find('contributor:' + id); return c ? c.title : ''; }).filter(Boolean).join(', ') : '';
  return names ? { ...line, sub: [line.sub, window.MapV2Strings.sheet.withHosts(names)].filter(Boolean).join(', ') } : line;
}
/** What an organisation posted, as a line. */
function postLine(x: Explore, p: PostIn, go: () => void): Line {
  const by = x.find('contributor:' + p.contributorId);
  return { key: p.id, pic: window.UI.safeUrl(p.image) || undefined, face: by ? { name: by.title, photo: by.photo, colour: K.colourOf(by) } : undefined, title: p.title || '', sub: W.postBy(by ? by.title : '', postDay(p)), go };
}

// ── the stack ───────────────────────────────────────────────────────
/** `listing`: a listing opens there instead of in a sheet (the map's own pull-up). */
export interface PageDoors { room?: (id: RoomId, reason?: string) => void; topics?: { id: TopicId; icon: IconName }[]; onMap?: boolean; showOnMap?: (r: Row) => void; listing?: (r: Row) => void }
export type Sheets = ReturnType<typeof useSheets>;
function useSheets(x: Explore, page: PageDoors) {
  const [stack, setStack] = useState<string[]>([]);
  const [help, setHelp] = useState<{ to: To; what: string } | null>(null);       // the public ask somebody answers
  const [fb, setFb] = useState('');            // the business somebody looks for: the same words in the block and in the list
  const [where, setWhere] = useState<WhereId | ''>('');       // ...and where to: '' is every business
  const [eye, setEye] = useState<Eye | null>(null);
  const question = window.ContactConnect.useConnect();
  const listing = page.listing;
  const find = x.find;
  const open = useCallback((key: string) => {
    const r = listing && key.indexOf('l:') === 0 ? find(key.slice(2)) : null;
    if (listing && r) { setStack([]); listing(r); return; }
    setStack((s) => s.concat(key));
  }, [listing, find]);
  const only = useCallback((key: string) => setStack(key ? [key] : []), []);
  const close = useCallback(() => { setStack([]); setEye(null); }, []);
  const back = useCallback(() => setStack((s) => s.slice(0, -1)), []);
  const top = stack[stack.length - 1] || '';
  const { app } = x;
  const onMap = !!page.onMap;
  const full = (r: Row, part?: string) => { const t = window.EntityCardUtils.profileTarget({ type: r.type, id: r.id }); close(); app.go(t.page, part ? { ...t.params, part } : t.params); };
  const doors: Doors = {
    open, page: full, onMap, toMap: (r) => { close(); if (page.showOnMap) page.showOnMap(r); },
    connect: (id) => question.connect(app.events.find((e) => e.id === id)),
  };
  const line = (r: Row) => K.lineOf(r, r.type === 'event' ? L.under(r, x.now) : [r.what, r.where, Number.isFinite(r.km) ? W.km(L.kmText(r.km)) : ''].filter(Boolean).join(', '), () => open('l:' + r.key));
  const sw = (id: string) => ({ on: x.kept.off.indexOf(id) === -1, go: () => x.keep({ off: x.kept.off.indexOf(id) === -1 ? x.kept.off.concat(id) : x.kept.off.filter((o) => o !== id) }) });
  const look = (id: string) => x.keep({ look: x.kept.look.indexOf(id) === -1 ? x.kept.look.concat(id) : x.kept.look.filter((o) => o !== id) });

  const write = (r: Row) => (app.realUser || !window.CC_AUTH ? open('msg:' + r.key) : app.toast(W.msg.signIn, 'gold', { label: W.msg.signInGo, onClick: app.showSignIn }));
  /** Answer a public ask: a message to whoever posted it, or a way to sign in first. */
  const offer = (to: To, what: string) => { if (app.realUser) { setHelp({ to, what }); open('help'); } else app.toast(W.msg.signIn, 'gold', { label: W.msg.signInGo, onClick: app.showSignIn }); };
  const sheets = { offer, open, only, close, back, top, line, write, doors, fb, setFb, where, setWhere, node: null as ReactNode };

  interface View { title: string; why?: ReactNode; of?: Row; photo?: string; body: ReactNode | ((name: string) => ReactNode) }
  const view = (): View | null => {
    const [k, ...rest] = top.split(':');
    const a = rest.join(':');
    if (k === 'l') {
      const r = x.find(a);
      if (!r) return null;
      return { title: r.title, body: (name) => h(window.ExploreListing.Body, { key: r.key, x, r, s: sheets, onMap, top: { id: name, why: L.about(r, x.from, x.middle) } }) };
    }
    if (k === 'msg') {
      const r = x.find(a);
      const to = r && runs(x, r);
      return r && to ? { title: W.msg.to(to.name), why: r.type === 'contributor' ? W.msg.why : W.msg.about(r.title), body: h(MessageBody, { x, to, done: close }) } : null;
    }
    if (k === 'write') {
      const s = x.services.flatMap((g) => g.list).find((o) => o.id === a);
      return s ? { title: W.msg.to(s.name), why: W.msg.about(s.headline), body: h(MessageBody, { x, to: { id: s.providerId, name: s.name, photo: s.photo, isOrg: false }, done: close }) } : null;
    }
    if (k === 'help') return help ? { title: W.msg.to(help.to.name), why: W.msg.about(help.what), body: h(MessageBody, { x, to: help.to, first: W.kingdom.canHelp(help.what), done: close }) } : null;
    if (k === 'ask') return { title: W.kingdom.needs, why: W.kingdom.askWhy, body: h(window.CCLater.Page, { name: 'KingdomAsk', group: 'find', props: { x, first: a, done: close } }) };
    if (k === 'biz') {
      const at = outings(x, where);
      const found = L.findIn(at.rows, fb);
      return { title: at.id ? whereName(at.id) : W.biz.title, why: x.from ? W.biz.why : W.biz.whyAZ, body: h(React.Fragment, null, h(K.Find, { label: at.id ? W.biz.findWhere(whereName(at.id)) : W.biz.find, hint: W.biz.hint, value: fb, type: setFb }),
        h(K.Pills, { label: W.biz.kind, list: at.pills.map((p): Chip => ({ id: p || 'all', label: p ? whereName(p) : W.biz.all, on: at.id === p, go: () => setWhere(p) })) }),
        found.length ? h(K.Lines, { rows: found.map(line) }) : h(K.Note, null, at.id ? W.biz.noneWhere : W.biz.none)) };
    }
    if (k === 'saved') {
      const kept = L.nearest(x.all.filter((r) => (r.type === 'place' ? app.savedPlaces : r.type === 'contributor' ? app.savedContributors : new Set<string>()).has(r.id)));
      return { title: Q.saved, why: Q.savedWhy, body: kept.length ? h(K.Lines, { rows: kept.map(line) }) : h(K.Note, null, W.savedNone) };
    }
    if (k === 'suggest') return { title: Q.suggest, body: h(window.QuietCorner.Suggest, { app, onDone: close }) };
    if (k === 'artists') {
      return { title: W.topics.artists, why: W.artistsWhy, body: h(K.Lines, { rows: L.artistItems(x.rows, app.newsPosts, x.now).map(({ row, post }) => (post
        ? postLine(x, post, () => open('post:' + post.id))
        : line(row))) }) };
    }
    if (k === 'post') {
      const p = app.newsPosts.find((n) => n.id === a);
      const by = p ? x.find('contributor:' + p.contributorId) : null;
      if (!p) return null;
      const pic = window.UI.safeUrl(p.image);
      return { title: p.title || '', why: by ? W.postBy(by.title, postDay(p)) : '', body: h(React.Fragment, null, pic ? h(K.Pic, { src: pic, className: 'ex-post-pic' }) : null, h('p', { className: 'ex-quote ex-post' }, p.body || ''),
        by ? h(K.Lines, { rows: [{ key: 'by', face: { name: by.title, photo: by.photo, colour: K.colourOf(by) }, title: by.title, sub: by.what, go: () => open('l:' + by.key) }] }) : null) };
    }
    if (k === 'mine') {
      const pics = L.roomPics(x.rows, x.all, x.now);
      const rooms = L.ROOMS.filter((r) => x.kept.off.indexOf(r.id) !== -1 || reasonsIn(x, r).length > 0);
      return { title: W.mine.title, why: W.mine.why, body: h(React.Fragment, null,
        page.topics && page.topics.length ? h(K.Lines, { rows: page.topics.map((t): Line => ({ key: t.id, icon: t.icon, title: W.topics[t.id], ...sw(t.id) })) }) : null,
        h(K.Head, { title: W.mine.need, sub: W.mine.first, link: W.mine.pick, go: () => open('look') }),
        h(K.Lines, { rows: rooms.map((r): Line => ({ key: r.id, pic: pics[r.id] || undefined, icon: r.icon as IconName, title: r.title, sub: r.sub, ...sw(r.id) })) })) };
    }
    if (k === 'look') {
      return { title: W.look.title, why: W.look.why.join(' '), body: h(React.Fragment, null, L.ROOMS.map((r) => h(React.Fragment, { key: r.id }, h(K.Head, { title: r.title, tight: true }),
        h(K.Pills, { label: r.title, wrap: true, list: r.reasons.map((o): Chip => ({ id: o.id, label: o.title, on: x.kept.look.indexOf(o.id) !== -1, go: () => look(o.id) })) }))), h(K.Btn, { words: W.look.done, go: close })) };
    }
    if (k === 'eye') {
      const e = eye || x.kept.eye;
      const set = (v: Partial<Eye>) => () => setEye({ ...e, ...v });
      const said = a ? [a] : e.words;
      const what: Chip[] = said.map((w): Chip => ({ id: 'w:' + w, label: w, on: e.words.indexOf(w) !== -1, go: set({ words: e.words.indexOf(w) === -1 ? e.words.concat(w) : e.words.filter((o) => o !== w) }) }))
        .concat(L.REASONS.filter((r) => !!r.reason.fits && !r.reason.wide).map(({ reason }): Chip => ({ id: reason.id, label: reason.title, on: e.what === reason.id, go: set({ what: e.what === reason.id ? '' : reason.id }) })));
      const saveIt = () => { const any = !!e.what || e.words.length > 0; x.keep({ eye: e }); close(); app.toast(any ? W.eye.kept : W.dropped, 'gold'); };
      return { title: W.eye.title, why: W.eye.why, body: h(React.Fragment, null, h(K.Pills, { label: W.eye.what, list: what }),
        h(K.Head, { title: W.eye.when, tight: true }), h(K.Pills, { label: W.eye.when, wrap: true, list: L.WHENS.map((v): Chip => ({ id: v, label: W.when[v], on: e.when === v, go: set({ when: v }) })) }),
        h(K.Head, { title: W.eye.far, tight: true }), h(K.Pills, { label: W.eye.far, wrap: true, list: L.FARS.map((v): Chip => ({ id: v, label: W.far[v], on: e.far === v, go: set({ far: v }) })) }),
        h(K.Btn, { words: W.eye.keep, go: saveIt })) };
    }
    if (k === 'city') {
      const pick = (name: string) => () => { x.setCity(name); close(); };
      return { title: W.cityTitle, body: h(K.Lines, { rows: x.cities.map((c): Line => ({ key: c, icon: 'pin', title: c, tag: x.city === c ? W.now : undefined, go: pick(c) })).concat([{ key: 'all', icon: 'pin', title: W.allSA, tag: x.whole ? W.now : undefined, go: pick('') }]) }) };
    }
    if (k === 'cal') return { title: L.monthOf(x.now).name, why: W.plans(plansLeft(x)), body: h(Calendar, { x, line }) };
    if (k === 'svc') {
      const g = x.services.find((s) => s.id === a);
      return g ? { title: g.name, why: W.svcWhy, body: h(K.Lines, { rows: g.list.map((s): Line => ({ key: s.id, face: { name: s.name, photo: s.photo, colour: 'var(--ex-build)' }, title: s.name, sub: [s.headline, s.areaName].filter(Boolean).join(', '),
        go: () => (app.realUser || !window.CC_AUTH ? open('write:' + s.id) : app.toast(W.msg.signIn, 'gold', { label: W.msg.signInGo, onClick: app.showSignIn })) })) }) } : null;
    }
    return null;
  };
  const v = top ? view() : null;
  const gone = !!top && !v;
  useEffect(() => { if (gone) back(); }, [gone, back]);       // what it was about is no longer listed
  sheets.node = h(React.Fragment, null, h(K.Levels, { n: stack.length, back }), v ? h(K.Sheet, { id: top, title: v.title, why: v.why, photo: v.photo, of: v.of, stacked: stack.length > 1, onBack: back, onClose: close, children: v.body }) : null, question.dialog);
  return sheets;
}

const postDay = (p: PostIn) => { const at = Date.parse(p.createdAt || p.date || ''); return Number.isFinite(at) ? window.MapV2Time.dateLine(at).split(' \u00b7 ')[0] : ''; };
/** What a room can really show today: a reason with nothing behind it is not offered. */
const reasonsIn = (x: Explore, room: Room) => room.reasons.filter((o) => (o.services ? x.services.length > 0 : L.reasonRows(o, x.rows, x.all, x.now).length > 0 || watchFor(x, o).length > 0));
const watchFor = (x: Explore, o: Reason) => (o.fits ? x.watch.filter((m) => { const r = x.find('contributor:' + m.owner); return !!r && !!o.fits && o.fits(r); }) : []);
const businesses = (x: Explore) => L.nearest(L.once(x.rows.filter(L.isBusiness)));
const whereName = (id: WhereId): string => window.MapV2Strings.explore.tiles[id];
/** Businesses, and the other places people go out to: what there is to choose (`pills`), what is chosen, and what it holds. */
function outings(x: Explore, chosen: WhereId | '') {
  const all = businesses(x);
  const out = L.whereTo(x.rows);
  const pills: (WhereId | '')[] = (all.length ? [''] as (WhereId | '')[] : []).concat(out.map((w) => w.id));
  const id = pills.indexOf(chosen) !== -1 ? chosen : pills[0] || '';
  return { pills, id, rows: id ? (out.find((w) => w.id === id) || { rows: [] }).rows : all };
}
const plans = (x: Explore) => L.soonest(x.all.filter((r) => r.type === 'event' && x.app.connected.has(r.id)));
const plansLeft = (x: Explore) => { const m = L.monthOf(x.now); return plans(x).filter((r) => L.dayIn(r.start, m.key) >= m.today).length; };
/** This month, with the days somebody connected to in gold, and those plans under it. */
function Calendar({ x, line }: { x: Explore; line: (r: Row) => Line }) {
  const m = L.monthOf(x.now);
  const mine = plans(x);
  const days = new Set(mine.map((r) => L.dayIn(r.start, m.key)));
  return h(React.Fragment, null, h('div', { className: 'ex-cal' }, W.weekdays.map((d) => h('small', { key: d }, d)), m.lead ? h('span', { style: { gridColumn: 'span ' + m.lead }, 'aria-hidden': 'true' }) : null,
    Array.from({ length: m.days }, (_, i) => i + 1).map((d) => h('span', { key: d, 'data-plan': days.has(d) ? '' : undefined, 'data-past': d < m.today ? '' : undefined, 'aria-label': days.has(d) ? W.planned(String(d)) : undefined }, d))),
  mine.length ? h(K.Lines, { rows: mine.map(line) }) : null);
}

export const ExploreSheets = { useExplore, useSheets, answersTo, reasonsIn, watchFor, businesses, outings, whereName, spotOf, runs, sendersFor, hostedBy, withHosts, postLine, actsOf, factsOf };
window.ExploreSheets = ExploreSheets;
