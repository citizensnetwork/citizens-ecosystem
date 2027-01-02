// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — one listing, the same wherever it opens (founder, 2026-12-27)
//  ------------------------------------------------------------------
//  "Bring them to operating and looking the same": Explore's sheet and the pull-up of a pin on the map draw this one body. In order:
//
//    1. its cover photo fading into the card, its name and its own words on it (ExploreKit.Hero; founder, 2026-12-28, "Fade")
//    2. its buttons, side by side: what most people press first, then the two its Contributor chose, then the rest, sideways, in the order
//       they were given (migration 237)
//    3. a Contributor or a place: the photos and the connected accounts, each account with its own icon (ListingPullUp.Rows); how long it is
//       open, a message or its full page, and who runs it; what is coming up there, and everything else its owner added (ListingPullUp.More)
//    4. an event: its day, then its parts in the order its organiser gave them (ListingPullUp.EventParts), and its full page at the very end
//       (founder, 2026-12-29: "socials and full page to come absolute last")
//    6. "Connecting the Kingdom", and under it what else there is around it: nine lists, in the founder's order. Each one is there only
//       when something is listed for it
//
//  On the map "around it" is measured from the listing itself; in Explore it is the chosen city.
//
//    Body      all of the above
//    Preview   the pull-up in the page editor: the listing alone (studio.tsx)
//
//  What belongs in a list is decided in explore-lib, how it looks in explore-kit. Words: MapV2Strings.ex. Public: window.ExploreListing.
// ════════════════════════════════════════════════════════════════════
import type { Row, Kind, RoomId, Point, EventIn, PlaceIn, PersonIn } from './explore-lib';
import type { Act, Line, HeroTop } from './explore-kit';
import type { Explore, Sheets } from './explore-sheets';

const h = React.createElement;
const { useState, useEffect } = React;
const L = window.ExploreLib;
const K = window.ExploreKit;
const W = L.W;
const NEWS = 4;                       // posts and community projects shown before the page that has them all

// ── its buttons ─────────────────────────────────────────────────────
/** One of the app's own buttons (listing-actions.tsx), as Explore draws it. */
interface Made { key: string; icon: string; label: string; on?: boolean; href?: string; dialog?: boolean; onClick?: (from: HTMLElement) => void }
// Explore's own first four, by the name the portal has for them; a message has its own wide button below
const NAMED: Record<string, string> = { follow: 'connect', connect: 'connect', consider: 'consider', save: 'save', directions: 'directions', map: 'directions', share: 'share' };
/** The parts of a listing that can stand first in it. */
const FIRST_ROWS = ['gallery', 'events', 'socials', 'posts'];
/** What was chosen for the buttons: the main two, and the ones after them once somebody put those in order (migration 237). */
interface Chosen { main: string[] | null; rest: string[] | null }
/**
 * The first four as the drawing has them, unless the main two were chosen: those stand right after the first. Once the rest have an order of their
 * own, that is all there is. A message is left out unless it is a main one, because it has a wide button below.
 */
function inOrder(first: Act[], made: { chosen: Made[]; rest: Made[] } | null, chose: Chosen): Act[] {
  if (!made) return first;
  const known = new Map(first.map((a) => [NAMED[a.id], a]));
  const all = made.chosen.concat(made.rest);
  const act = (m: Made): Act => known.get(m.key) || { id: m.key, label: m.label, glyph: m.icon, on: m.on, href: m.href, dialog: m.dialog, go: m.onClick };
  const named = (k: string): Act[] => { const m = all.find((x) => x.key === k); const a = m ? act(m) : known.get(k); return a ? [a] : []; };
  const main = chose.main || chose.rest ? first.filter((a) => NAMED[a.id] === 'connect').concat((chose.main || made.chosen.map((m) => m.key)).flatMap(named)) : [];
  const rest = chose.rest ? chose.rest.filter((k) => k !== 'message').flatMap(named) : first.concat(all.filter((m) => m.key !== 'message').map(act));
  const list = main.concat(rest);
  return list.filter((a, i) => list.findIndex((o) => o.id === a.id) === i);
}

// ── who serves this place online ────────────────────────────────────
interface Online { id: string; name: string; category?: string; logoUrl?: string; avatarUrl?: string; presence?: string }
let areas: Promise<unknown> | null = null;
const served = new Map<string, Promise<Online[]>>();
/** The city a spot lies in is worked out on this device, so no position is sent (as the map's globe does). */
async function onlineAt(spot: Point): Promise<Online[]> {
  const Sv = window.CCServing;
  if (!areas) areas = Sv.fetchAreas('').then((r) => { if (!r.ok) areas = null; return r.ok ? Sv.buildIndex(r.areas) : null; });
  const area = Sv.areaInView(await areas, spot.lat, spot.lng, Sv.AREA_ZOOM.place) as string | null;
  if (!area) return [];
  const was = served.get(area);
  if (was) return was;
  const asked = Sv.fetchServing(area).then((r: { ok: boolean; main?: Online[]; also?: Online[] }) => {
    if (!r.ok) served.delete(area);
    return (r.main || []).concat(r.also || []).filter((o) => o.presence === 'online');
  });
  served.set(area, asked);
  return asked;
}
function useOnline(spot: Point | null) {
  const [list, setList] = useState<Online[]>([]);
  const lat = spot ? spot.lat : NaN;
  const lng = spot ? spot.lng : NaN;
  useEffect(() => {
    let here = true;
    setList([]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && window.CCServing && window.MapV2.onlineGlobe) onlineAt({ lat, lng }).then((l) => { if (here) setList(l); }).catch(() => {});
    return () => { here = false; };
  }, [lat, lng]);
  return list;
}

// ── what else there is ──────────────────────────────────────────────
interface Idea { id: string; title: string; votes?: number; status?: string }
/** The nine lists under a listing, in the founder's order (2026-12-27). `all`: the way to the whole Explore page, from the map. */
function Below({ x, r, s, all }: { x: Explore; r: Row; s: Sheets; all?: () => void }) {
  const X = window.ConnectExplore;
  const about = window.ExploreSheets;
  const { app, now, rows } = x;
  const [room, setRoom] = useState<RoomId | ''>('');
  const [why, setWhy] = useState('');
  const spot = about.spotOf(x, r) || x.from;
  const online = useOnline(spot).filter((o) => o.id !== r.id && o.id !== r.ownerId);
  const open = (o: Row) => s.open('l:' + o.key);

  const like = L.like(r, rows).slice(0, L.BELOW);
  const started = new Set((window.LETS.upcomingLets(app.events) as EventIn[]).map((e) => 'event:' + e.id));
  const lets = L.soonest(rows.filter((o) => started.has(o.key) && o.key !== r.key)).slice(0, NEWS);
  const next = L.comingUp(r, rows.filter((o) => !started.has(o.key))).slice(0, L.BELOW);
  const needs = X.roomBubbles(x, room ? [room] : [], (id) => { setWhy(''); setRoom(id); });
  const opened = needs.rooms.find((o) => o.id === room);
  const out = about.outings(x, s.where);
  const fresh = L.newHere(L.once(rows), now).filter((o) => o.key !== r.key);
  const news = L.newsFrom(r, rows, app.newsPosts, now).slice(0, NEWS);
  const ideas = ((app as unknown as { ideas?: Idea[] }).ideas || []).filter((i) => i.status === 'voting').slice(0, NEWS);
  const watch = x.watch.filter((v) => v.owner !== r.id).slice(0, L.BELOW);

  const person = (o: Online): Line => {
    const cat = window.DATA.getCategory(o.category) as { name?: string } | null;
    const row = x.find('contributor:' + o.id);
    return { key: o.id, title: o.name, sub: cat ? cat.name : '', face: { name: o.name, photo: o.logoUrl || o.avatarUrl || '', colour: row ? K.colourOf(row) : 'var(--ex-brown)' },
      go: () => (row ? open(row) : app.go('profile', { id: o.id })) };
  };
  const idea = (i: Idea): Line => ({ key: 'idea:' + i.id, icon: 'heart', title: i.title, sub: W.below.votes(i.votes || 0), go: () => app.go('community') });

  const lists = [
    like.length ? h(K.Open, { key: 'like', id: 'like' }, h(K.Head, { title: W.below.like, tight: true }),
      h(K.Side, { className: 'ex-near-cards' }, like.map((o) => h(K.NearCard, { key: o.key, row: o, stat: L.stat(o, now), sub: K.cardSub(o, !!x.from && x.from.mine), go: () => open(o) })))) : null,
    next.length ? h(K.Open, { key: 'next', id: 'next' }, h(K.Head, { title: W.below.next, dates: true }), h(K.Dates, { rows: next, open })) : null,
    needs.list.length ? h(K.Bubbles, { key: 'needs', id: 'needs', title: W.need, list: needs.list }) : null,
    opened ? h(X.RoomCard, { key: opened.id, x, s, room: opened, pic: needs.pics[opened.id] || '', why, pick: setWhy, shrink: () => setRoom('') }) : null,
    out.rows.length ? h(X.Outings, { key: 'biz', x, s }) : null,
    fresh.length ? h(K.Open, { key: 'fresh', id: 'fresh' }, h(K.Head, { title: W.newWeek }), h(K.Faces, { rows: fresh, open })) : null,
    news.length ? h(K.Open, { key: 'news', id: 'news' }, h(K.Head, { title: W.below.news }), h(K.Lines, { rows: news.map((p) => about.postLine(x, p, () => s.open('post:' + p.id))) })) : null,
    online.length ? h(K.Open, { key: 'online', id: 'online' }, h(K.Head, { title: W.below.online }), h(K.Lines, { rows: online.slice(0, NEWS).map(person) })) : null,
    lets.length || ideas.length ? h(K.Open, { key: 'lets', id: 'lets' }, h(K.Head, { title: W.below.lets }), h(K.Lines, { rows: lets.map(s.line).concat(ideas.map(idea)) })) : null,
    watch.length ? h(K.Open, { key: 'watch', id: 'watch' }, h(K.Head, { title: W.watch }), h(K.Media, { list: watch })) : null,
  ].filter(Boolean);
  if (!lists.length && !all) return null;
  return h(React.Fragment, null,
    // a drawn line, not a separator for a screen reader: what follows has its own headings
    h('div', { 'data-mv2': 'slogan-rule', 'aria-hidden': 'true' }, h('span', { 'data-mv2': 'slogan-rule-line' }), h('span', { 'data-mv2': 'slogan-rule-text' }, window.MapV2Strings.sheet.slogan), h('span', { 'data-mv2': 'slogan-rule-line' })),
    h('div', { className: 'ex-below' }, lists, all ? h(K.Btn, { key: 'all', words: W.near.all, quiet: true, go: all }) : null));
}

// ── the listing ─────────────────────────────────────────────────────
interface BodyProps { x: Explore; r: Row; s: Sheets; onMap: boolean; top: HeroTop; onFull?: () => void; alone?: boolean }
/** `top`: what the place it is drawn in knows of its name. `onFull` gives the panel it is in its full height; `alone`: without what else there is. */
function Body({ x, r, s, onMap, top, onFull, alone }: BodyProps) {
  const about = window.ExploreSheets;
  const own = window.ListingPullUp.useOwn(r.id, r.type);
  const made = window.ListingActions.useActions({ type: r.type, item: own.item, owner: own.owner, display: own.display, waiting: own.waiting, page: !onMap });
  const part = own.display && own.display[r.type] ? own.display[r.type] : {};
  const chose: Chosen = { main: part.button && part.button.chosen ? part.button.show.slice(0, part.button.most || undefined) : null, rest: part.rest && part.rest.chosen ? part.rest.show : null };
  const first = about.actsOf(x, r, s.doors);
  const acts: Act[] = own.waiting ? first.map((a, i) => (i === 0 ? a : { ...a, wait: true })) : inOrder(first, made, chose);
  const said = about.factsOf(x, r, s.doors);
  const host = said.filter((f) => f.key === 'host');
  const facts = said.filter((f) => f.key !== 'host');
  const lines = facts.length ? h(K.Lines, { key: 'lines', rows: facts }) : null;
  const pics = window.ListingPullUp.usePhotos(own, r.type);
  const words = (own.item && (r.type === 'contributor' ? own.item.bio : own.item.description)) || '';
  const to = about.runs(x, r);
  const events = r.type === 'event' || !window.CCPortal.shows(own.display, r.type, 'section', 'events') ? [] : about.hostedBy(x, r);
  const full = () => s.doors.page(r);
  const here = events.length ? h('div', { className: 'ex-here', 'data-row-kind': 'events' }, h(K.Head, { title: (part.section && part.section.titles && part.section.titles.events) || W.here, dates: true }), h(K.Lines, { rows: events.map((e) => about.withHosts(x, r, e, s.line(e))) })) : null;
  // what is on comes before the photos for whoever put it first
  const order = window.CCPortal.chosenOrder(own.display, r.type);
  const early = !!order && order.keys.indexOf('events') !== -1 && order.keys.filter((k) => FIRST_ROWS.indexOf(k) !== -1)[0] === 'events';
  const brand = r.type !== 'event' && r.tone ? { 'data-brand': '', style: window.CCLook.colour(r.tone) } : {};
  const shelf = window.CCSeries.useShelf(r.type === 'contributor' && !own.preview ? r.id : null);
  const report = window.CCReport && !own.preview;
  const fullWords = r.type === 'event' ? W.fullEvent : W.full;
  // a message has its own wide button, unless they took it off the listing
  const writes = !!to && (!chose.rest || chose.rest.indexOf('message') !== -1);
  const page = writes ? h('div', { key: 'page', className: 'ex-pair', ...brand }, h(K.Btn, { words: W.message, go: () => s.write(r) }), h('button', { type: 'button', className: 'ex-pill', onClick: full }, fullWords)) : h(K.Btn, { key: 'page', words: fullWords, go: full });
  const runs = host.length ? h(K.Lines, { key: 'host', rows: host }) : null;
  const pick = (id: string, type: string) => s.open('l:' + type + ':' + id);
  const toPage = (tab?: string) => s.doors.page(r, tab);
  const parts = r.type === 'event' ? [lines, h(window.ListingPullUp.EventParts, { key: r.key, id: r.id, own, photos: pics.photos, covered: !!r.cover, ways: onMap, host: runs, onPhoto: pics.show, onPick: pick, onPage: toPage, onFull }), page] : [
    early ? here : null,
    h(window.ListingPullUp.Block, { key: 'first:' + r.key, own, type: r.type, part: 'first', photos: pics.photos, covered: !!r.cover, onPhoto: pics.show, onPick: pick }),
    lines, page, runs, early ? null : here,
    h(window.ListingPullUp.More, { key: r.key, id: r.id, type: r.type, says: ['next'].concat(L.stat(r, x.now) ? 'hours' : []), ways: onMap, onPick: pick, onPage: toPage }),
  ];
  return h(React.Fragment, null,
    h(K.Hero, { ...top, of: r, words, see: pics.photos.length ? { label: window.MapV2Strings.sheet.gallery.photoOf(1, pics.photos.length), go: (from) => pics.show(0, from) } : undefined }),
    h(K.Acts, { list: acts, own: r.type === 'event' ? undefined : r.tone }), h(window.CCSeries.Spot<object>, { key: 'series:' + r.key, name: 'SeriesShelf', when: shelf.cards.length > 0, props: { name: r.title, cards: shelf.cards, kinds: shelf.kinds } }), h(React.Fragment, null, ...parts),
    report ? h('div', { 'data-mv2': 'report-compact' }, h(window.CCReport.Action, {
      key: r.id, variant: 'sheet', targetType: r.type === 'contributor' ? 'user' : r.type, targetId: r.id, ownerId: r.type === 'contributor' ? r.id : r.ownerId, strings: window.MapV2Strings.report,
    })) : null,
    alone ? null : h(Below, { key: 'below:' + r.key, x, r, s, all: onMap ? () => x.app.go('explore') : undefined }),
    made ? h(window.ListingActions.Dialogs, { actions: made }) : null, pics.node);
}

/** The pull-up of a listing somebody is making, for the page editor. Nothing in it goes anywhere. */
function Preview({ type, item }: { type: Kind; item: EventIn & PlaceIn & PersonIn }) {
  const x = window.ExploreSheets.useExplore(null);
  const s = window.ExploreSheets.useSheets(x, { onMap: true });
  const r = L.rowFor(type, item, x.now, x.app.contributors, x.app.places);
  if (!r) return null;
  return h('div', { className: 'ex ex-pin', 'data-listing': r.key }, h('div', { className: 'ex-pin-in' }, h(Body, { x, r, s, onMap: true, alone: true, top: { id: 'preview-name', why: L.about(r, null, ''), still: true } })));
}

export const ExploreListing = { Body, Below, Preview, inOrder };
window.ExploreListing = ExploreListing;
