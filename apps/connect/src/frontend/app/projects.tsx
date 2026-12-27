// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Kingdom Projects (/community): a need, the people who say "count me in", and what comes of it
//  (founder, 2026-12-27, in Do's look; the feature itself: 2026-11-04 and migrations 130 and 132)
//  ------------------------------------------------------------------
//    what it is         how a need becomes a project. The steps are what the database does: people join to the goal, the largest goals are
//                       looked at by an admin first, whoever suggested it leads and picks the day, and everyone who joined is connected
//    Open polls         closest to their goal first
//    Current projects   reached their goal: the first day (its lead sets it here), and an admin marks it done
//    Done               only when there are any
//    Impact             the app projects grow into. "I'd be interested" is counted (do-kit.tsx, noteInterest), and nothing pretends it is there
//
//  nav.params.tab ('process' | 'confirmed') opens the page at that list. Pieces: do-kit.tsx. Styles: connect-shell.css, "Do".
// ════════════════════════════════════════════════════════════════════
import type { Need, Store } from './do-kit';
import type { Tier } from './lets-lib';

const h = React.createElement;
const { useState, useEffect, useRef } = React;
const K = window.DoKit;
const S = () => window.MapV2Strings.lets;
const useApp = (): Store => window.useApp();
const COMING = 'impact';     // the app's name in app_interest (migration 224)

/** The first day of a project, set by the one who leads it: the event exists only once there is a real day. */
function FirstDay({ need }: { need: Need }) {
  const app = useApp();
  const P = S().projects;
  const [f, setF] = useState({ date: '', time: '', place: '' });
  const [busy, setBusy] = useState(false);
  const start = f.date && f.time ? new Date(f.date + 'T' + f.time) : null;
  const ready = !!start && start.getTime() > Date.now();
  const field = (key: 'date' | 'time' | 'place', label: string, type: string) => h('label', { 'data-mv2': 'do-field' }, label,
    h('input', { type, value: f[key], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF(Object.assign({}, f, { [key]: e.target.value })) }));
  const send = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!ready || !start || busy) return;
    setBusy(true);
    app.scheduleKingdomProject(need.id, start.toISOString(), null, f.place.trim() || null, () => setBusy(false));
  };
  return h('form', { 'data-mv2': 'do-form', onSubmit: send },
    h('p', null, P.lead), field('date', P.day, 'date'), field('time', P.time, 'time'), field('place', P.place, 'text'),
    h('button', { type: 'submit', 'data-mv2': 'do-gold', disabled: !ready || busy }, P.setDay));
}

function Project({ need }: { need: Need }) {
  const app = useApp();
  const P = S().projects;
  const done = need.status === 'confirmed';
  const event = need.associatedEventId;
  const leads = !!(app.realUser && need.projectLeadId === app.realUser.id);
  return h('article', { 'data-mv2': 'do-need', 'data-project': need.id },
    h('div', null, h('h3', null, need.title), need.description && need.description !== need.title ? h('p', null, need.description) : null,
      h('div', { 'data-mv2': 'do-tags' }, h('span', null, done ? window.WORLD.t('screen.ideas.confirmed') : P.reached(need.votes)))),
    event ? h('button', { type: 'button', 'data-mv2': 'do-pill', onClick: () => app.go('event', { id: event }) }, P.seeDay)
      : done ? null : leads ? h(FirstDay, { need }) : h('p', null, P.waiting),
    app.isAdmin && !done ? h('button', { type: 'button', 'data-mv2': 'do-pill', onClick: () => app.confirmIdea(need.id) }, P.markDone) : null);
}

function Impact() {
  const app = useApp();
  const P = S().projects;
  const [state, setState] = useState<'' | 'busy' | 'counted'>(() => (K.wanted(COMING) ? 'counted' : ''));
  const press = async () => {
    setState('busy');
    const ok = await K.noteInterest(COMING);
    setState(ok ? 'counted' : '');
    if (!ok) app.toast(P.notCounted, 'red');
  };
  return h('section', { 'aria-labelledby': 'projects-impact', 'data-mv2': 'do-next', 'data-part': 'impact' },
    h('small', null, P.coming), h('h2', { id: 'projects-impact' }, P.impact), h('p', null, P.impactText),
    h('button', { type: 'button', 'data-mv2': 'do-gold', disabled: state !== '', onClick: press }, state === 'counted' ? P.counted : P.interested),
    h('small', { role: 'status' }, state === 'counted' ? P.countedWhy : P.countWhy));
}

function Page() {
  const app = useApp();
  const W = S();
  const P = W.projects;
  const [asking, setAsking] = useState(false);
  const under = useRef<HTMLDivElement>(null);
  const tab = (app.nav && app.nav.params && app.nav.params.tab) || '';
  const of = (status: string) => (app.ideas || []).filter((i) => i.status === status);
  const near = (i: Need) => i.votes / Math.max(1, i.threshold);
  const open = of('voting').sort((a, b) => near(b) - near(a));
  const current = of('inProcess');
  const done = of('confirmed');
  useEffect(() => {
    const at = tab && under.current ? under.current.querySelector('[data-part=\'' + (tab === 'confirmed' && done.length ? 'done' : 'current') + '\']') : null;
    if (at && (tab === 'process' || tab === 'confirmed')) at.scrollIntoView({ block: 'start' });
  }, [tab]);   // eslint-disable-line react-hooks/exhaustive-deps
  const suggest = () => { if (app.authed) setAsking(true); else app.showSignIn(); };
  const tiers: Tier[] = (window.WORLD.configuration.ideas || { tiers: [] }).tiers;
  const part = (id: string, title: string, sub: string, rows: React.ReactNode[]) => h('section', { 'aria-labelledby': 'projects-' + id, 'data-mv2': 'do-part', 'data-part': id },
    h(K.Head, { id: 'projects-' + id, title, sub }), rows.length ? h('div', { 'data-mv2': 'do-needs' }, rows) : null);
  return h('div', { 'data-screen': 'community', 'data-mv2': 'do' },
    h('div', { 'data-mv2': 'do-scroll', id: 'main-scroll' },
      h(K.Hero, { colour: 'green', icon: 'Hammer', title: window.WORLD.t('screen.ideas.title'), text: window.WORLD.t('screen.ideas.subtitle'), verse: P.verse, from: P.from },
        h('button', { type: 'button', 'data-mv2': 'do-go', onClick: suggest }, P.suggest)),
      h('div', { 'data-mv2': 'do-under', ref: under },
        h('section', { 'aria-labelledby': 'projects-how', 'data-mv2': 'do-part', 'data-part': 'how' },
          h(K.Head, { id: 'projects-how', title: W.how }), h(K.Steps, { list: P.steps }),
          h(K.More, { title: P.goals }, h('p', null, P.goalsWhy), h('ul', null, tiers.map((t) => h('li', { key: t.id }, h('b', null, t.label), ' ', P.goal(t.min, t.max)))))),
        part('open', P.open, open.length ? P.openSub : P.openNone, open.map((need) => h(K.NeedCard, { key: need.id, need, full: true }))),
        part('current', P.current, current.length ? P.currentSub : P.currentNone, current.map((need) => h(Project, { key: need.id, need }))),
        done.length ? part('done', P.done, P.doneSub, done.map((need) => h(Project, { key: need.id, need }))) : null,
        h(Impact))),
    asking ? h(K.Suggest, { onClose: () => setAsking(false) }) : null);
}

window.CommunityPage = Page;
export { Page };
