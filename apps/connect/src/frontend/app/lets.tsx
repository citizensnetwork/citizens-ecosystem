// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Let's (/lets): a few things to do together, every week (founder, 2026-12-27)
//  ------------------------------------------------------------------
//    what it is          in a few words, how it works, and what is good to know
//    This week           the activities Connect encourages this week; they take turns (lets_activities, migration 231)
//    From the community  the ones people made, and a plus to start your own
//    More ideas          Connect's others. Each opens to say what it is and how to do it, and starts a gathering with everything filled in
//    Near you            real, public, upcoming gatherings of any of them (GET /api/v1/events?lets=1), weekly ones once at their next date
//
//  /lets/<slug> is one of them: its room (lets-room.tsx). Pieces: do-kit.tsx. Styles: connect-shell.css, "Do". Text: MapV2Strings.lets.
// ════════════════════════════════════════════════════════════════════
import type { Store, Gathering } from './do-kit';
import type { Activity } from './lets-room';

const h = React.createElement;
const { useState } = React;
const K = window.DoKit;
const R = window.LetsRooms;
const S = () => window.MapV2Strings.lets;
const useApp = (): Store => window.useApp();

/** What an activity is, how to do it well, which gatherings are up, and a way to start one: name, kind, day and spot filled in. */
function KindSheet({ activity, on, onClose }: { activity: Activity; on: Gathering[]; onClose: () => void }) {
  const app = useApp();
  const W = S();
  const L = window.LETS;
  const { city } = K.useAreas();
  const whens = L.whenChoices(new Date());
  const where = L.whereChoices(city, [], null)[0];
  const start = (id: string) => {
    if (!app.authed) { onClose(); app.showSignIn(); return; }
    const when = whens.find((c) => c.id === id);
    if (!when) return;
    onClose();
    app.openCreate('event', null, L.presetOf(activity.slug, W.named(activity.words, where.area ? W.inArea(where.area.name) : W.where[where.id]), when, where));
  };
  return h(K.Sheet, { title: W.kindTitle(activity.words), why: activity.line, onClose },
    h('div', { 'data-mv2': 'do-form' },
      activity.steps.length ? h(K.Steps, { list: activity.steps }) : null,
      on.length ? h('div', { 'data-mv2': 'do-lines' }, on.map((e) => h(K.Line, { key: e.id, hook: e.id, icon: 'CalendarDays', title: e.title, sub: W.at(window.MapV2Time.dateLine(e.startsAt || e.date)), onClick: () => { onClose(); app.go('event', { id: e.id }); } }))) : null,
      h('button', { type: 'button', 'data-mv2': 'do-gold', onClick: () => start(whens[0].id) }, W.startOn(W.when[whens[0].id])),
      h('button', { type: 'button', 'data-mv2': 'do-link', 'data-centre': '', onClick: () => start('weekly') }, W.startWeekly)));
}

function Overview({ gatherings }: { gatherings: ReturnType<typeof K.useGatherings> }) {
  const app = useApp();
  const W = S();
  const P = W.page;
  const L = window.LETS;
  const here = K.useHere();
  const week = R.useRooms();
  const [idea, setIdea] = useState<Activity | null>(null);
  const [own, setOwn] = useState(false);
  const { list, failed, again } = gatherings;
  const once = L.oncePerSeries(list);
  const from = (source: string) => week.rooms.filter((r) => r.activity.source === source);
  const connect = from('connect');
  const part = (id: string, title: string, sub: string, ...inside: React.ReactNode[]) => h('section', { key: id, 'aria-labelledby': 'lets-' + id, 'data-mv2': 'do-part', 'data-part': id },
    h(K.Head, { id: 'lets-' + id, title, sub }), ...inside);
  return h('div', { 'data-screen': 'lets', 'data-mv2': 'do' },
    h('div', { 'data-mv2': 'do-scroll', id: 'main-scroll' },
      h(K.Hero, { colour: 'clay', icon: 'PartyPopper', title: W.title, text: P.text, verse: P.verse, from: P.from }),
      h('div', { 'data-mv2': 'do-under' },
        h('section', { 'aria-labelledby': 'lets-how', 'data-mv2': 'do-part', 'data-part': 'how' },
          h(K.Head, { id: 'lets-how', title: W.how }), h(K.Steps, { list: P.steps }),
          h(K.More, { title: W.goodToKnow }, h('ul', null, P.know.concat(P.cap(L.LETS_CAP)).map((words) => h('li', { key: words }, words))))),
        week.state === 'error' ? part('week', P.week, P.weekSub, h('p', { role: 'alert', 'data-mv2': 'do-note' }, W.room.failed), h('button', { type: 'button', 'data-mv2': 'do-link', 'data-centre': '', onClick: week.again }, W.retry))
          : week.state === 'ready' ? h(React.Fragment, null,
            connect.length ? part('week', P.week, P.weekSub, h(R.Rows, { rooms: connect, week, label: P.week })) : null,
            part('community', P.community, P.communitySub, h(R.Rows, { rooms: from('community'), week, label: P.community, add: () => { if (app.authed) setOwn(true); else app.showSignIn(); } })),
            week.others.length ? part('ideas', P.ideas, P.ideasSub, h('div', { 'data-mv2': 'do-kinds' }, week.others.map((a) => {
              const n = once.filter((e) => e.letsStarter === a.slug).length;
              return h('button', { key: a.slug, type: 'button', 'data-mv2': 'do-kind', 'data-kind': a.slug, 'aria-haspopup': 'dialog', onClick: () => setIdea(a) },
                h('span', { 'data-mv2': 'do-ico' }, h(K.Glyph, { name: a.icon, size: 20 })), h('b', null, a.words), n ? h('small', null, P.on(n)) : null);
            }))) : null) : null,
        failed ? part('near', P.near, P.nearSub, h('p', { role: 'alert', 'data-mv2': 'do-note' }, W.error), h('button', { type: 'button', 'data-mv2': 'do-link', 'data-centre': '', onClick: again }, W.retry))
          : once.length ? part('near', P.near, P.nearSub, h('ul', { 'data-mv2': 'do-cards' }, once.map((e) => h(K.GatheringCard, { key: e.id, e, here })))) : null)),
    idea ? h(KindSheet, { activity: idea, on: once.filter((e) => e.letsStarter === idea.slug), onClose: () => setIdea(null) }) : null,
    own ? h(R.StartOwn, { onClose: () => setOwn(false), onMade: week.again }) : null);
}

function Page() {
  const app = useApp();
  const gatherings = K.useGatherings();
  const slug = app.nav.page === 'lets' ? app.nav.params.slug || '' : '';
  return slug ? h(R.Room, { key: slug, slug, gatherings: gatherings.list }) : h(Overview, { gatherings });
}

window.LetsKindSheet = KindSheet;
window.LetsPage = Page;
export { Page, KindSheet };
