// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Let's (/lets): small plans anyone can start (founder, 2026-12-27)
//  ------------------------------------------------------------------
//    what it is      in a few words, how it works, and what is good to know before the first one
//    Start one       the eight that are always there (window.LETS). Each opens to say what it is, how to do it, which ones are on,
//                    and starts a new event with its name, kind, day and spot filled in
//    Every week      weekly ones, once each at their next date, with who is going and "I'm in"
//    Coming up       the ones that happen once
//
//  Gatherings are real, public and upcoming (GET /api/v1/events?lets=1). Pieces: do-kit.tsx. Styles: connect-shell.css, "Do".
// ════════════════════════════════════════════════════════════════════
import type { Store, Gathering } from './do-kit';

const h = React.createElement;
const { useState } = React;
const K = window.DoKit;
const S = () => window.MapV2Strings.lets;
const useApp = (): Store => window.useApp();
type Kind = keyof ReturnType<typeof S>['what'];

function KindSheet({ kind, on, onClose }: { kind: Kind; on: Gathering[]; onClose: () => void }) {
  const app = useApp();
  const W = S();
  const L = window.LETS;
  const { city } = K.useAreas();
  const words = W.kinds[kind];
  const whens = L.whenChoices(new Date());
  const where = L.whereChoices(city, [], null)[0];
  const start = (id: string) => {
    if (!app.authed) { onClose(); app.showSignIn(); return; }
    const when = whens.find((c) => c.id === id);
    if (!when) return;
    onClose();
    app.openCreate('event', null, L.presetOf(kind, W.named(W.what[kind], where.area ? W.inArea(where.area.name) : W.where[where.id]), when, where));
  };
  return h(K.Sheet, { title: W.kindTitle(W.what[kind]), why: words.line, onClose },
    h('div', { 'data-mv2': 'do-form' },
      h(K.Steps, { list: words.steps }),
      on.length ? h('div', { 'data-mv2': 'do-lines' }, on.map((e) => h(K.Line, { key: e.id, hook: e.id, icon: 'CalendarDays', title: e.title, sub: W.at(window.MapV2Time.dateLine(e.startsAt || e.date)), onClick: () => { onClose(); app.go('event', { id: e.id }); } }))) : null,
      h('button', { type: 'button', 'data-mv2': 'do-gold', onClick: () => start(whens[0].id) }, W.startOn(W.when[whens[0].id])),
      h('button', { type: 'button', 'data-mv2': 'do-link', 'data-centre': '', onClick: () => start('weekly') }, W.startWeekly)));
}

function Page() {
  const W = S();
  const P = W.page;
  const L = window.LETS;
  const here = K.useHere();
  const { list, failed, again } = K.useGatherings();
  const [kind, setKind] = useState<Kind | ''>('');
  const once = L.oncePerSeries(list);
  const weekly = once.filter((e) => e.weekly);
  const others = once.filter((e) => !e.weekly);
  const group = (id: string, title: string, sub: string, rows: Gathering[]) => (rows.length ? h('section', { 'aria-labelledby': id, 'data-mv2': 'do-part', 'data-part': id },
    h(K.Head, { id, title, sub }), h('ul', { 'data-mv2': 'do-cards' }, rows.map((e) => h(K.GatheringCard, { key: e.id, e, here })))) : null);
  const kinds = Object.keys(W.what) as Kind[];
  return h('div', { 'data-screen': 'lets', 'data-mv2': 'do' },
    h('div', { 'data-mv2': 'do-scroll', id: 'main-scroll' },
      h(K.Hero, { colour: 'clay', icon: 'PartyPopper', title: W.title, text: P.text, verse: P.verse, from: P.from }),
      h('div', { 'data-mv2': 'do-under' },
        h('section', { 'aria-labelledby': 'lets-how', 'data-mv2': 'do-part', 'data-part': 'how' },
          h(K.Head, { id: 'lets-how', title: W.how }), h(K.Steps, { list: P.steps }),
          h(K.More, { title: W.goodToKnow }, h('ul', null, P.know.concat(P.cap(L.LETS_CAP)).map((words) => h('li', { key: words }, words))))),
        h('section', { 'aria-labelledby': 'lets-start', 'data-mv2': 'do-part', 'data-part': 'start' },
          h(K.Head, { id: 'lets-start', title: P.start, sub: P.startSub }),
          h('div', { 'data-mv2': 'do-kinds' }, kinds.map((id) => {
            const starter = L.starterById(id);
            const n = once.filter((e) => e.letsStarter === id).length;
            return h('button', { key: id, type: 'button', 'data-mv2': 'do-kind', 'data-kind': id, 'aria-haspopup': 'dialog', onClick: () => setKind(id) },
              h('span', { 'data-mv2': 'do-ico' }, h(K.Glyph, { name: starter ? starter.icon : '', size: 20 })), h('b', null, W.what[id]), n ? h('small', null, P.on(n)) : null);
          }))),
        group('lets-weekly', P.weekly, P.weeklySub, weekly),
        group('lets-once', P.once, P.onceSub, others),
        failed ? h('section', { 'data-mv2': 'do-part' }, h('p', { role: 'alert', 'data-mv2': 'do-note' }, W.error), h('button', { type: 'button', 'data-mv2': 'do-link', 'data-centre': '', onClick: again }, W.retry))
          : once.length ? null : h('section', { 'aria-labelledby': 'lets-none', 'data-mv2': 'do-part', 'data-part': 'none' }, h(K.Head, { id: 'lets-none', title: P.none, sub: P.noneSub })))),
    kind ? h(KindSheet, { kind, on: once.filter((e) => e.letsStarter === kind), onClose: () => setKind('') }) : null);
}

window.LetsPage = Page;
export { Page };
