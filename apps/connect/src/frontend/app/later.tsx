// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the scripts a visitor never needs, fetched when they are
//
//  The portal, the admin screens and the application for a listing are for the few who have one or ask for one, and their code was read and parsed before every
//  visitor's first button (the budget: e2e/cold-entry.spec.ts). The build puts them in a script of their own
//  (`laterFiles` in scripts/build-frontend.js) and names it on the app's own script tag as data-later. Do and its pages are a group of their
//  own (`laterGroups`, data-later-do): everybody may open them, nobody needs them for the first button. Find it in the Kingdom is the group 'find', fetched when Explore opens; 'social' is an opened post or video, fetched with the first one; 'series' is what draws courses, playlists and recordings, fetched where there is one (series-lib.tsx).
//
//    window.CCLater.load(group)       fetches it once; a failed fetch may be asked for again. No group: the first script
//    window.CCLater.Page({ name, group, props })    window[name] with those props, and the crown's wheel until it is here
//
//  Without the attribute (the page run from source) every file is already on the page, so there is nothing to fetch.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect } = React;
const asked = new Map<string, Promise<void>>();
/** The groups there are, and the data attribute each one's address stands in. */
const HOLDS = { first: 'later', do: 'laterDo', find: 'laterFind', social: 'laterSocial', series: 'laterSeries' } as const;
/** The styles only these screens wear (the wizard and the admin's table; courses and recordings), fetched with their script so they never open bare. Bump ?v= when they change. */
const SHEETS: Partial<Record<keyof typeof HOLDS, string>> = { first: '/assets/create.css?v=20270102a', series: '/assets/series.css?v=20270102a' };
/** The only addresses the build writes there (packages/frontend-build): nothing else is ever run. */
const OURS = /^app\/later(?:-[a-z]+)?\.[0-9a-f]{10}\.js$/;

/** Ready either way: a sheet that didn't come leaves plain screens that still work. */
const dressed = (group: keyof typeof HOLDS) => new Promise<void>((done) => {
  const sheet = SHEETS[group];
  if (!sheet || document.querySelector('link[data-later-sheet="' + group + '"]')) { done(); return; }
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = window.CC_ROUTES ? window.CC_ROUTES.appUrl(sheet) : sheet;
  link.dataset.laterSheet = group;
  link.onload = () => done();
  link.onerror = () => { link.remove(); done(); };      // asked for again with the next script
  document.head.appendChild(link);
});

function load(group: keyof typeof HOLDS = 'first'): Promise<void> {
  const before = asked.get(group);
  if (before) return before;
  const tag = document.querySelector<HTMLElement>('script[data-later]');
  const address = tag && tag.dataset[HOLDS[group]];
  if (!address) { const worn = dressed(group); asked.set(group, worn); return worn; }
  if (!OURS.test(address)) return Promise.reject(new Error('later: not an address of ours'));
  const fetching = new Promise<void>((done, failed) => {
    const script = document.createElement('script');
    script.src = address;
    script.onload = () => done();
    script.onerror = () => { script.remove(); asked.delete(group); failed(new Error('later: not loaded')); };
    document.head.appendChild(script);
  });
  const both = Promise.all([fetching, dressed(group)]).then(() => {});
  asked.set(group, both);
  return both;
}

/** over: it opens on top of what is there, so what waits does too. onClose: its X stands there from the start. */
function Page({ name, group, props, over, onClose }: { name: string; group?: keyof typeof HOLDS; props?: any; over?: boolean; onClose?: () => void }) {
  const [state, setState] = useState(window[name] ? 'here' : 'waiting');
  useEffect(() => {
    if (state !== 'waiting') return undefined;
    let on = true;
    load(group).then(() => on && setState(window[name] ? 'here' : 'failed'), () => on && setState('failed'));
    return () => { on = false; };
  }, [state, name, group]);
  if (state === 'here') return h(window[name], props);
  const T = window.MapV2Strings.later;
  return h('div', { 'data-mv2': 'later', 'data-state': state, 'data-over': over ? '' : undefined },
    onClose ? h('button', { type: 'button', 'data-mv2': 'later-close', 'aria-label': T.close, onClick: onClose }, h(window.Icon, { name: 'X', size: 20, 'aria-hidden': true })) : null,
    state === 'failed' ? h(React.Fragment, null, h('p', { role: 'status' }, T.failed), h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: () => setState('waiting') }, T.retry))
      : h(window.CrownWheel, { label: T.waiting }));
}

export const CCLater = { load, Page };
window.CCLater = CCLater;
