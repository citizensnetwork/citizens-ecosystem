// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Do (/do): one sentence to start something, and everything there is to do
//  (founder's drawing "Do: one sentence to start something", 2026-12-26; its blocks, 2026-12-27)
//  ------------------------------------------------------------------
//    the sentence            Let's pray / this Saturday / in Hatfield. A press on a word changes it; the button opens the new event
//                            (create.tsx) with the name, the kind, the day and the spot the sentence already said
//    This week's Let's      the activities Connect encourages this week, each with "I'm in"; a press opens its room (lets-room.tsx)
//    Already happening       public upcoming Let's gatherings (the same published-and-public rule as the map). Not drawn when there are none
//    the blocks              what Do holds, each with how it works: Let's (lets.tsx), Kingdom Projects (projects.tsx), and under
//                            "Planning something bigger" an event of any kind and the people who offer help with one (services.tsx).
//                            A new one is a row in Together or Bigger and its words in MapV2Strings.lets.blocks
//    Projects needing hands  the polls people can still join. The section stays without any: it is where the first one is suggested
//
//  Nothing here is a sample. Pieces: do-kit.tsx. Styles: assets/connect-shell.css, "Do". Text: MapV2Strings.lets.
// ════════════════════════════════════════════════════════════════════
import type { Spot } from './lets-lib';
import type { Block, Store } from './do-kit';

const h = React.createElement;
const { useState, useMemo } = React;
const K = window.DoKit;
const R = window.LetsRooms;
const S = () => window.MapV2Strings.lets;
const useApp = (): Store => window.useApp();
const NEAR_AREA_KM = 6;      // a suburb's middle this close is the suburb they are in
const SHOWN = 3;             // gatherings and polls here; the rest are on their own pages

// ── the sentence ──────────────────────────────────────────────────

type Slot = 'what' | 'when' | 'where';
interface Said { what?: string; when?: string; where?: string }

function Sentence({ here }: { here: Spot | null }) {
  const app = useApp();
  const W = S();
  const L = window.LETS;
  const { city, suburbs } = K.useAreas();
  const [said, setSaid] = window.useKept('do:sentence', {} as Said);      // still there after signing in, or a look at the map
  const [open, setOpen] = useState<Slot | ''>('');
  const whens = useMemo(() => L.whenChoices(new Date()), []);   // eslint-disable-line react-hooks/exhaustive-deps
  const wheres = useMemo(() => L.whereChoices(city, suburbs, L.areaAt(suburbs, here, NEAR_AREA_KM)), [city, suburbs, here]);   // eslint-disable-line react-hooks/exhaustive-deps
  const starters = Object.keys(W.what);
  const what = starters.find((id) => id === said.what) || starters[0];
  const when = whens.find((c) => c.id === said.when) || whens[0];
  const where = wheres.find((c) => c.id === said.where) || wheres[0];
  const words = {
    what: starters.map((id) => ({ id, word: W.what[id] })),
    when: whens.map((c) => ({ id: c.id, word: W.when[c.id] })),
    where: wheres.map((c) => ({ id: c.id, word: c.area ? W.inArea(c.area.name) : W.where[c.id] })),
  };
  const now = { what, when: when.id, where: where.id };
  const wordOf = (slot: Slot) => (words[slot].find((x) => x.id === now[slot]) || { word: '' }).word;
  const start = () => {
    if (!app.authed) { app.showSignIn(); return; }
    app.openCreate('event', null, L.presetOf(what, W.named(wordOf('what'), wordOf('where')), when, where));
  };
  const slots: Slot[] = ['what', 'when', 'where'];
  return h('section', { 'data-mv2': 'do-say', 'aria-labelledby': 'do-lets' },
    h('div', { 'data-mv2': 'do-words' },
      h('h1', { id: 'do-lets' }, W.title),
      slots.map((slot) => h('button', {
        key: slot, type: 'button', 'data-slot': slot, 'aria-haspopup': 'dialog', 'aria-label': W.change(wordOf(slot)), onClick: () => setOpen(slot),
      }, wordOf(slot)))),
    h('div', { 'data-mv2': 'do-say-foot' }, h('button', { type: 'button', 'data-mv2': 'do-go', onClick: start }, W.go), h('p', null, W.press)),
    open ? h(K.Sheet, { title: W.ask[open], onClose: () => setOpen('') },
      h('div', { 'data-mv2': 'do-chips', role: 'group', 'aria-label': W.choose }, words[open].map((x) => h('button', {
        key: x.id, type: 'button', 'data-mv2': 'do-pill', 'data-choice': x.id, 'aria-pressed': x.id === now[open] ? 'true' : 'false',
        onClick: () => { setSaid(Object.assign({}, said, { [open]: x.id })); setOpen(''); },
      }, x.word)))) : null);
}

// ── what is on, what there is to do, and who looks for people ─────

function ThisWeek() {
  const app = useApp();
  const W = S();
  const week = R.useRooms();
  const rooms = week.rooms.filter((r) => r.activity.source === 'connect');
  if (!rooms.length) return null;
  return h('section', { 'aria-labelledby': 'do-week', 'data-mv2': 'do-part', 'data-part': 'week' },
    h(K.Head, { id: 'do-week', title: W.week, sub: W.weekSub, link: W.viewAll, onLink: () => app.go('lets') }), h(R.Rows, { rooms, week, label: W.week }));
}

function Happening({ here }: { here: Spot | null }) {
  const app = useApp();
  const W = S();
  const { list, failed, again } = K.useGatherings();
  if (!list.length && !failed) return null;
  return h('section', { 'aria-labelledby': 'do-happening', 'data-mv2': 'do-part', 'data-part': 'happening' },
    list.length ? h(K.Head, { id: 'do-happening', title: W.happening, sub: W.happeningSub, link: W.viewAll, onLink: () => app.go('lets') })
      : h(K.Head, { id: 'do-happening', title: W.happening, link: W.retry, onLink: again }),
    list.length ? h('ul', { 'data-mv2': 'do-cards' }, window.LETS.oncePerSeries(list).slice(0, SHOWN).map((e) => h(K.GatheringCard, { key: e.id, e, here }))) : h('p', { role: 'alert', 'data-mv2': 'do-note' }, W.error));
}

function Together({ suggest }: { suggest: () => void }) {
  const app = useApp();
  const W = S();
  const list: Block[] = [
    { id: 'lets', icon: 'PartyPopper', colour: 'clay', open: () => app.go('lets') },
    { id: 'projects', title: window.WORLD.t('screen.ideas.title'), icon: 'Hammer', colour: 'green', open: () => app.go('community'), quick: suggest },
  ];
  return h('section', { 'aria-labelledby': 'do-together', 'data-mv2': 'do-part', 'data-part': 'together' },
    h(K.Head, { id: 'do-together', title: W.together, sub: W.togetherSub }), h(K.Blocks, { list }));
}

function Needs({ suggest }: { suggest: () => void }) {
  const app = useApp();
  const W = S();
  const list = (app.ideas || []).filter((i) => i.status === 'voting');
  return h('section', { 'aria-labelledby': 'do-needs', 'data-mv2': 'do-part', 'data-part': 'needs' },
    h(K.Head, { id: 'do-needs', title: W.needs, sub: W.needsSub, link: W.viewAll, onLink: () => app.go('community') }),
    list.length ? h('div', { 'data-mv2': 'do-needs' }, list.slice(0, SHOWN).map((need) => h(K.NeedCard, { key: need.id, need }))) : null,
    h('div', { 'data-mv2': 'do-lines' }, h(K.Line, { hook: 'projects', icon: 'Check', title: W.became, sub: W.becameSub(window.WORLD.term('ideaProject', 'Many')), onClick: () => app.go('community', { tab: 'process' }) })),
    h('button', { type: 'button', 'data-mv2': 'do-link', 'data-centre': '', onClick: suggest }, W.suggestOne));
}

function Bigger({ here }: { here: Spot | null }) {
  const app = useApp();
  const W = S();
  const [help, setHelp] = useState(false);
  const list: Block[] = [{ id: 'event', icon: 'CalendarDays', colour: 'violet', open: () => { if (app.authed) app.openCreate('event'); else app.showSignIn(); } }];
  if (window.CCServices) list.push({ id: 'help', icon: 'Speaker', colour: 'blue', open: () => setHelp(true) });
  return h('section', { 'aria-labelledby': 'do-bigger', 'data-mv2': 'do-part', 'data-part': 'bigger' },
    h(K.Head, { id: 'do-bigger', title: W.bigger }), h(K.Blocks, { list }),
    help ? h(window.CCServices.Finder, { onClose: () => setHelp(false), near: here, start: '' }) : null);
}

function Page() {
  const app = useApp();
  const here = K.useHere();
  const [asking, setAsking] = useState(false);
  const suggest = () => { if (app.authed) setAsking(true); else app.showSignIn(); };
  return h('div', { 'data-screen': 'do', 'data-mv2': 'do' },
    h('div', { 'data-mv2': 'do-scroll', id: 'main-scroll' },
      h(Sentence, { here }),
      h('div', { 'data-mv2': 'do-under' }, h(ThisWeek), h(Happening, { here }), h(Together, { suggest }), h(Needs, { suggest }), h(Bigger, { here }))),
    asking ? h(K.Suggest, { onClose: () => setAsking(false) }) : null);
}

window.DoPage = Page;
export { Page };
