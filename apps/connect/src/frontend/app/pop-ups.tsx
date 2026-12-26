// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — "Catch us here", the pieces people see (migration 225, founder 2026-12-23). The rules are in pop-ups-lib.tsx.
//  ------------------------------------------------------------------
//    PopUps.useLive      every running pop-up; the list is read again each minute while something shows it, and a spot whose time
//                        is up leaves at once without waiting for that
//    PopUps.useRunning   the running pop-up of one Contributor, or null
//    PopUps.useMine      the portal: the Contributor's own, with "someone says you have left" and "hidden until you answer"
//    PopUps.SpotCard     the profile and the pull-up: until when, where to find them, directions, and "They have left"
//    PopUps.Switch       the portal's card: off, on, or a question to answer
//    PopUps.Form         where, until when, and one button. The phone may suggest the spot when the person asks it to; the person
//                        can always move it, and nothing is sent before the button
//  Every word comes from MapV2Strings.popUp. Green (--ok) means "here now"; gold stays the main action.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect, useCallback, useMemo } = React;
const L = () => window.CCPopUps;
const S = () => window.MapV2Strings.popUp;
const Glyph = (props) => (window.Icon ? h(window.Icon, props) : null);
const REFRESH = 60000;
const TICK = 15000;

let watching = 0;
let timer = null;
let readAt = 0;
const read = () => { readAt = Date.now(); return L().refresh(window.CC_SUPABASE); };
function watch() {
  watching += 1;
  if (Date.now() - readAt > REFRESH) read();
  if (!timer) timer = setInterval(() => { if (!document.hidden) read(); }, REFRESH);
  return () => {
    watching -= 1;
    if (!watching && timer) { clearInterval(timer); timer = null; }
  };
}

function useLive() {
  const [list, setList] = useState(() => L().live(L().current(), Date.now()));
  useEffect(() => {
    const same = (a, b) => a.length === b.length && a.every((p, i) => p.id === b[i].id && p.movedAt === b[i].movedAt && p.endsAt === b[i].endsAt);
    const sync = () => setList((was) => { const next = L().live(L().current(), Date.now()); return same(was, next) ? was : next; });
    const off = L().onChange(sync);
    const stop = watch();
    const tick = setInterval(sync, TICK);
    sync();
    return () => { off(); stop(); clearInterval(tick); };
  }, []);
  return list;
}
function useRunning(contributorId) {
  const list = useLive();
  return useMemo(() => (contributorId ? L().forContributor(list, contributorId, Date.now()) : null), [list, contributorId]);
}

/** status: 'loading' | 'ok' | 'missing' (the database change is not live yet) | 'error' */
function useMine(contributorId) {
  const [st, setSt] = useState({ status: 'loading', popUp: null });
  const reload = useCallback(async () => {
    const sb = window.CC_SUPABASE;
    if (!sb || !contributorId) { setSt({ status: 'missing', popUp: null }); return; }
    try { setSt(await L().readMine(sb, contributorId)); } catch (e) { setSt((was) => (was.popUp ? was : { status: 'error', popUp: null })); }
  }, [contributorId]);
  useEffect(() => {
    reload();
    const t = setInterval(() => { if (!document.hidden) reload(); }, REFRESH);
    return () => clearInterval(t);
  }, [reload]);
  const popUp = st.popUp && Date.parse(st.popUp.endsAt) > Date.now() ? st.popUp : null;
  return { status: st.status, popUp, reload: async () => { await reload(); await read(); } };
}

const say = (reason) => (reason === 'soon' ? S().soon : S().reasons[reason] || S().reasons.other);

function LiveLine({ popUp }: { popUp: any }) {
  return h('p', { 'data-mv2': 'live-line' }, h('i', { 'aria-hidden': 'true' }), S().hereUntil(L().clock(popUp.endsAt)));
}

/** compact: inside the pull-up, which has its own directions button. A full page shows the spot on the map instead (founder, 2026-12-26). */
function SpotCard({ popUp, contributor, compact }: { popUp: any; contributor: any; compact?: boolean }) {
  const app = window.useApp();
  const [sent, setSent] = useState('');
  const own = !!(app.realUser && (window.DATA.isMine(app, contributor.id) || (app.listingRole && app.activeContributorId === contributor.id)));
  const onMap = () => window.ExploreNear.showOnMap(app, 'contributor:' + contributor.id, { page: 'profile', params: { id: contributor.id } });
  const left = async () => {
    if (!app.realUser) { app.toast(S().signIn, 'gold'); if (app.showSignIn) app.showSignIn(); return; }
    const r = await L().report(window.CC_SUPABASE, popUp.id);
    if (!r.ok) { app.toast(say(r.reason), 'red'); return; }
    setSent(r.hidden ? S().leftHidden : S().leftThanks);
    if (r.hidden) read();
  };
  return h('section', { 'data-mv2': 'spot-card', 'data-section': 'pop-up', 'aria-label': S().name },
    h(LiveLine, { popUp }),
    popUp.spot ? h('p', { 'data-mv2': 'spot-where' }, popUp.spot) : null,
    h('div', { 'data-mv2': 'cp-actions' },
      compact ? null : h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: onMap }, Glyph({ name: 'MapPin', size: 16 }), window.MapV2Strings.sheet.showOnMap),
      own ? null : sent ? h('p', { role: 'status', 'data-mv2': 'spot-note' }, sent)
        : h('button', { type: 'button', 'data-mv2': 'portal-link', onClick: left }, S().left)));
}

/**
 * The portal's card. mine: useMine(); canRun: the owner or an editor; onOpen: opens the form; onMore: opens what else can be done with
 * it (portal-items.tsx); onSeen(id): show it on the map.
 * toast: (message, tone) => void.
 */
function Switch({ mine, canRun, onOpen, onMore, onSeen, toast }: { mine: any; canRun: any; onOpen: Fn; onMore?: () => void; onSeen: any; toast: any }) {
  const [busy, setBusy] = useState(false);
  const p = mine.popUp;
  const act = async (fn: Fn, done: string) => {
    if (busy) return;
    setBusy(true);
    const r = await fn(window.CC_SUPABASE, p.id);
    setBusy(false);
    if (!r.ok) toast(say(r.reason), 'red'); else toast(done, 'green');
    mine.reload();
  };
  const Hero = window.PageHero;
  if (!p) {
    return h('div', { 'data-mv2': 'pop-switch' },
      h('div', { 'data-mv2': 'portal-lead' },
        h('span', { 'data-mv2': 'portal-ico', 'data-tone': 'ok' }, Glyph({ name: 'Store', size: 22 })),
        h('span', null, h('b', null, S().name), h('small', null, mine.status === 'missing' ? S().soon : S().invite))),
      canRun ? h(Hero.Button, { primary: true, label: S().putOn, onClick: onOpen }) : null);
  }
  const question = p.hidden || p.asked;
  return h('div', { 'data-mv2': 'pop-switch', 'data-live': p.hidden ? undefined : '' },
    question
      ? h('div', { 'data-mv2': 'portal-ask', role: 'alert' }, h('b', null, S().stillHere), h('small', null, p.hidden ? S().hiddenWhy : S().askedWhy))
      : h(LiveLine, { popUp: p }),
    p.spot ? h('p', { 'data-mv2': 'spot-where' }, p.spot) : null,
    h('div', { 'data-mv2': 'cp-actions' },
      canRun && question ? h(Hero.Button, { primary: true, label: S().yesHere, onClick: () => act(L().confirm, S().backOn) }) : null,
      p.hidden ? null : h(Hero.Button, { label: S().seeOnMap, onClick: () => onSeen(p.contributorId) }),
      canRun ? h(Hero.Button, { label: S().moved, onClick: onOpen }) : null,
      canRun ? h(Hero.Button, { label: S().switchOff, onClick: () => act(L().end, S().off) }) : null,
      canRun && onMore ? h('button', { type: 'button', 'data-mv2': 'portal-link', 'data-spot-more': '', 'aria-haspopup': 'dialog', onClick: onMore }, S().menu) : null));
}

function Form({ mine, contributor, toast, onDone }: { mine: any; contributor: any; toast: any; onDone: any }) {
  const p = mine.popUp;
  const now = useMemo(() => Date.now(), []);
  const offered = useMemo(() => L().choices(now), [now]);
  // the spot stays when the form closes before it is saved (store.tsx); the time does not, it would soon be over
  const [spot, setSpot, forgetSpot] = window.useKept('pop-up:' + contributor.id + ':' + (p ? p.id : 'new'), () => ({ lat: p ? p.lat : null, lng: p ? p.lng : null, spot: p ? p.spot : '' }));
  const [time, setTime] = useState(() => ({ endsAt: p ? Date.parse(p.endsAt) : offered.find((c) => c.isDefault).at, typed: '' }));
  const f = Object.assign({}, spot, time);
  const [busy, setBusy] = useState(false);
  const up = (patch) => ('endsAt' in patch ? setTime : setSpot)((was) => Object.assign({}, was, patch));
  const placed = Number.isFinite(f.lat) && Number.isFinite(f.lng);
  const times = offered.map((c) => c.at);
  const all = times.indexOf(f.endsAt) === -1 && !f.typed ? [f.endsAt].concat(times) : times;
  const save = async () => {
    if (busy) return;
    setBusy(true);
    const r = await L().start(window.CC_SUPABASE, contributor.id, f);
    setBusy(false);
    if (!r.ok) { toast(say(r.reason), 'red'); return; }
    forgetSpot();
    toast(S().on(L().clock(f.endsAt)), 'green');
    await mine.reload();
    onDone();
  };
  return h('div', { 'data-mv2': 'portal-stack' },
    h(window.LocationPicker, {
      value: { address: '', lat: f.lat, lng: f.lng }, height: 220,
      // only the pin matters here: the words are the Contributor's own, never the address the map found
      onChange: (patch) => { if ('lat' in patch) up({ lat: patch.lat, lng: patch.lng }); },
    }),
    h('small', null, S().spotHint),
    h('div', { role: 'group', 'aria-label': S().until, 'data-mv2': 'portal-group' },
      h('h3', { 'data-mv2': 'cp-h' }, S().until),
      h('div', { 'data-mv2': 'portal-chips' }, all.map((t) => h('button', {
        key: t, type: 'button', 'data-mv2': 'portal-chip', 'aria-pressed': !f.typed && f.endsAt === t ? 'true' : 'false', onClick: () => up({ endsAt: t, typed: '' }),
      }, L().clock(t)))),
      h('label', { 'data-mv2': 'portal-field' }, h('span', null, S().otherTime),
        h('input', { type: 'time', value: f.typed, onChange: (e: React.ChangeEvent<HTMLInputElement>) => { const t = L().endFrom(e.target.value, Date.now()); up(t ? { typed: e.target.value, endsAt: t } : { typed: e.target.value, endsAt: NaN }); } }))),
    h('label', { 'data-mv2': 'portal-field' }, h('span', null, S().where),
      h('input', { type: 'text', value: f.spot, maxLength: L().SPOT_MAX, placeholder: S().wherePlaceholder, onChange: (e: React.ChangeEvent<HTMLInputElement>) => up({ spot: e.target.value }) })),
    h('p', { 'data-mv2': 'portal-note' }, h('b', null, S().everyone), ' ', S().notHome),
    f.typed && !Number.isFinite(f.endsAt) ? h('p', { role: 'alert', 'data-mv2': 'portal-error' }, S().reasons.bad_time) : null,
    h(window.UI.Button, { variant: 'gold', className: 'w-full', disabled: !placed || !Number.isFinite(f.endsAt) || busy || mine.status === 'missing', onClick: save },
      busy ? S().saving : p ? S().update : S().putOn),
    mine.status === 'missing' ? h('small', { role: 'status' }, S().soon) : null);
}

export const PopUps = { useLive, useRunning, useMine, LiveLine, SpotCard, Switch, Form };
window.PopUps = PopUps;
