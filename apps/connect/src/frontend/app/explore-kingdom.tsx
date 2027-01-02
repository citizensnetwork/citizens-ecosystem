// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Find it in the Kingdom (founder, 2026-12-28; migration 233)
//  ------------------------------------------------------------------
//  Explore's search once more, further down the page, and it works both ways. What answers grows out of the bar: cards, rooms,
//  services and lists, and the needs of others that say the same words, for whoever can help. What nobody has listed yet can be
//  asked for in public, and the asks have a card of their own under the bar. Outside this block they are called Kingdom Needs.
//
//    KingdomFind   the bar with what comes out of it, and the asks: a bubble, that opens into a round strip, that opens into a
//                  rounded square with one ask in full (his pick of three, "Bubble, strip, square")
//    KingdomAsk    the few words an ask is made of. Also the sheet behind "Ask for it" in the search at the top of the page
//    KingdomParts  the tray and what is in it, for the map's search (map-search.tsx): one set of answers, drawn once
//
//  Nothing here is a sample: no asks, no bubble. An ask shows a first name (or the organisation's) and an area, never an address,
//  and closes by itself. The database is the wall (RLS): names and dates are written there, and only its owner or an admin closes one.
//  "I can help" is an ordinary message. Loaded with Explore (later.tsx, group 'find'). Words: MapV2Strings.ex.kingdom. Styles: explore.css, "kd".
// ════════════════════════════════════════════════════════════════════
import type { Row, RoomId } from './explore-lib';
import type { Line, IconName } from './explore-kit';
import type { Answers, Explore, Sheets } from './explore-sheets';

const h = React.createElement;
const { useState, useEffect, useLayoutEffect, useRef, useCallback } = React;
const L = window.ExploreLib;
const K = window.ExploreKit;
const A = window.ExploreSheets;
const W = L.W;
const S = W.kingdom;

const WHAT = [3, 60]; // characters an ask takes (asks, migration 233)
const MORE = 200;
const READ = 60; // asks read at once, the newest first
const CARDS = 8; // cards side by side
const FEW = 3; // lines before "See more"
const LIMIT = '54000'; // the database's "that is enough for now"
const CONTACT = /\S+@\S+\.\S+|(?:\+?\d[\s().-]?){9,}/; // an email address or a phone number: answers come in messages instead

// ── the asks ──────────────────────────────────────────────────────
interface Spot {
  name: string;
  centroid_lat: number | null;
  centroid_lng: number | null;
}
interface Ask {
  id: string;
  contributor_id: string | null;
  what: string;
  more: string | null;
  author_name: string;
  closes_at: string;
  created_by?: string;
  area: Spot | null;
}
interface AreaRow {
  id: string;
  name: string;
  level: string;
}

/** Whoever shows the asks reads them again when one is posted or closed. `fresh`: the one just posted. */
const readers = new Set<(fresh: string) => void>();
const changed = (fresh = '') => readers.forEach((read) => read(fresh));

function useAsks(x: Explore) {
  const me = x.app.realUser ? x.app.realUser.id : '';
  const [list, setList] = useState<Ask[]>([]);
  const [fresh, setFresh] = useState('');
  const read = useCallback(
    async (posted: string) => {
      const sb = window.CC_SUPABASE;
      if (!sb) return;
      // a guest may not know who posted an ask, only the name that stands on it
      const { data, error } = await sb
        .from('asks')
        .select('id, contributor_id, what, more, author_name, closes_at, area:service_areas(name, centroid_lat, centroid_lng)' + (me ? ', created_by' : ''))
        .eq('status', 'open')
        .gt('closes_at', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(READ);
      if (error) return; // what is there stays
      setList((data as unknown as Ask[]) || []);
      setFresh(posted);
    },
    [me],
  );
  useEffect(() => {
    readers.add(read);
    read('').catch(() => {});
    return () => {
      readers.delete(read);
    };
  }, [read]);
  const Loc = window.CCLocation;
  const city = Loc.CITIES.find((c) => c.name === x.city);
  const near = (a: Ask) => !city || !a.area || a.area.centroid_lat === null || a.area.centroid_lng === null || Loc.cityScope({ lat: a.area.centroid_lat, lng: a.area.centroid_lng }, city, Loc.CITY_RADIUS_KM) !== 'out';
  return { asks: list.filter(near), fresh };
}
const whereOf = (a: Ask) => (a.area ? a.area.name : S.anywhere);
/** The icon of the words it is about (search_words); a helping hand when it is about something else. */
const iconOf = (x: Explore, a: Ask): IconName => {
  const f = L.familiesOf(x.families, a.what).find((o) => Object.prototype.hasOwnProperty.call(K.IC, o.icon));
  return f ? (f.icon as IconName) : 'help';
};

// ── asking ────────────────────────────────────────────────────────
interface Words {
  what: string;
  more: string;
  area: string;
  as: string;
}

/** The city Explore is at and its suburbs, or every place while it is at the whole country. */
function useAreas(city: string) {
  const [areas, setAreas] = useState<{ list: AreaRow[]; home: string }>({ list: [], home: '' });
  useEffect(() => {
    let on = true;
    (async () => {
      const all: { areas: AreaRow[] } = await window.CCServing.fetchAreas('');
      const home = all.areas.find((a) => a.level === 'place' && a.name === city);
      const inside: { areas: AreaRow[] } = home ? await window.CCServing.fetchAreas('?parent=' + encodeURIComponent(home.id)) : { areas: [] };
      if (on) setAreas({ list: home ? [home].concat(inside.areas) : all.areas.filter((a) => a.level === 'place'), home: home ? home.id : '' });
    })().catch(() => {});
    return () => {
      on = false;
    };
  }, [city]);
  return areas;
}

function KingdomAsk({ x, first, done }: { x: Explore; first: string; done: () => void }) {
  const { app } = x;
  const [f, setF, forget] = window.useKept('ask:' + first, { what: first, more: '', area: '-', as: '' } as Words);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const areas = useAreas(x.city);
  const set = (v: Partial<Words>) => {
    setNote('');
    setF({ ...f, ...v });
  };
  const area = f.area === '-' ? areas.home : f.area; // '-': not chosen yet, so the city itself
  const senders = A.sendersFor(app, { id: '', name: '', photo: '', isOrg: false });
  const who = senders.find((p) => p.id === f.as) || senders[0];
  const tidy = (t: string) => t.replace(/\s+/g, ' ').trim();
  const post = async () => {
    if (!app.realUser) {
      app.toast(S.signIn, 'gold', { label: W.msg.signInGo, onClick: app.showSignIn });
      return;
    }
    const what = tidy(f.what);
    const more = tidy(f.more);
    if (what.length < WHAT[0]) {
      setNote(S.short);
      return;
    }
    if (CONTACT.test(what + ' ' + more)) {
      setNote(S.noEmails);
      return;
    }
    setBusy(true);
    const { data, error } = await window.CC_SUPABASE.from('asks')
      .insert({ created_by: app.realUser.id, contributor_id: who.id || null, what, more: more || null, area_id: area || null })
      .select('id')
      .single();
    setBusy(false);
    if (error || !data) {
      setNote(error && error.code === LIMIT ? S.limit : S.failed);
      return;
    }
    forget();
    app.toast(S.posted, 'gold');
    changed(String(data.id));
    done();
  };
  const field = (label: string, hint: string, value: string, max: number, type: (v: string) => void) =>
    h('label', { className: 'ex-field' }, label, h('input', { type: 'text', placeholder: hint, value, maxLength: max, onChange: (e: React.ChangeEvent<HTMLInputElement>) => type(e.target.value) }));
  return h(
    'div',
    { className: 'kd-ask' },
    field(S.what, S.whatHint, f.what, WHAT[1], (what) => set({ what })),
    field(S.say, S.sayHint, f.more, MORE, (more) => set({ more })),
    h(
      'label',
      { className: 'ex-pill kd-where' },
      h(K.Ico, { n: 'pin', s: 17 }),
      h('span', { 'data-mv2': 'sr' }, S.where),
      h(
        'select',
        { value: area, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => set({ area: e.target.value }) },
        areas.list.map((a) => h('option', { key: a.id, value: a.id }, a.name)),
        h('option', { value: '' }, S.anywhere),
      ),
      h(K.Ico, { n: 'down', s: 16 }),
    ),
    note ? h('p', { role: 'alert', className: 'ex-note' }, note) : null,
    h(K.Send, { who, list: senders, pick: (as) => set({ as }), go: post, busy, say: S.send }),
  );
}

// ── what comes out of the bar ─────────────────────────────────────

/** Its own height, in px, so that the tray can grow and shrink to it. */
function useHeight(open: boolean) {
  const inside = useRef<HTMLDivElement>(null);
  const [px, setPx] = useState(0);
  useLayoutEffect(() => {
    const el = inside.current;
    if (!open || !el) {
      setPx(0);
      return undefined;
    }
    const measure = () => setPx(el.offsetHeight);
    measure();
    if (!window.ResizeObserver) return undefined;
    const watch = new window.ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [open]);
  return { inside, px };
}

function Cards({ x, s, rows }: { x: Explore; s: Sheets; rows: Row[] }) {
  return rows.length
    ? h(
        K.Side,
        { className: 'kd-cards' },
        rows.map((r) => h(K.NearCard, { key: r.key, row: r, stat: L.stat(r, x.now), sub: K.cardSub(r, !!x.from && x.from.mine), go: () => s.open('l:' + r.key) })),
      )
    : null;
}
/** The answers: what has a photo as cards, everything else as lines. */
function Results({ x, s, a, needs, need, room }: { x: Explore; s: Sheets; a: Answers; needs: Ask[]; need: (id: string) => void; room: (id: RoomId, reason: string) => void }) {
  const [all, setAll] = useState(false);
  const split = (rows: Row[]) => {
    const cards = rows.filter((r) => !!r.photo).slice(0, CARDS);
    return { cards, rest: rows.filter((r) => cards.indexOf(r) === -1) };
  };
  const rooms = (list: Answers['starts']) => list.map((r): Line => ({ key: r.reason.id, icon: r.room.icon as IconName, title: r.reason.title, sub: r.room.title, go: () => room(r.room.id, r.reason.id) }));
  const found = split(a.rows);
  const close = split(a.close.rows);
  const lines = found.rest.map(s.line).concat(
    a.services.map((g): Line => ({ key: g.id, icon: g.icon, title: g.name, sub: W.servicesWhy, go: () => s.open('svc:' + g.id) })),
    a.posts.map((p): Line => ({ key: p.id, icon: 'horn', title: p.title || '', sub: (x.find('contributor:' + p.contributorId) || { title: '' }).title, go: () => window.CitizensPosts.open(p) })),
    rooms(a.starts),
  );
  const nearby = close.rest.map(s.line).concat(rooms(a.close.starts));
  const shown = (list: Line[]) => (all ? list : list.slice(0, FEW));
  const hidden = lines.length + nearby.length - shown(lines).length - shown(nearby).length;
  const isClose = close.cards.length + nearby.length > 0;
  return h(
    React.Fragment,
    null,
    h(Cards, { x, s, rows: found.cards }),
    a.watch.length ? h(K.Media, { list: a.watch }) : null,
    lines.length ? h(K.Lines, { rows: shown(lines) }) : null,
    isClose ? h('h3', { className: 'kd-close' }, S.close) : null,
    isClose ? h(Cards, { x, s, rows: close.cards }) : null,
    nearby.length ? h(K.Lines, { rows: shown(nearby) }) : null,
    needs.length ? h('h3', { className: 'kd-close' }, S.people) : null,
    needs.length ? h(K.Lines, { rows: needs.slice(0, FEW).map((n): Line => ({ key: n.id, icon: iconOf(x, n), title: n.what, sub: whereOf(n), go: () => need(n.id) })) }) : null,
    hidden > 0 ? h('button', { type: 'button', className: 'ex-link kd-more', onClick: () => setAll(true) }, S.more(hidden)) : null,
  );
}

// ── the asks: bubble, strip, square ───────────────────────────────
const SHAPES = ['bubble', 'strip', 'square'] as const; // each is one Back further in than the one before
type Shape = (typeof SHAPES)[number];

function One({ x, s, ask, after }: { x: Explore; s: Sheets; ask: Ask; after: () => void }) {
  const { app } = x;
  const [busy, setBusy] = useState(false);
  const mine = !!app.realUser && ask.created_by === app.realUser.id;
  const close = async (status: 'answered' | 'closed') => {
    setBusy(true);
    const { error } = await window.CC_SUPABASE.from('asks').update({ status }).eq('id', ask.id);
    setBusy(false);
    if (error) {
      app.toast(S.notSaved, 'red');
      return;
    }
    app.toast(status === 'answered' ? S.thanks : S.gone, 'gold');
    changed();
    after();
  };
  const help = () => s.offer({ id: ask.contributor_id || ask.created_by || '', name: ask.author_name, photo: '', isOrg: !!ask.contributor_id }, ask.what);
  const Report = window.CCReport && window.CCReport.Action;
  const down = h('button', { type: 'button', className: 'kd-quiet', disabled: busy, onClick: () => close('closed') }, S.down);
  return h(
    'div',
    { className: 'kd-one', 'data-ask': ask.id },
    h('h3', null, ask.what),
    ask.more ? h('p', null, ask.more) : null,
    h('small', null, [mine ? S.yours : ask.author_name, whereOf(ask), S.until(new Date(ask.closes_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' }))].join(', ')),
    h('button', { type: 'button', className: 'ex-btn', disabled: busy, onClick: mine ? () => close('answered') : help }, mine ? S.found : S.help),
    mine
      ? down
      : h(
          'div',
          { className: 'kd-foot' },
          Report ? h('div', { 'data-mv2': 'report-compact' }, h(Report, { targetType: 'ask', targetId: ask.id, ownerId: ask.created_by || '', variant: 'sheet', strings: window.MapV2Strings.report })) : null,
          app.isAdmin ? down : null,
        ),
  );
}

/** `picked`: the one chosen in the search above, open from the start. */
function Asks({ x, s, asks, fresh, picked }: { x: Explore; s: Sheets; asks: Ask[]; fresh: string; picked: string }) {
  const [shape, setShape] = useState<Shape>(picked ? 'square' : 'bubble');
  const [at, setAt] = useState(picked);
  const box = useRef<HTMLDivElement>(null);
  const moved = useRef(!!picked);
  const ask = asks.find((a) => a.id === at) || asks[0];
  const { inside, px } = useHeight(shape === 'square');
  const to = (next: Shape, id?: string) => {
    moved.current = true;
    if (id) setAt(id);
    setShape(next);
  };
  const back = () => to(shape === 'square' ? 'strip' : 'bubble');
  // the keyboard goes where the shape went: the bubble, the first in the strip, or the ask that is open
  useEffect(() => {
    if (!moved.current || !box.current) return;
    moved.current = false;
    const el = box.current.querySelector<HTMLElement>(shape === 'square' ? "[aria-current='true']" : shape === 'strip' ? '.kd-chip' : '.kd-bubble');
    if (el) el.focus({ preventScroll: true });
  }, [shape]);
  const shrink = h('button', { type: 'button', className: 'ex-rd kd-minus', 'aria-label': S.shrink, onClick: back }, h(K.Ico, { n: 'minus', s: 18 }));
  return h(
    'div',
    { className: 'kd-asks', 'data-shape': shape, ref: box },
    h(K.Levels, { n: SHAPES.indexOf(shape), back }),
    h(
      'div',
      { className: 'kd-shape', style: shape === 'square' && px ? { height: px } : undefined },
      shape === 'bubble' ? h('button', { type: 'button', className: 'kd-bubble', 'aria-expanded': false, 'aria-label': S.open(asks.length), onClick: () => to('strip') }, h(K.Ico, { n: 'help', s: 30 })) : null,
      shape === 'strip'
        ? h(
            'div',
            { className: 'kd-strip', role: 'group', 'aria-label': S.people },
            h(
              K.Side,
              null,
              asks.map((a) =>
                h(
                  'button',
                  { key: a.id, type: 'button', className: 'kd-chip', onClick: () => to('square', a.id) },
                  h('span', { className: 'kd-round' }, h(K.Ico, { n: iconOf(x, a), s: 20 })),
                  h('span', { className: 'ex-t' }, h('b', null, a.what), h('small', null, whereOf(a))),
                ),
              ),
            ),
            shrink,
          )
        : null,
      shape === 'square'
        ? h(
            'div',
            { className: 'kd-square', ref: inside },
            h(
              'div',
              { className: 'kd-top' },
              h(
                K.Side,
                { role: 'group', 'aria-label': S.people },
                asks.map((a) =>
                  h(
                    'button',
                    { key: a.id, type: 'button', className: 'kd-round', 'aria-label': S.of(a.what, whereOf(a)), 'aria-current': a === ask ? 'true' : undefined, onClick: () => setAt(a.id) },
                    h(K.Ico, { n: iconOf(x, a), s: 20 }),
                  ),
                ),
              ),
              shrink,
            ),
            h(One, {
              key: ask.id,
              x,
              s,
              ask,
              after: () => {
                setAt('');
                to('strip');
              },
            }),
          )
        : null,
    ),
    shape === 'bubble' ? h('span', { key: fresh, className: 'ex-n kd-n', 'aria-hidden': 'true', 'data-fresh': fresh ? '' : undefined }, asks.length) : null,
    shape === 'bubble'
      ? h('button', { type: 'button', className: 'kd-beside', tabIndex: -1, 'aria-hidden': 'true', onClick: () => to('strip') }, h('b', null, S.people), h('small', null, S.of(asks[0].what, whereOf(asks[0]))))
      : null,
  );
}

// ── what is in the tray ───────────────────────────────────────────
interface InTray {
  x: Explore;
  s: Sheets;
  a: Answers;
  said: string;
  asks: Ask[];
  asking: boolean;
  setAsking: (on: boolean) => void;
  done: () => void; // an ask is up
  need: (id: string) => void;
  room: (id: RoomId, reason: string) => void;
  top?: React.ReactNode; // the map's tags
}
/** The answers and a way to ask for what isn't there, or the few words of that ask. */
function Tray({ x, s, a, said, asks, asking, setAsking, done, need, room, top }: InTray) {
  if (asking) return h(React.Fragment, null, h(K.Note, null, S.askWhy), h(KingdomAsk, { x, first: said, done }));
  return h(
    React.Fragment,
    null,
    top,
    a.none ? h('div', { className: 'kd-none' }, h('h3', null, S.none(said)), h(K.Note, null, S.noneWhy), h(K.Btn, { words: S.ask, go: () => setAsking(true) })) : null,
    h(Results, { key: said, x, s, a, room, need, needs: a.words.length ? asks.filter((n) => L.hits(a.words, n.what + ' ' + (n.more || ''))) : [] }),
    a.none ? null : h('div', { className: 'kd-not' }, h('span', null, S.notIt), h('button', { type: 'button', className: 'ex-link', onClick: () => setAsking(true) }, S.ask)),
  );
}

// ── the section ───────────────────────────────────────────────────
let left = ''; // what was typed, still there after a look at a listing

function KingdomFind({ x, s, room }: { x: Explore; s: Sheets; room: (id: RoomId, reason: string) => void }) {
  const [q, setQ] = useState(left);
  const [asking, setAsking] = useState(false);
  const [picked, setPicked] = useState({ id: '', n: 0 });
  const { asks, fresh } = useAsks(x);
  useEffect(() => {
    left = q;
  }, [q]);
  // a new ask falls into the bubble, whatever was open
  useEffect(() => {
    if (fresh) setPicked((p) => ({ id: '', n: p.n + 1 }));
  }, [fresh]);
  const said = q.replace(/\s+/g, ' ').trim().slice(0, WHAT[1]);
  const a = A.answersTo(x, said);
  const open = a.words.length > 0;
  const { inside, px } = useHeight(open);
  const clear = () => {
    setQ('');
    setAsking(false);
  };
  const tray = h(Tray, {
    x,
    s,
    a,
    said,
    asks,
    asking,
    setAsking,
    done: clear,
    room,
    need: (id) => {
      clear();
      setPicked({ id, n: picked.n + 1 });
    },
  });
  return h(
    'section',
    { className: 'ex-card ex-open kd', 'data-card': 'kingdom', 'aria-label': S.title },
    h(K.Levels, { n: open ? (asking ? 2 : 1) : 0, back: () => (asking ? setAsking(false) : clear()) }),
    h(K.Head, { title: S.title }),
    h(
      'div',
      { className: 'kd-find', 'data-open': open ? '' : undefined },
      h(
        'label',
        { className: 'kd-bar' },
        h('span', { className: 'kd-go' }, h(K.Ico, { n: 'search', s: 19, w: 2.2 })),
        h('input', {
          type: 'search',
          'aria-label': S.label,
          placeholder: S.hint,
          value: q,
          maxLength: WHAT[1],
          enterKeyHint: 'search',
          autoComplete: 'off',
          onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
            setAsking(false);
            setQ(e.target.value);
          },
        }),
        q ? h('button', { type: 'button', className: 'ex-rd', 'data-quiet': '', 'aria-label': S.clear, onClick: clear }, h(K.Ico, { n: 'x', s: 18 })) : null,
      ),
      h('div', { className: 'kd-tray', style: { height: px } }, open ? h('div', { className: 'kd-in', ref: inside, role: 'region', 'aria-label': S.results }, tray) : null),
    ),
    asks.length ? h(Asks, { key: picked.n, x, s, asks, fresh, picked: picked.id }) : null,
  );
}

window.KingdomFind = KingdomFind;
const KingdomParts = { Tray, One, useAsks, useHeight, longest: WHAT[1] };
window.KingdomAsk = KingdomAsk;
window.KingdomParts = KingdomParts;
export { KingdomFind, KingdomAsk, KingdomParts };
