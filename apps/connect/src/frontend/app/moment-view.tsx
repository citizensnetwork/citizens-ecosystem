// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — a Moment, opened over everything else (founder, 2026-12-27)
//  ------------------------------------------------------------------
//  "Pop up above everything else with a blurry background, to be closed when done viewing. Ring stays, but goes grey once seen."
//
//    open(type, id)   the Moments of a listing, one at a time, the newest unseen first. A second press on its pin
//    face(type, id)   a press on a profile picture: with something new, the Moment; with something seen, "Moment or picture?";
//                     with nothing up, the picture by itself
//    Host             draws whichever is open. Once, in shell.tsx
//
//  Whose Moments: the listing's own, and those its Contributor posted about nothing in particular (moments-lib.tsx, idsOf).
//  What has been on screen counts as seen: with the account when signed in, on this device for a guest. No timer, and nothing about who looked.
//  Words: MapV2Strings.ex.moment. Styles: assets/explore.css, "a Moment over everything". Public: window.MomentView.
// ════════════════════════════════════════════════════════════════════
import type { Kind } from './explore-lib';

const h = React.createElement;
const { useState, useEffect, useRef, useMemo, useCallback } = React;

interface Note { id: string; body: string; created_at: string; image_url?: string | null }
type View = 'moment' | 'ask' | 'photo';
interface Shown { type: Kind; id: string; view: View }
interface Listed { id: string; name?: string; title?: string; slug?: string | null; kind?: string; category?: string; organizerId?: string | null; profilePhoto?: string; coverPhoto?: string }

let show: ((s: Shown) => void) | null = null;
const T = () => window.MapV2Strings.ex.moment;

/** The listing, whoever runs it, and the picture that stands beside its name. */
function whose(app: { events: Listed[]; places: Listed[]; contributors: Listed[] }, type: Kind, id: string) {
  const list = type === 'event' ? app.events : type === 'place' ? app.places : app.contributors;
  const item = list.find((o) => o.id === id) || null;
  const owner = type === 'contributor' ? item : (item && app.contributors.find((c) => c.id === item.organizerId)) || null;
  const own = !!(owner && owner.profilePhoto);
  return { item, owner, name: (owner && owner.name) || (item && (item.title || item.name)) || '', photo: window.UI.safeUrl((own && owner ? owner.profilePhoto : item && item.coverPhoto) || '') || '', whole: own && !!owner && window.UI.logoFit(owner.kind) === 'contain' };
}

function open(type: Kind, id: string) { if (show) show({ type, id, view: 'moment' }); }
function face(type: Kind, id: string, ownerId: string) {
  const ring = window.CCMoments.ringOf(id, type === 'contributor' ? id : ownerId);
  if (show) show({ type, id, view: ring === 'new' ? 'moment' : ring ? 'ask' : 'photo' });
}

/** One Moment at a time. `seen` is told which one is on screen. */
function Read({ ids, slug, ownerId, seen }: { ids: string[]; slug: string; ownerId: string; seen: (id: string) => void }) {
  const W = T();
  const [list, setList] = useState<Note[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  const [at, setAt] = useState(0);
  const asked = useRef(ids);
  useEffect(() => {
    let here = true;
    setFailed(false);
    window.CCMoments.read(asked.current, { sb: window.CC_SUPABASE, slug }).then((notes: Note[]) => {
      if (!here) return;
      const fresh = notes.findIndex((n) => !window.CCMoments.isSeen(n.id));
      setAt(Math.max(0, fresh));
      setList(notes);
    }).catch(() => { if (here) setFailed(true); });
    return () => { here = false; };
  }, [again]);   // eslint-disable-line react-hooks/exhaustive-deps
  const note = list ? list[at] : null;
  const id = note ? note.id : '';
  useEffect(() => { if (id) seen(id); }, [id, seen]);
  const count = list ? list.length : 0;
  useEffect(() => {
    if (count < 2) return undefined;
    const key = (e: KeyboardEvent) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (step) { e.preventDefault(); setAt((i) => Math.min(count - 1, Math.max(0, i + step))); }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [count]);
  if (failed) return h('div', { className: 'mo-none', role: 'status' }, h('p', null, W.failed), h('button', { type: 'button', className: 'ex-btn2', onClick: () => setAgain((n) => n + 1) }, W.again));
  if (!list) return h('div', { className: 'mo-none', role: 'status' }, h('p', null, W.loading));
  if (!note) return h('div', { className: 'mo-none', role: 'status' }, h('p', null, W.over));
  const pic = note.image_url ? window.UI.safeUrl(note.image_url) || '' : '';
  const Report = window.CCReport;
  return h(React.Fragment, null,
    h('div', { key: note.id, className: 'mo-body', 'data-moment': note.id, 'aria-live': 'polite' },
      pic ? h(window.ExploreKit.Pic, { src: pic, className: 'mo-pic', eager: true }) : null,
      h('p', { className: 'mo-words', 'data-alone': pic ? undefined : '' }, note.body)),
    h('div', { className: 'mo-foot' },
      h('small', null, window.MapV2Time.postedAgo(note.created_at, Date.now())),
      count > 1 ? h('span', { className: 'mo-steps' },
        h('button', { type: 'button', className: 'ex-rd', 'aria-label': W.before, disabled: at === 0, onClick: () => setAt(at - 1) }, h(window.Icon, { name: 'ChevronLeft', size: 20 })),
        h('small', null, W.step(at + 1, count)),
        h('button', { type: 'button', className: 'ex-rd', 'aria-label': W.after, disabled: at === count - 1, onClick: () => setAt(at + 1) }, h(window.Icon, { name: 'ChevronRight', size: 20 }))) : null,
      Report ? h(Report.Action, { key: note.id, variant: 'moment', targetType: 'moment', targetId: note.id, ownerId, strings: window.MapV2Strings.report }) : null));
}

function Panel({ shown, turn, close }: { shown: Shown; turn: (v: View) => void; close: () => void }) {
  const app = window.useApp();
  const W = T();
  const K = window.ExploreKit;
  const box = useRef<HTMLDivElement>(null);
  const { owner, name, photo, whole } = whose(app, shown.type, shown.id);
  const ownerId = owner ? owner.id : '';
  const me = app.realUser ? app.realUser.id : '';
  const ids = useMemo(() => window.CCMoments.idsOf(shown.id, ownerId), [shown.id, ownerId]);
  const ring = window.CCMoments.ringOf(shown.id, ownerId);
  window.useBackGuard(true, close);
  useEffect(() => {
    const at = box.current;
    if (!at) return undefined;
    const from = document.activeElement;
    const free = window.MapV2.lockBehind();
    const loose = window.MapV2.trapFocus(at);
    // Escape closes this alone, never the listing or the map's cards behind it
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('keydown', key, true); loose(); free(); if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true }); };
  }, [close]);
  useEffect(() => {
    const first = box.current && box.current.querySelector<HTMLElement>(shown.view === 'ask' ? '[data-mo]' : '[data-back]');
    if (first) first.focus({ preventScroll: true });
  }, [shown.view]);
  const seen = useCallback((id: string) => { window.CCMoments.markSeen([id], { sb: me ? window.CC_SUPABASE : null, viewerId: me }); }, [me]);
  const small = h(K.Portrait, { name, photo, whole, ring, size: 'small' });
  const view = shown.view === 'ask' && !photo ? 'moment' : shown.view;       // with no picture there is nothing to ask
  const title = view === 'moment' ? W.of(name) : name;
  return ReactDOM.createPortal(h('div', { className: 'ex mo', ref: box, 'data-overlay': '', 'data-view': view },
    h('button', { type: 'button', className: 'mo-dim', 'aria-label': W.close, tabIndex: -1, onClick: close }),
    h('div', { className: 'mo-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { className: 'mo-top' }, view === 'moment' ? small : null, h('b', null, name),
        h('button', { type: 'button', className: 'ex-rd', 'data-quiet': '', 'data-back': '', 'aria-label': W.close, onClick: close }, h(K.Ico, { n: 'x' }))),
      view === 'moment' ? h(Read, { key: shown.id, ids, slug: (owner && owner.slug) || '', ownerId, seen })
        : view === 'photo' ? h('div', { className: 'mo-photo', 'data-whole': whole ? '' : undefined }, h('img', { src: photo, alt: W.picture(name) }))
          : h('div', { className: 'mo-ask' }, h(K.Portrait, { name, photo, whole, ring, size: 'large' }), h('p', null, W.ask),
            h('div', { className: 'ex-pair' },
              h('button', { type: 'button', className: 'ex-btn', 'data-mo': 'moment', onClick: () => turn('moment') }, W.see),
              h('button', { type: 'button', className: 'ex-btn2', 'data-mo': 'photo', onClick: () => turn('photo') }, W.photo))))), document.body);
}

function Host() {
  const [shown, setShown] = useState<Shown | null>(null);
  useEffect(() => { show = setShown; return () => { if (show === setShown) show = null; }; }, []);
  const close = useCallback(() => setShown(null), []);
  return shown ? h(Panel, { key: shown.type + shown.id, shown, close, turn: (view) => setShown({ ...shown, view }) }) : null;
}

export const MomentView = { Host, open, face };
window.MomentView = MomentView;
