// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the scripts a visitor never needs, fetched when they are
//
//  The portal, the admin screens and the application for a listing are for the few who have one or ask for one, and their code was read and parsed before every
//  visitor's first button (the budget: e2e/cold-entry.spec.ts). The build puts them in a script of their own
//  (`laterFiles` in scripts/build-frontend.js) and names it on the app's own script tag as data-later.
//
//    window.CCLater.load()            fetches it once; a failed fetch may be asked for again
//    window.CCLater.Page({ name, props })    window[name] with those props, and a waiting line until it is here
//
//  Without the attribute (the page run from source) every file is already on the page, so there is nothing to fetch.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect } = React;
let asked = null;

function load() {
  if (asked) return asked;
  const tag = document.querySelector<HTMLElement>('script[data-later]');
  if (!tag) return Promise.resolve();
  asked = new Promise<void>((done, failed) => {
    const script = document.createElement('script');
    script.src = tag.dataset.later;
    script.onload = () => done();
    script.onerror = () => { script.remove(); asked = null; failed(new Error('later: not loaded')); };
    document.head.appendChild(script);
  });
  return asked;
}

/** over: it opens on top of what is there, so its waiting line does too. */
function Page({ name, props, over }: { name: string; props?: any; over?: boolean }) {
  const [state, setState] = useState(window[name] ? 'here' : 'waiting');
  useEffect(() => {
    if (state !== 'waiting') return undefined;
    let on = true;
    load().then(() => on && setState(window[name] ? 'here' : 'failed'), () => on && setState('failed'));
    return () => { on = false; };
  }, [state, name]);
  if (state === 'here') return h(window[name], props);
  const T = window.MapV2Strings.later;
  return h('div', { 'data-mv2': 'later', 'data-state': state, 'data-over': over ? '' : undefined, role: 'status' },
    h('p', null, state === 'failed' ? T.failed : T.waiting),
    state === 'failed' ? h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: () => setState('waiting') }, T.retry) : null);
}

export const CCLater = { load, Page };
window.CCLater = CCLater;
