// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — one post or video of a connected account, opened over everything else (founder, 2027-01-01)
//  ------------------------------------------------------------------
//  One frame for every platform: whose it is and when, then
//    a photo post   the whole picture (or all of them, sideways), and all its words
//    words alone    large, on the organisation's own colour
//    a wide video   the player at the top, and their other videos under it
//    a tall video   as much of the screen as it can have
//  then the next one, Share, and the original on its own platform.
//
//  The player is made here, for the one that is open, and goes when it closes or the next one opens. A video's own file plays in the
//  phone's player; a file that doesn't (its link lives a few days), or none, plays in the platform's. YouTube's player needs to be told
//  which site it is on and may have nothing over it: nothing of ours lies on a player.
//  Fetched with the first one somebody opens (app/later.tsx, group 'social'). Public: window.SocialView.
// ════════════════════════════════════════════════════════════════════
import type { Entry, Item, Shown } from './social-posts';

const h = React.createElement;
const { useState, useEffect, useRef } = React;

const SWIPE_PX = 48;
const MORE = 6;
const W = () => window.MapV2Strings.ex.social;
const Glyph = (name: string, size: number, fill?: string) => h(window.Icon, { name, size, ...(fill ? { fill } : null), 'aria-hidden': true });

function Play({ v, platform, poster }: { v: Item; platform: string; poster: string }) {
  const [unfit, setUnfit] = useState(false);
  const player = window.SocialPosts.playerOf(v, platform, unfit);
  if (!player) return h('p', { className: 'so-none' }, W().elsewhere(W().on[platform]));
  return player.how === 'file'
    ? h('video', { src: player.src, poster: poster || undefined, controls: true, playsInline: true, autoPlay: true, preload: 'metadata', 'aria-label': v.title, onError: () => setUnfit(true) })
    : h('iframe', { src: player.src, title: v.title, 'data-player': platform, allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', allowFullScreen: true, referrerPolicy: 'strict-origin-when-cross-origin' });
}

/** All the pictures of a post: one stands still, several go sideways. */
function Pictures({ list }: { list: string[] }) {
  const [at, setAt] = useState(0);
  const [gone, setGone] = useState<string[]>([]);
  const here = list.filter((u) => gone.indexOf(u) === -1);
  if (!here.length) return null;
  const many = here.length > 1;
  return h(React.Fragment, null,
    h('div', { className: 'so-shots', 'data-many': many ? '' : undefined, tabIndex: many ? 0 : undefined, role: many ? 'group' : undefined, 'aria-label': many ? W().pictures(here.length) : undefined,
      onScroll: many ? (e: React.UIEvent<HTMLDivElement>) => { const el = e.currentTarget; setAt(Math.round(Math.abs(el.scrollLeft) / Math.max(1, el.clientWidth))); } : undefined },
      here.map((src) => h('img', { key: src, src, alt: '', decoding: 'async', draggable: false, referrerPolicy: 'no-referrer', onError: () => setGone((was) => was.concat(src)) }))),
    many ? h('div', { className: 'so-dots', 'aria-hidden': 'true' }, here.map((src, i) => h('i', { key: src, 'data-on': i === at ? '' : undefined }))) : null);
}

interface Who { id: string; name?: string; profilePhoto?: string; kind?: string; pageColour?: string }
interface Props extends Shown { go: (at: number) => void; close: () => void }
function SocialView({ items, at, go, close }: Props) {
  const app = window.useApp() as unknown as { contributors: Who[]; toast: (words: string, tone?: string) => void };
  const S = window.SocialPosts;
  const T = W();
  const box = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  const v: Entry = items[at];
  const { owner, platform } = v;
  const who = app.contributors.find((c) => c.id === owner) || null;
  const name = (who && who.name) || T.on[platform];
  const said = S.wordsOf(v);
  const pics = (v.pictures && v.pictures.length ? v.pictures : v.thumbnail ? [v.thumbnail] : []).map((u) => window.UI.safeUrl(u)).filter(Boolean) as string[];
  const video = S.plays(v);
  const [shape, setShape] = useState(0);
  useEffect(() => {
    setShape(0);
    if (card.current) card.current.scrollTop = 0;
    if (!video || !pics[0]) return undefined;
    // the cover says whether it is wide or tall, before the player is here
    const img = new Image();
    let on = true;
    img.referrerPolicy = 'no-referrer';
    img.onload = () => { if (on && img.naturalHeight) setShape(img.naturalWidth / img.naturalHeight); };
    img.src = pics[0];
    return () => { on = false; };
  }, [v.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  const ratio = shape || S.shapeOf(v, platform);
  const look = !video ? (pics.length ? 'post' : 'words') : ratio < 1 ? 'tall' : 'wide';
  const step = (d: number) => { const next = at + d; if (items[next]) go(next); };
  useEffect(() => { if (video && window.SeriesSound) window.SeriesSound.pause(); }, [v.id, video]);      // one thing plays at a time
  const keys = useRef(step);
  keys.current = step;

  window.useBackGuard(true, close);
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const back = document.activeElement;
    const free = window.MapV2.lockBehind();
    const loose = window.MapV2.trapFocus(el);
    const first = el.querySelector<HTMLElement>('[data-back]');
    if (first) first.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
      const own = e.target instanceof Element && e.target.closest('video, .so-shots[data-many]');      // the arrows are the player's, or the pictures'
      if (!own && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); keys.current(e.key === 'ArrowRight' ? 1 : -1); }
    };
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('keydown', key, true); loose(); free(); if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true }); };
  }, [close]);

  const share = async () => {
    try {
      if (navigator.share && /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent)) { await navigator.share({ url: v.url }); return; }
    } catch (e) { if (e instanceof Error && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(v.url); app.toast(T.copied, 'gold'); } catch { app.toast(T.copy(v.url), 'gold'); }
  };
  const down = (e: React.PointerEvent) => { from.current = e.target instanceof Element && e.target.closest('video, iframe, .so-shots[data-many]') ? null : { x: e.clientX, y: e.clientY }; };
  const up = (e: React.PointerEvent) => {
    const was = from.current;
    from.current = null;
    if (!was || e.pointerType === 'mouse') return;
    const dx = e.clientX - was.x;
    if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > Math.abs(e.clientY - was.y) * 1.5) step(dx < 0 ? 1 : -1);
  };

  const rd = (label: string, icon: string, onClick: () => void, more?: object) => h('button', { type: 'button', className: 'ex-rd', 'aria-label': label, onClick, ...more }, Glyph(icon, 20));
  const steps = items.length > 1 && look !== 'wide' ? h('div', { className: 'so-steps' },
    rd(T.before, 'ChevronLeft', () => step(-1), { disabled: at === 0 }), h('small', { 'aria-live': 'polite' }, T.step(at + 1, items.length)), rd(T.after, 'ChevronRight', () => step(1), { disabled: at === items.length - 1 })) : null;
  const acts = h('div', { className: 'so-acts' },
    h('button', { type: 'button', className: 'so-share', onClick: () => { void share(); } }, Glyph('Share2', 18), h('span', null, T.share)),
    h('a', { href: v.url, target: '_blank', rel: 'noopener noreferrer' }, Glyph('ArrowUpRight', 18), h('span', null, T.see(T.on[platform]))));
  const others = look === 'wide' ? items.map((o, i) => ({ o, i })).filter((x) => x.i !== at && S.plays(x.o)).slice(0, MORE) : [];
  const player = video ? h('div', { className: 'so-player', 'data-framed': S.playerOf(v, platform)?.how === 'frame' && platform === 'instagram' ? 'page' : undefined, style: { '--so-r': String(ratio) } as React.CSSProperties }, h(Play, { key: v.id, v, platform, poster: pics[0] || '' })) : null;
  const text = h('p', { className: 'so-text', 'data-size': look === 'words' ? (said.words.length > 320 ? 'small' : said.words.length > 140 ? 'mid' : 'large') : undefined }, said.words);

  return ReactDOM.createPortal(h('div', { className: 'ex so', ref: box, 'data-overlay': '', 'data-look': look },
    h('button', { type: 'button', className: 'so-dim', 'aria-label': T.close, tabIndex: -1, onClick: close }),
    look === 'tall' && pics[0] ? h('img', { className: 'so-behind', src: pics[0], alt: '', 'aria-hidden': 'true', referrerPolicy: 'no-referrer' }) : null,
    h('div', { className: 'so-open', role: 'dialog', 'aria-modal': 'true', 'aria-label': T.of(name, T.on[platform]), style: window.CCLook.colour(who ? who.pageColour : ''), onPointerDown: down, onPointerUp: up, onPointerCancel: () => { from.current = null; } },
      h('div', { className: 'so-top' },
        h('span', { className: 'so-face', 'data-whole': who && window.UI.logoFit(who.kind) === 'contain' ? '' : undefined }, h(window.ExploreKit.Face, { name, photo: window.UI.safeUrl((who && who.profilePhoto) || '') || undefined, size: 44, font: '--ex-fs-15' })),
        h('div', null, h('b', null, name), h('small', null, Glyph(window.MapV2Sheet.SOCIAL_ICONS[platform], 13), [T.on[platform], S.whenOf(v, Date.now())].filter(Boolean).join(', '))),
        rd(T.close, 'X', close, { 'data-back': '' })),
      h('div', { key: v.id, className: 'so-main', ref: card },
        player,
        look === 'post' ? h(Pictures, { list: pics }) : null,
        said.head ? h(look === 'words' ? 'small' : 'b', { className: 'so-head' }, said.head) : null,
        text,
        look === 'wide' ? acts : null,
        others.length ? h('div', { className: 'so-more' }, h('b', null, T.more), others.map(({ o, i }) => h('button', { key: o.id, type: 'button', onClick: () => go(i) },
          h('span', null, o.thumbnail ? h('img', { src: window.UI.safeUrl(o.thumbnail), alt: '', loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer' }) : null, h('i', { 'aria-hidden': 'true' }, Glyph('Play', 14, 'currentColor'))),
          h('b', null, o.title)))) : null),
      look === 'wide' ? null : h('div', { className: 'so-foot' }, steps, acts))), document.body);
}

export { SocialView };
window.SocialView = SocialView;
