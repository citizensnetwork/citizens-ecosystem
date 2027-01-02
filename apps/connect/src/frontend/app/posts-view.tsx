// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — an organisation's Citizens Posts, opened over everything else (founder, 2027-01-02)
//  ------------------------------------------------------------------
//  "look more like social media posts in that they scroll differently, have likes, shares and comments, and include circular moment appearances too"
//
//    the bar       whose they are, with the ring of a Moment round the picture (a press plays it), the crown, and when. The name opens their page
//    the posts     the one that was pressed, and the rest of that page's under it: swipe up. Each has its reactions, its comments and Share
//    the end       it ends (no endless feed): what is coming up in the city the map last showed, or nothing where there is nothing
//
//  Reactions and comments are the ones every post has had since migration 214 (engagement.tsx); they are asked for as a post comes near.
//  Fetched with the first one somebody opens (app/later.tsx, group 'social'). Public: window.PostsView.
// ════════════════════════════════════════════════════════════════════
import type { Post } from './citizens-posts';

const h = React.createElement;
const { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } = React;

const TYPE = 'news_post';
const NEAR = 3;               // what is coming up, at the end
const EDGE = 4;               // px: this close to its end, a post has been read
const W = () => window.MapV2Strings.ex.posts;
const Glyph = (name: string, size: number) => h(window.Icon, { name, size, 'aria-hidden': true });

interface Who { id: string; slug?: string; name: string; profilePhoto?: string; kind?: string; pageColour?: string; moment?: 'new' | 'seen' | '' }
interface Happening { id: string; title: string; startsAt?: string; date?: string; coverPhoto?: string; status?: string; lat?: number; lng?: number }
interface App {
  contributors: Who[]; events: Happening[]; newsPosts: Post[]; nav: { page: string; params?: { id?: string } };
  go: (page: string, params?: Record<string, string>) => void; shareLink: (to: { page: string; params: Record<string, string> }) => void;
}

/** How many comments a post has. `again`: another number asks once more. */
function useTalk(id: string, on: boolean, again: number) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const sb = window.CC_SUPABASE;
    if (!on || !sb || !window.CCEngagement.isTarget(TYPE, id)) return undefined;
    let here = true;
    sb.from('content_comments').select('id', { count: 'exact', head: true }).eq('target_type', TYPE).eq('target_id', id)
      .then(({ count }) => { if (here && typeof count === 'number') setN(count); }, () => { /* the button says "Comment" */ });
    return () => { here = false; };
  }, [id, on, again]);
  return n;
}

interface OneProps { p: Post; on: boolean; near: boolean; again: number; onTalk: () => void; onShare: () => void }
/** One post: its pictures or its words, and what people do with it. */
function One({ p, on, near, again, onTalk, onShare }: OneProps) {
  const app = window.useApp();
  const C = window.CitizensPosts;
  const T = W();
  const pics = C.picturesOf(p);
  const words = (p.body || '').trim();
  const live = window.CCEngagement.isTarget(TYPE, p.id) && !!window.CC_SUPABASE;
  const talk = useTalk(p.id, near, again);
  return h('article', { className: 'cz-post', 'data-post': p.id, 'data-on': on ? '' : undefined, 'data-look': pics.length ? 'post' : 'words', 'aria-labelledby': 'cz-' + p.id },
    h('div', { className: 'cz-in' },
      pics.length ? h(window.SocialView.Pictures, { list: pics.map((m) => m.url), alts: pics.map((m) => m.alt) }) : null,
      h('h2', { id: 'cz-' + p.id }, p.title || ''),
      words ? h('p', { className: 'so-text', 'data-size': words.length > 320 ? 'small' : words.length > 140 ? 'mid' : 'large' }, C.linkify(words)) : null),
    h('div', { className: 'cz-acts' },
      live ? h('div', { className: 'cz-react' }, near ? h(window.CCEngagement.Reactions, { type: TYPE, id: p.id, app }) : null) : null,
      h('div', null,
        live ? h('button', { type: 'button', 'data-act': 'talk', 'aria-haspopup': 'dialog', onClick: onTalk }, Glyph('MessageCircle', 18), h('span', null, talk ? T.talked(talk) : T.talk)) : null,
        h('button', { type: 'button', 'data-act': 'share', onClick: onShare }, Glyph('Share2', 18), h('span', null, T.share)))));
}

/** What is coming up in the city the map last showed: real events with a spot of their own, soonest first. */
function useNear(events: Happening[]): { city: string; list: Happening[] } {
  const city: string = window.ConnectChrome.useArea();
  return useMemo(() => {
    const L = window.CCLocation;
    const spot = L.CITIES.find((c) => c.name === city);
    const at = (e: Happening) => Date.parse(e.startsAt || e.date || '');
    const list = !spot ? [] : events.filter((e) => e.status !== 'cancelled' && Number.isFinite(at(e)) && !window.DATA.isPastEvent(e) && L.cityScope(e, spot, L.CITY_RADIUS_KM) === 'in')
      .sort((a, b) => at(a) - at(b)).slice(0, NEAR);
    return { city, list };
  }, [city, events]);
}

interface Props { owner: string; post: string; close: () => void }
function PostsView({ owner, post, close }: Props) {
  const app = window.useApp() as unknown as App;
  const T = W();
  const box = useRef<HTMLDivElement>(null);
  const roll = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const posts = useMemo(() => window.CitizensPosts.listOf(app.newsPosts, owner), [app.newsPosts, owner]);
  const [at, setAt] = useState(() => Math.max(0, posts.findIndex((p) => p.id === post)));
  const [talk, setTalk] = useState('');
  const [again, setAgain] = useState(0);
  const who = app.contributors.find((c) => c.id === owner) || null;
  const name = (who && who.name) || '';
  const near = useNear(app.events);
  const now = posts[Math.min(at, posts.length - 1)];
  const ring = (who && who.moment) || undefined;

  // the last one was taken down in the portal while it stood open here
  useEffect(() => { if (!posts.length) close(); }, [posts.length, close]);

  const parts = () => (roll.current ? Array.from(roll.current.children) as HTMLElement[] : []);
  useLayoutEffect(() => {
    const first = parts()[at];
    if (roll.current && first) roll.current.scrollTop = first.offsetTop;
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const scrolled = () => {
    const el = roll.current;
    if (!el) return;
    const middle = el.scrollTop + el.clientHeight / 2;
    const i = parts().reduce((best, part, k) => (part.offsetTop <= middle ? k : best), 0);
    if (i !== at) setAt(i);
  };
  const step = (d: number) => {
    const next = parts()[at + d];
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (next && roll.current) roll.current.scrollTo({ top: next.offsetTop, behavior: calm ? 'auto' : 'smooth' });
  };
  /** An arrow reads on inside a post that is taller than the screen, and goes to the next one from its end. */
  const arrow = (d: number) => {
    const el = roll.current;
    const here = parts()[at];
    if (!el || !here) return;
    const left = d > 0 ? here.offsetTop + here.offsetHeight - (el.scrollTop + el.clientHeight) : el.scrollTop - here.offsetTop;
    if (left > EDGE) el.scrollBy({ top: d * Math.min(left, el.clientHeight * 0.8), behavior: 'auto' }); else step(d);
  };
  const keys = useRef(arrow);
  keys.current = arrow;

  const hush = useCallback(() => { setTalk(''); setAgain((n) => n + 1); }, []);
  const talking = useRef(talk);
  talking.current = talk;
  window.useBackGuard(true, close);
  window.useBackGuard(!!talk, hush);
  useLayoutEffect(() => {      // before it is painted: a key pressed at once is not lost
    const el = box.current;
    if (!el) return undefined;
    const back = document.activeElement;
    const free = window.MapV2.lockBehind();
    const loose = window.MapV2.trapFocus(el);
    el.querySelector<HTMLElement>('[data-back]')?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('.mo')) return;      // a Moment is open over this, and the key is its own
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (talking.current) hush(); else close(); return; }
      if (talking.current || (e.target instanceof Element && e.target.closest('.so-shots[data-many]') && !/^(Arrow(Up|Down)|Page)/.test(e.key))) return;
      const d = e.key === 'ArrowDown' || e.key === 'PageDown' ? 1 : e.key === 'ArrowUp' || e.key === 'PageUp' ? -1 : 0;
      if (d) { e.preventDefault(); keys.current(d); }
    };
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('keydown', key, true); loose(); free(); if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true }); };
  }, [close, hush]);
  useEffect(() => {
    const el = panel.current;
    if (!talk || !el) return undefined;
    const back = document.activeElement;
    const loose = window.MapV2.trapFocus(el);
    el.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    return () => { loose(); if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true }); };
  }, [talk]);

  if (!posts.length) return null;
  const away = (page: string, params: Record<string, string>) => { close(); app.go(page, params); };
  const page = () => { if (app.nav.page === 'profile' && app.nav.params?.id === owner) close(); else away('profile', { id: owner }); };
  const rd = (label: string, icon: string, onClick: () => void, more?: object) => h('button', { type: 'button', className: 'ex-rd', 'aria-label': label, onClick, ...more }, Glyph(icon, 20));
  const photo = window.UI.safeUrl((who && who.profilePhoto) || '') || '';
  const when = window.MapV2Time.postedAgo(window.CitizensPosts.postedAt(now), Date.now());

  return ReactDOM.createPortal(h('div', { className: 'ex so cz', ref: box, 'data-overlay': '', style: window.CCLook.colour(who ? who.pageColour : '') },
    h('button', { type: 'button', className: 'so-dim', 'aria-label': T.close, tabIndex: -1, onClick: close }),
    h('div', { className: 'so-open', role: 'dialog', 'aria-modal': 'true', 'aria-label': T.of(name) },
      h('div', { className: 'so-top' },
        h('button', { type: 'button', className: 'cz-face', 'aria-label': ring ? window.MapV2Strings.ex.moment.press(name, ring) : T.page(name), onClick: ring ? () => window.MomentView.face('contributor', owner, owner) : page },
          h(window.ExploreKit.Portrait, { name, photo, whole: window.UI.logoFit(who ? who.kind : '') === 'contain', ring, size: 'small' })),
        h('button', { type: 'button', className: 'cz-who', 'aria-label': T.page(name), onClick: page },
          h('b', null, name), h('small', null, h('i', { className: 'cz-mark', 'aria-hidden': 'true' }, h(window.CrownMark, { size: 13 })), [T.on, when].filter(Boolean).join(', '))),
        h('span', { className: 'cz-steps' }, rd(T.before, 'ChevronUp', () => step(-1), { disabled: at === 0 }), rd(T.after, 'ChevronDown', () => step(1), { disabled: at >= posts.length - (near.list.length ? 0 : 1) })),
        rd(T.close, 'X', close, { 'data-back': '' })),
      h('div', { className: 'cz-roll', ref: roll, onScroll: scrolled },
        posts.map((p, i) => h(One, { key: p.id, p, on: i === at, near: Math.abs(i - at) <= 1, again, onTalk: () => setTalk(p.id), onShare: () => app.shareLink({ page: 'profile', params: { id: owner, post: p.id } }) })),
        near.list.length ? h('section', { className: 'cz-end', 'aria-label': T.near(near.city) },
          h(window.CrownMark, { size: 40 }), h('b', null, T.end(name)), h('h2', null, T.near(near.city)),
          h(window.ExploreKit.Lines, { rows: near.list.map((e) => ({ key: e.id, title: e.title, sub: window.MapV2Time.dateLine(Date.parse(e.startsAt || e.date || '')), pic: window.UI.safeUrl(e.coverPhoto || '') || undefined, icon: 'cal' as const, gold: true, go: () => away('event', { id: e.id }) })) })) : null),
      talk ? h('div', { className: 'cz-talk', ref: panel, role: 'dialog', 'aria-modal': 'true', 'aria-label': window.MapV2Strings.sheet.engage.comments },
        h('button', { type: 'button', className: 'so-dim', 'aria-label': T.closeTalk, tabIndex: -1, onClick: hush }),
        h('div', null, rd(T.closeTalk, 'X', hush), h(window.CCEngagement.Comments, { type: TYPE, id: talk, ownerId: owner, app }))) : null)), document.body);
}

export { PostsView };
window.PostsView = PostsView;
