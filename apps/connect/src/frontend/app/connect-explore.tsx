// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Explore, the whole page (founder's drawing, approved 2026-12-26)
//  ------------------------------------------------------------------
//  Explore has two sizes. The pull-up over the map (explore-near) is "a quick select and scroll glimpse"; this page digs deeper.
//
//  The page, top to bottom: the search, the Moments (explore-moments.tsx), what popped up, What do you need? (six rooms, as bubbles), What's on, Artists, Watch and
//  listen, Business, More that's new (more bubbles, and Choose), Join in, Learn something, Find it in the Kingdom, Worth a visit, More from Citizens. A
//  bubble pressed opens as a card in the page; the minus on a card makes it a bubble again.
//
//  "Can it please only be there if we have anything listed for it. Nothing must ever be hard coded or made up." (founder, 2026-12-26):
//  every section, bubble, filter and day comes from explore-lib, worked out from real listings, and one with nothing in it is not
//  drawn. News desks, encouragement, drops, needs and offers, work, paid mentions and good news wait for a place to be kept.
//
//  The order inside a section is nearest or soonest first, or a fair daily turn (fairTurn), never size or age (VISION.md: the small
//  are honoured). What somebody looks for, looks out for or switches off stays on their own device.
//
//  Also here, for the map and the shell: the swipe helpers, the right-edge handle and the picture of the map (MapSnapshot).
//  Parts: explore-kit. Sheets: explore-sheets. Words: MapV2Strings.ex. Styles: assets/explore.css.
// ════════════════════════════════════════════════════════════════════
import type { ReactElement } from 'react';
import type { Row, Reason, Room, RoomId, TopicId } from './explore-lib';
import type { Bubble, Chip, IconName, Line, Pop } from './explore-kit';
import type { Explore } from './explore-sheets';

const h = React.createElement;
const { useState, useEffect, useRef } = React;

/** A fair, daily order: the same listing never keeps the front because of its name, size or age. */
function fairTurn(id, day: number) {
  let x = (2166136261 ^ (Number(day) | 0)) >>> 0;
  const s = String(id);
  for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; }
  return x;
}

// ── the page ────────────────────────────────────────────────────────
/**
 * The page on a computer: two sections beside each other, and the ones that are one long row across the whole page. When an odd number
 * stand between two of those, the first of them takes the whole width too, so nothing stands beside a hole.
 */
const ACROSS = ['top', 'watch', 'series'];
interface Cell { key: string; wide: boolean; card: ReactElement }
function cellsOf(cards: ReactElement[]): Cell[] {
  const cells = cards.map((card) => ({ key: String(card.key), wide: ACROSS.indexOf(String(card.key)) !== -1, card }));
  let run: Cell[] = [];
  const close = () => { if (run.length % 2) run[0].wide = true; run = []; };
  cells.forEach((c) => { if (c.wide) close(); else run.push(c); });
  close();
  return cells;
}
const DAY = 86400000;
const POPS = 3;                                     // of each kind of card at the top
const FEW = 5;                                      // lines in a section before it would be a list
const ROOM_COLOUR: Record<RoomId, string> = {
  belong: 'var(--grp-culture)', grow: 'var(--grp-learn)', express: 'var(--grp-worship)', rest: 'var(--ex-rest)', build: 'var(--ex-build)', wander: 'var(--ex-wander)',
};
const TOPIC: Record<TopicId, { icon: IconName; colour: string }> = {
  artists: { icon: 'music', colour: 'var(--grp-worship)' }, biz: { icon: 'store', colour: 'var(--ex-brown)' }, fresh: { icon: 'pin', colour: 'var(--grp-serve)' },
};
const TOPICS: TopicId[] = ['artists', 'biz', 'fresh'];

/** What is open on the page, kept while the app is: coming back from a listing finds it as it was left. */
interface Open { rooms: RoomId[]; home: TopicId[]; up: TopicId[]; why: Partial<Record<RoomId, string>>; day: number; q: string; scroll: number }
let left: Open = { rooms: [], home: ['artists', 'biz'], up: [], why: {}, day: 0, q: '', scroll: 0 };

type Sheets = ReturnType<typeof window.ExploreSheets.useSheets>;

/** One room, opened: its reasons, and for the chosen one what is on, whom to meet and what to watch. */
function RoomCard({ x, s, room, pic, why, pick, shrink }: { x: Explore; s: Sheets; room: Room; pic: string; why: string; pick: (id: string) => void; shrink: () => void }) {
  const L = window.ExploreLib;
  const K = window.ExploreKit;
  const W = L.W;
  const reasons = window.ExploreSheets.reasonsIn(x, room);
  const on: Reason = reasons.find((r) => r.id === why) || reasons[0];
  const found = L.reasonRows(on, x.rows, x.all, x.now);
  const events = L.soonest(L.once(found.filter((r) => r.type === 'event')));
  const rest = L.nearest(L.once(found.filter((r) => r.type !== 'event')));
  const watch = window.ExploreSheets.watchFor(x, on);
  const looking = x.kept.look.indexOf(on.id) !== -1;
  const open = (r: Row) => s.open('l:' + r.key);
  return h(K.Card, { id: room.id, title: room.title, photo: pic, icon: room.icon as IconName, wash: 'color-mix(in srgb, ' + ROOM_COLOUR[room.id] + ' 17%, transparent)', shrink },
    h(K.Pills, { label: W.brings, list: reasons.map((r): Chip => ({ id: r.id, label: r.title, on: r.id === on.id, go: () => pick(r.id) })) }),
    h(K.Note, null, on.note),
    on.services === 'kinds' ? h(K.Lines, { rows: x.services.map((g): Line => ({ key: g.id, icon: g.icon, title: g.name, sub: W.seeWho, go: () => s.open('svc:' + g.id) })) }) : null,
    on.services === 'people' ? h(React.Fragment, null, h(K.Head, { title: W.people }), h(K.Lines, { rows: x.services.flatMap((g) => g.list).slice(0, FEW).map((p): Line => ({
      key: p.id, face: { name: p.name, photo: p.photo, colour: 'var(--ex-build)' }, title: p.name, sub: [p.headline, p.areaName].filter(Boolean).join(', '), go: () => s.open('svc:' + (x.services.find((g) => g.list.indexOf(p) !== -1) || x.services[0]).id) })) })) : null,
    events.length ? h(React.Fragment, null, h(K.Head, { title: W.goTo, dates: true }), h(K.Dates, { rows: events, open })) : null,
    rest.length ? h(React.Fragment, null, h(K.Head, { title: room.id === 'rest' ? W.sit : W.meet }), h(K.Lines, { rows: rest.slice(0, FEW).map(s.line) })) : null,
    watch.length ? h(React.Fragment, null, h(K.Head, { title: W.watch }), h(K.Media, { list: watch })) : null,
    on.services ? null : h(K.Spot, { title: W.missing, text: W.missingWhy, words: looking ? W.lookingFor : W.lookFor, quiet: looking,
      go: () => { x.keep({ look: looking ? x.kept.look.filter((o) => o !== on.id) : x.kept.look.concat(on.id) }); x.app.toast(looking ? W.dropped : W.added, 'gold'); } }));
}

/** "What do you need?" as bubbles, what somebody is looking for first. `opened` rooms are cards now, so they are not bubbles. */
function roomBubbles(x: Explore, opened: RoomId[], open: (id: RoomId) => void) {
  const L = window.ExploreLib;
  const W = L.W;
  const pics = L.roomPics(x.rows, x.all, x.now);
  const wanted = (r: Room) => r.reasons.some((o) => x.kept.look.indexOf(o.id) !== -1);
  const rooms = L.ROOMS.filter((r) => x.kept.off.indexOf(r.id) === -1 && window.ExploreSheets.reasonsIn(x, r).length > 0);
  const list = rooms.filter(wanted).concat(rooms.filter((r) => !wanted(r))).filter((r) => opened.indexOf(r.id) === -1)
    .map((r): Bubble => ({ id: r.id, label: r.title, say: W.openRoom(r.title, r.sub), pic: pics[r.id], icon: r.icon as IconName, colour: ROOM_COLOUR[r.id], go: () => open(r.id) }));
  return { rooms, pics, list };
}

/** Businesses and the other places people go out to: what kind, a field to find one, and all of them sideways, nearest first. */
function Outings({ x, s, shrink }: { x: Explore; s: Sheets; shrink?: () => void }) {
  const L = window.ExploreLib;
  const K = window.ExploreKit;
  const W = L.W;
  const about = window.ExploreSheets;
  const out = about.outings(x, s.where);
  const found = L.findIn(out.rows, s.fb);
  const name = out.id ? about.whereName(out.id) : '';
  return h(K.Card, { id: 'biz', title: W.topics.biz, icon: 'store', gold: true, shrink },
    h(K.Pills, { label: W.biz.kinds, list: out.pills.map((p) => ({ id: p || 'all', label: p ? about.whereName(p) : W.biz.all, on: out.id === p, go: () => { s.setWhere(p); s.setFb(''); } })) }),
    h(K.Find, { label: name ? W.biz.findWhere(name) : W.biz.find, hint: name ? W.biz.findWhere(name) : W.biz.find, value: s.fb, type: s.setFb }),
    found.length ? h(K.Cols, { key: out.id + '|' + s.fb, rows: found, sub: (r) => (r.type === 'event' ? L.under(r, x.now) : [r.what, Number.isFinite(r.km) ? W.km(L.kmText(r.km)) : r.where].filter(Boolean).join(', ')), open: (r) => s.open('l:' + r.key) }) : h(K.Note, null, name ? W.biz.noneWhere : W.biz.none),
    h(K.Btn, { words: name ? W.biz.seeWhere(name, out.rows.length) : W.biz.see(out.rows.length), quiet: true, go: () => s.open('biz') }));
}

/** What answers the words in the search field, kind by kind. Nothing found: ask for it in public, or Explore keeps looking. */
function Found({ x, s, q, room }: { x: Explore; s: Sheets; q: string; room: (id: RoomId, reason: string) => void }) {
  const K = window.ExploreKit;
  const W = window.ExploreLib.W;
  const a = window.ExploreSheets.answersTo(x, q);
  const shelf = window.CCSeries.useShelf('');
  if (!a.words.length) return null;
  // courses, playlists and recordings that say it, or whose organisation or kind does
  const learns = shelf.cards.filter((c) => window.ExploreLib.hits(a.words, [c.title, c.about, c.who, c.by, (shelf.kinds.find((k) => k.key === c.kind) || { plural: '' }).plural].join(' ')));
  const none = a.none && !learns.length;
  const said = q.trim().slice(0, 60);
  const rooms = (list: typeof a.starts) => h(K.Pills, { label: W.startRooms, wrap: true, list: list.map((r): Chip => ({ id: r.reason.id, label: r.reason.title, go: () => room(r.room.id, r.reason.id) })) });
  return h(React.Fragment, null,
    none ? h(React.Fragment, null, h(K.Head, { title: W.none }), h(K.Note, null, W.kingdom.noneWhy), h(K.Btn, { words: W.kingdom.ask, go: () => s.open('ask:' + said) }), h(K.Btn, { words: W.noneGo, quiet: true, go: () => s.open('eye:' + said) })) : null,
    a.starts.length ? h(React.Fragment, null, h(K.Head, { title: W.start }), rooms(a.starts)) : null,
    a.rows.length ? h(React.Fragment, null, h(K.Head, { title: W.found }), h(K.Lines, { rows: a.rows.map(s.line) })) : null,
    learns.length ? h(React.Fragment, null, h(K.Head, { title: W.learn }), h(window.CCSeries.Spot<object>, { name: 'SeriesLearn', when: true, props: { cards: learns, kinds: shelf.kinds } })) : null,
    a.watch.length ? h(React.Fragment, null, h(K.Head, { title: W.watch }), h(K.Media, { list: a.watch })) : null,
    a.posts.length ? h(React.Fragment, null, h(K.Head, { title: W.updates }), h(K.Lines, { rows: a.posts.map((p): Line => ({ key: p.id, icon: 'horn', title: p.title || '', sub: (x.find('contributor:' + p.contributorId) || { title: '' }).title, go: () => s.open('post:' + p.id) })) })) : null,
    a.services.length ? h(React.Fragment, null, h(K.Head, { title: W.services }), h(K.Lines, { rows: a.services.map((g): Line => ({ key: g.id, icon: g.icon, title: g.name, sub: W.servicesWhy, go: () => s.open('svc:' + g.id) })) })) : null,
    a.close.rows.length || a.close.starts.length ? h(React.Fragment, null, h(K.Head, { title: W.kingdom.close }), a.close.starts.length ? rooms(a.close.starts) : null, a.close.rows.length ? h(K.Lines, { rows: a.close.rows.map(s.line) }) : null) : null,
    none ? null : h(K.Head, { title: W.kingdom.notIt, link: W.kingdom.ask, go: () => s.open('ask:' + said) }));
}

/** "Find it in the Kingdom": its script is fetched when Explore opens (later.tsx, group 'find'), and nothing stands there until it is here. */
function Kingdom(props: { x: Explore; s: Sheets; room: (id: RoomId, reason: string) => void }) {
  const [here, setHere] = useState(!!window.KingdomFind);
  useEffect(() => {
    let on = true;
    if (!here) window.CCLater.load('find').then(() => { if (on) setHere(!!window.KingdomFind); }, () => {});
    return () => { on = false; };
  }, [here]);
  return here ? h(window.KingdomFind, props) : null;
}

function Page() {
  const L = window.ExploreLib;
  const K = window.ExploreKit;
  const W = L.W;
  const x = window.ExploreSheets.useExplore();
  const { app, now, rows, kept } = x;
  const [at, setAt] = useState(left);
  const set = (v: Partial<Open>) => setAt((was) => ({ ...was, ...v }));
  const root = useRef<HTMLDivElement>(null);
  const press = useRef(null);
  useEffect(() => { left = { ...at, scroll: left.scroll }; }, [at]);
  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    el.scrollTop = left.scroll;
    const keep = () => { left.scroll = el.scrollTop; };
    el.addEventListener('scroll', keep, { passive: true });
    return () => el.removeEventListener('scroll', keep);
  }, []);

  const off = (id: string) => kept.off.indexOf(id) !== -1;
  const openRoom = (id: RoomId, reason?: string) => {
    s.close();
    set({ q: '', rooms: [id].concat(at.rooms.filter((r) => r !== id)), why: reason ? { ...at.why, [id]: reason } : at.why });
    window.requestAnimationFrame(() => {
      const card = root.current && root.current.querySelector("[data-card='" + id + "']");
      if (card) card.scrollIntoView({ block: 'start', behavior: window.MapV2.prefersReducedMotion() ? 'auto' : 'smooth' });
    });
  };
  const artists = L.artistItems(rows, app.newsPosts, now);
  const fresh = L.newHere(L.once(rows), now);
  const about = window.ExploreSheets;
  const biz = Array.from(new Set(about.businesses(x).concat(L.whereTo(rows).flatMap((w) => w.rows))));
  const count: Record<TopicId, number> = { artists: artists.length, biz: biz.length, fresh: fresh.length };
  const topics = TOPICS.filter((t) => count[t] > 0 || off(t));
  const s = window.ExploreSheets.useSheets(x, {
    room: openRoom, topics: topics.map((id) => ({ id, icon: TOPIC[id].icon })),
    showOnMap: (r) => window.ExploreNear.showOnMap(app, r.key),
  });
  const open = (r: Row) => s.open('l:' + r.key);
  const asking = !!at.q.trim();
  window.useBackGuard(asking && !s.top, () => set({ q: '' }));

  // ── each topic, as a card ──
  const shrink = (t: TopicId) => () => set({ home: at.home.filter((o) => o !== t), up: at.up.filter((o) => o !== t) });
  const topic = (t: TopicId) => {
    if (t === 'artists') {
      const first = artists[0];
      const pic = (first.post && window.UI.safeUrl(first.post.image)) || first.row.photo;
      return h(K.Cover, { key: t, id: t, title: W.topics.artists, head: (first.post && first.post.title) || first.row.title, sub: first.post ? first.row.title : [first.row.what, first.row.where].filter(Boolean).join(', '), pic, colour: K.colourOf(first.row), open: () => s.open('artists'), shrink: shrink(t) });
    }
    if (t === 'fresh') {
      return h(K.Card, { key: t, id: t, title: W.topics.fresh, icon: 'pin', wash: 'color-mix(in srgb, var(--grp-serve) 15%, transparent)', shrink: shrink(t) },
        h(K.Faces, { rows: fresh, open }), h(K.Note, null, x.city ? W.freshWhy(x.city) : W.freshWide));
    }
    return h(Outings, { key: t, x, s, shrink: shrink(t) });
  };
  const live = (t: TopicId) => count[t] > 0 && !off(t);
  const home = (t: TopicId) => (live(t) && at.home.indexOf(t) !== -1 ? topic(t) : null);

  // ── the bubbles ──
  const { rooms, pics, list: needs } = roomBubbles(x, at.rooms, (id) => set({ rooms: [id].concat(at.rooms.filter((o) => o !== id)) }));
  const more = TOPICS.filter((t) => live(t) && at.home.indexOf(t) === -1 && at.up.indexOf(t) === -1)
    .map((t): Bubble => ({ id: t, label: W.topics[t], say: W.openTopic(W.topics[t], count[t]), n: count[t], icon: TOPIC[t].icon, colour: TOPIC[t].colour, go: () => set({ up: [t].concat(at.up) }) }));

  // ── what popped up: what they asked for, then what is new this week, in a fair turn ──
  const day = Math.floor(now / DAY);
  const asked = L.once(L.lookOuts(kept.eye, rows, now)).slice(0, POPS);
  const isNew = L.fair(L.once(rows).filter((r) => !!r.photo && r.born > 0 && now - r.born < 7 * DAY && asked.indexOf(r) === -1), day).slice(0, POPS);
  const pop = (why: string) => (r: Row): Pop => ({ row: r, why, sub: r.type === 'event' ? [L.whenLine(r.start), r.where].filter(Boolean).join(' in ') : [r.what, r.where].filter(Boolean).join(' in ') });
  const pops = asked.map(pop(W.asked)).concat(isNew.map(pop(W.newWeek)));

  const days = L.daysOf(L.once(rows), now);
  const chosen = days.find((d) => d.at === at.day) || days[0];
  const joins = L.meetsAgain(rows);
  const learn = L.learning(L.once(rows));
  const shelf = window.CCSeries.useShelf('');
  const visit = L.sites(L.once(rows), day);
  const glow = (pops[0] && pops[0].row.photo) || (rows.find((r) => !!r.photo) || { photo: '' }).photo;
  const lines = (list: Row[]) => h(K.Lines, { rows: list.slice(0, FEW).map(s.line) });

  const family = h(K.Open, { key: 'family', id: 'family' }, h(K.Head, { title: W.citizens }),
    h(K.Lines, { rows: [{ key: 'wear', icon: 'shirt', title: W.wear, sub: W.wearWhy, href: (window.CITIZENS.apps.find((a) => a.slug === 'wear') || { href: '' }).href }] }));
  // The end of the page, the very same quiet corner as Me's (founder, 2026-12-26): what somebody kept, and a word to the team.
  const quiet = h(K.Open, { key: 'quiet', id: 'quiet' }, h(window.QuietCorner.Corner, { onSaved: () => s.open('saved'), onSuggest: () => s.open('suggest') }));
  const kingdom = h(Kingdom, { key: 'kingdom', x, s, room: openRoom });
  const watch = x.watch.length ? h(K.Open, { key: 'watch', id: 'watch' }, h(K.Head, { title: W.watch, sub: W.watchWhy }), h(K.Media, { list: x.watch.slice(0, 12) })) : null;
  const desk = window.MapV2Explore.useDesk();
  const bubbles = more.length || kept.off.length ? h(K.Bubbles, { key: 'more', id: 'more', title: W.more, list: more, choose: () => s.open('mine') }) : null;
  const added = at.up.filter(live).map(topic);
  // courses, playlists and recordings (migration 240), and under them who teaches in person. Without any, the lines alone, further down
  const series = shelf.cards.length ? h(K.Open, { key: 'series', id: 'learn' }, h(K.Head, { title: W.learn }), h(window.CCSeries.Spot<object>, { name: 'SeriesLearn', when: true, props: { cards: shelf.cards, kinds: shelf.kinds } }), learn.length ? lines(learn) : null) : null;
  const lists = [
    joins.length ? h(K.Open, { key: 'join', id: 'join' }, h(K.Head, { title: W.join, sub: W.joinWhy }), lines(joins)) : null,
    learn.length && !series ? h(K.Open, { key: 'learn', id: 'learn' }, h(K.Head, { title: W.learn }), lines(learn)) : null,
  ];
  const sites = visit.length ? h(K.Open, { key: 'sites', id: 'sites' }, h(K.Head, { title: W.visit, sub: W.visitWhy }), h(K.Sites, { list: visit })) : null;
  const cards = !rows.length ? [
    x.loaded ? h(K.Open, { key: 'empty', id: 'empty' }, h(K.Spot, { title: x.city ? W.empty(x.city) : W.emptyAll, text: W.emptyWhy, words: W.emptyGo, quiet: true, go: () => app.go('do') })) : null,
    series,
    x.loaded ? kingdom : null,
    family,
    quiet,
  ] : [
    h(K.Open, { key: 'top', id: 'top' }, pops.length ? h(K.Pops, { list: pops, open, tell: () => s.open('eye') })
      : h(K.Spot, { title: W.tell, text: W.tellWhy, words: W.tellGo, quiet: true, go: () => s.open('eye') })),
    needs.length ? h(K.Bubbles, { key: 'needs', id: 'needs', title: W.need, list: needs }) : null,
    at.rooms.map((id) => rooms.find((r) => r.id === id)).map((r) => (r ? h(RoomCard, { key: r.id, x, s, room: r, pic: pics[r.id] || '', why: at.why[r.id] || '', pick: (id) => set({ why: { ...at.why, [r.id]: id } }), shrink: () => set({ rooms: at.rooms.filter((o) => o !== r.id) }) }) : null)),
    chosen ? h(K.Open, { key: 'days', id: 'days', days: true }, h(K.Head, { title: W.on, dates: true, link: W.allDates, go: () => s.open('cal') }), h(K.Days, { days, on: chosen.at, pick: (d) => set({ day: d }) }),
      h(K.Lines, { rows: chosen.rows.map((r) => ({ ...K.lineOf(r, L.under(r, now, true), () => open(r)), time: window.MapV2Time.clockTime(r.start) || '' })) })) : null,
    series,
    home('artists'),
    // on a computer a row across the page follows the two that stand beside each other, and the short ones stand together, as the lists do
    ...(desk ? [home('biz'), watch] : [watch, home('biz')]),
    ...(desk ? [bubbles, kingdom, added, ...lists, sites, family, quiet] : [bubbles, added, ...lists, kingdom, sites, family, quiet]),
  ];

  // A swipe (or flick) to the right puts Explore away and shows the map again (founder, 2026-11-26).
  const swipes = swipeHandlers(press, (dir: string) => { if (dir === 'right' && !s.top) slideAway(root.current, 'right', () => app.go('home', {})); }, SWIPE_IGNORE);
  return h(React.Fragment, null,
    h('div', { ref: root, className: 'ex ex-page', 'data-screen': 'explore', onFocus: K.seen, ...swipes },
      h('div', { className: 'ex-in' },
        rows.length && glow ? h('div', { className: 'ex-glow', 'aria-hidden': 'true' }, h(K.Pic, { src: glow, eager: true })) : null,
        h('div', { className: 'ex-top' },
          h('button', { type: 'button', className: 'ex-pill', 'data-city': x.city, onClick: () => s.open('city') }, h(K.Ico, { n: 'pin', s: 18 }), h('span', null, x.city || W.allSA))),
        h('h1', { className: 'ex-h1' }, W.title),
        h(K.Find, { label: W.search, hint: W.searchHint, value: at.q, type: (q) => set({ q }), big: true }),
        asking ? h(Found, { x, s, q: at.q, room: openRoom }) : h(React.Fragment, null, h(window.ExploreMoments.Row, { rows }), desk
          ? h('div', { className: 'ex-cards' }, cellsOf(cards.flat().filter(Boolean) as ReactElement[]).map((c) => h('div', { key: c.key, className: 'ex-cell', 'data-wide': c.wide ? '' : undefined }, c.card)))
          : h('div', { className: 'ex-cards' }, cards)))),
    h('div', { className: 'ex ex-melt', 'aria-hidden': 'true' }), s.node);
}

// ── swipes between the map and the screens beside it (founder, 2026-11-26) ─────────────────────
//  Explore sits to the map's right, Me to its left. A swipe or a quick flick moves between them: a long enough drag
//  (--xs-swipe, 52 px), or a shorter one that is fast (a flick). It must be mostly sideways, so a scroll never counts.
const FLICK_PX = 24;          // the least a flick travels
const FLICK_SPEED = 0.3;      // px per ms: faster than this, a short drag is a flick (the usual swipe-library value)
function swipePx() {
  const v = window.getComputedStyle ? parseFloat(window.getComputedStyle(document.documentElement).getPropertyValue('--xs-swipe')) : NaN;
  return Number.isFinite(v) && v > 0 ? v : 52;
}
/** Which way a press-and-release travelled: 'left', 'right' or '' (too short, too slow or not sideways enough). */
function swipeOf(start, end, distance: number) {
  if (!start || !end) return '';
  const dx = end.x - start.x;
  const dy = Math.abs(end.y - start.y);
  const ms = Math.max(1, (end.t || 0) - (start.t || 0));
  const ax = Math.abs(dx);
  if (ax <= dy * 1.3) return '';
  const far = ax >= (distance || 52);
  const flick = ax >= FLICK_PX && ax / ms >= FLICK_SPEED;
  if (!far && !flick) return '';
  return dx < 0 ? 'left' : 'right';
}
/**
 * Pointer handlers that call onSwipe(direction) for a swipe that starts outside `ignore` (a sideways row, a field).
 * `store` is a ref that keeps the press across re-renders.
 */
function swipeHandlers(store, onSwipe: Fn, ignore: string) {
  return {
    onPointerDown: (e) => {
      store.current = null;
      if (!e.isPrimary || e.button !== 0) return;
      if (ignore && e.target && e.target.closest && e.target.closest(ignore)) return;
      store.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
    },
    onPointerUp: (e) => {
      const s = store.current;
      store.current = null;
      if (!s || s.id !== e.pointerId) return;
      const dir = swipeOf(s, { x: e.clientX, y: e.clientY, t: e.timeStamp }, swipePx());
      if (dir) onSwipe(dir);
    },
    onPointerCancel: () => { store.current = null; },
  };
}
/** Slide a screen off toward `dir`, then run `done` (at once under reduced motion). */
function slideAway(el, dir: string, done: Fn) {
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!el || !el.animate || reduce) { done(); return; }
  const anim = el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(' + (dir === 'left' ? '-100%' : '100%') + ')' }],
    { duration: 220, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
  anim.onfinish = done;
  anim.oncancel = done;
}
// Sideways rows, fields and dialogs keep their own sideways drags.
const SWIPE_IGNORE = ".ex-hs, input, textarea, select, dialog, [data-hscroll], .photo-carousel, [data-mv2='hrow']";


// ── the nav as a second way round the screens (founder, 2026-12-22) ─────────────────────
//  The map's side arrows are hidden: Explore is a second tap of Explore in the nav (the first raises the map's pull-up,
//  with no time limit between the two), and a sideways swipe on the nav (or just above it) turns to the screen beside:
//  Me, the map and Explore, round in a ring. The arrows' code stays: one
//  switch, window.CC_EDGE_ARROWS = true, brings them back (the specs of the arrows themselves set it).
const edgeArrowsOn = () => window.CC_EDGE_ARROWS === true;
const NAV_RING = ['me', 'map', 'explore'];
/** The nav item a swipe turns to: a swipe left brings the screen on the right in (the map's Explore side). */
function navNext(current: string, dir: string) {
  const at = NAV_RING.indexOf(current);
  if (at === -1 || (dir !== 'left' && dir !== 'right')) return '';
  return NAV_RING[(at + (dir === 'left' ? 1 : NAV_RING.length - 1)) % NAV_RING.length];
}
/** 'left', 'right' or '' for a press-and-release, at the screens' own swipe distance. */
const swipeDir = (start, end) => swipeOf(start, end, swipePx());

// ── an edge of the map: a pill that pulls the screen on that side in ─────────────────────
//  side 'right' pulls Explore in with a swipe left; side 'left' pulls Me in with a swipe right. A tap, Enter or Space
//  opens it too; a drag the other way does nothing.
const EDGE = { right: 'Open Explore', rightHint: 'Swipe left or tap to open Explore', left: 'Open Me', leftHint: 'Swipe right or tap to open Me' };
function EdgeHandle({ onOpen, side }: { onOpen: Fn; side: string }) {
  const left = side === 'left';
  const dragged = useRef(false);
  const start = useRef(null);
  return h('button', {
    type: 'button', 'data-mv2': 'xs-edge', 'data-side': left ? 'left' : 'right',
    'aria-label': left ? EDGE.left : EDGE.right, title: left ? EDGE.leftHint : EDGE.rightHint,
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (!e.isPrimary || e.button !== 0) return;
      dragged.current = false;
      start.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* not capturable */ }
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      const s = start.current;
      start.current = null;
      if (!s || s.id !== e.pointerId) return;
      dragged.current = Math.abs(e.clientX - s.x) > 10 || Math.abs(e.clientY - s.y) > 10;
      if (swipeOf(s, { x: e.clientX, y: e.clientY, t: e.timeStamp }, swipePx()) === (left ? 'right' : 'left')) onOpen();
    },
    onPointerCancel: () => { start.current = null; },
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => { if (e.detail === 0 || !dragged.current) onOpen(); dragged.current = false; },
  }, h('span', null, h(window.Icon, { name: left ? 'ChevronRight' : 'ChevronLeft', size: 16, 'aria-hidden': 'true' })));
}

// ── the map behind Explore and Me: one small snapshot, stretched (the cheap blur) ─────────────────────
//  A live CSS blur re-renders on every frame something moves behind it, which a phone feels. Instead the map is drawn
//  ONCE into a canvas a tenth of its size and shown stretched to the screen: the browser's smooth scaling blurs it for
//  free, and the live map (hidden behind it) stops drawing. The copy is taken inside MapLibre's own render, while its
//  picture is still in the buffer. With no map yet it waits for the map to settle; if a copy fails nothing is shown.
const SNAP_SCALE = 0.1;
function snapshotOf(canvas, scale: number) {
  try {
    const w = Math.max(1, Math.round(canvas.width * scale));
    const hh = Math.max(1, Math.round(canvas.height * scale));
    const c = document.createElement('canvas');
    c.width = w; c.height = hh;
    const ctx = c.getContext('2d');
    if (!ctx) return '';
    // a map with no background layer leaves transparent pixels, which a JPEG would turn black: paint the map's own
    // base colour under it first
    const base = window.getComputedStyle ? window.getComputedStyle(document.documentElement).getPropertyValue('--map-base').trim() : '';
    ctx.fillStyle = base || '#f9f9f6';
    ctx.fillRect(0, 0, w, hh);
    ctx.drawImage(canvas, 0, 0, w, hh);
    return c.toDataURL('image/jpeg', 0.7);
  } catch (e) {
    return '';
  }
}
function MapSnapshot() {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    let map = null;
    let waitAt = null;
    const take = () => {
      const m = window.__ccMap;
      if (!m || !m.getCanvas) return;
      m.once('render', () => {
        const url = snapshotOf(m.getCanvas(), SNAP_SCALE);
        if (live && url) setSrc(url);
      });
      m.triggerRepaint();
    };
    const begin = () => {
      map = window.__ccMap;
      if (!map) { waitAt = window.setTimeout(begin, 300); return; }
      if (map.loaded && map.loaded()) take();
      else map.once('idle', take);
    };
    begin();
    return () => { live = false; if (waitAt) window.clearTimeout(waitAt); };
  }, []);
  return src ? h('img', { 'data-mv2': 'map-snap', src, alt: '', 'aria-hidden': 'true', decoding: 'async' }) : null;
}

export const ConnectExplore = { Page, RoomCard, roomBubbles, Outings, EdgeHandle, edgeArrowsOn, navNext, swipeDir, MapSnapshot, swipeOf, swipeHandlers, slideAway, SWIPE_IGNORE, fairTurn };
window.ConnectExplore = ConnectExplore;
