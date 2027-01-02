// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — a connected account's posts and videos in Connect's own form (founder, 2027-01-01: "formatting it to our own form")
//  ------------------------------------------------------------------
//    Card         one of them in a sideways row. Every picture keeps its own shape, so nothing is cut; a post with only words wears the
//                 organisation's colour; only what plays has the play disc (a stream that hasn't started doesn't yet). It is a link to the original, and a press opens it here
//    open(shown)  opens one of a list over everything else
//    Host         draws what is open. Once, in shell.tsx. What it draws (social-view.tsx) is fetched when somebody opens the first one
//    wordsOf, shapeOf, playerOf   how each is read: what it says, its shape before its picture is here, and what plays it
//
//  Nothing of a platform's own is made before a press: the row shows a picture, never a player.
//  Words: MapV2Strings.ex.social. Styles: assets/explore.css, "posts and videos of a connected account". Public: window.SocialPosts.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect, useCallback } = React;

export interface Item {
  id: string; kind: string; title: string; url: string; thumbnail?: string | null; published_at?: string | null; starts_at?: string | null;
  /** all of its words, its other pictures, and the file of a video that may play here (migration 239); each only where there is one */
  text?: string; pictures?: string[]; video?: string;
  /** a title of its own, where there is one (a Citizens Post has: citizens-posts.tsx) */
  head?: string;
}
/** One of a list that opens: what it is, whose, and where it was posted. */
export interface Entry extends Item { owner: string; platform: string }
export interface Shown { items: Entry[]; at: number }
export interface Player { how: 'file' | 'frame'; src: string }

const W = () => window.MapV2Strings.ex.social;
const plays = (v: Item) => v.kind !== 'post';
const LABEL_MAX = 40;         // a first line this short, with more under it, is a heading ("Daily Thought")
const WIDE = 16 / 9;
const TALL = 9 / 16;
const POST = 4 / 5;
const clamp = (r: number) => Math.min(WIDE, Math.max(TALL, r));

/** What it says: a short first line with more under it is its heading, and the rest its words. */
function wordsOf(v: Item): { head: string; words: string } {
  const all = (v.text || '').trim() || v.title;
  if (v.head) return { head: v.head, words: all };
  const cut = all.indexOf('\n');
  const first = (cut === -1 ? all : all.slice(0, cut)).trim();
  return cut !== -1 && first.length <= LABEL_MAX ? { head: first, words: all.slice(cut).trim() } : { head: '', words: all };
}
/** Its shape, width over height, until its own picture says. */
const shapeOf = (v: Item, platform: string) => (!plays(v) ? POST : platform === 'youtube' || platform === 'facebook' ? WIDE : TALL);

const YOUTUBE = /^https:\/\/(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|live\/)([A-Za-z0-9_-]{11})(?:[?&#]|$)/;
const INSTAGRAM = /^https:\/\/(?:www\.)?instagram\.com\/(?:[A-Za-z0-9._]+\/)?(p|reel|tv)\/([A-Za-z0-9_-]{1,64})\/?(?:[?#]|$)/;
const FACEBOOK = /^https:\/\/(?:www\.|m\.|web\.)?facebook\.com\//;
const TIKTOK = /^https:\/\/www\.tiktok\.com\/@[A-Za-z0-9._]+\/video\/(\d{5,25})(?:[?#]|$)/;
/** What plays it: the video's own file where there is one, else its platform's own player. null: only its platform can. `unfit`: the file did not play. */
function playerOf(v: Item, platform: string, unfit?: boolean): Player | null {
  if (!plays(v)) return null;
  const file = !unfit && v.video ? window.UI.safeUrl(v.video) : '';
  if (file) return { how: 'file', src: file };
  const frame = (src: string): Player => ({ how: 'frame', src });
  const id = (rule: RegExp, n: number) => { const m = rule.exec(v.url); return m ? m[n] : ''; };
  if (platform === 'youtube') { const k = id(YOUTUBE, 1); return k ? frame('https://www.youtube-nocookie.com/embed/' + k + '?autoplay=1&playsinline=1&rel=0') : null; }
  if (platform === 'tiktok') { const k = id(TIKTOK, 1); return k ? frame('https://www.tiktok.com/player/v1/' + k + '?autoplay=1&rel=0') : null; }
  if (platform === 'instagram') { const k = id(INSTAGRAM, 2); return k ? frame('https://www.instagram.com/' + id(INSTAGRAM, 1) + '/' + k + '/embed/') : null; }
  if (platform === 'facebook' && FACEBOOK.test(v.url)) return frame('https://www.facebook.com/plugins/video.php?show_text=false&href=' + encodeURIComponent(v.url));
  return null;
}

/** "Livestream, starts in 2 hours" or "Yesterday". */
function whenOf(v: Item, now: number): string {
  const T = window.MapV2Time;
  const live = v.kind === 'live_upcoming' || v.kind === 'live_now';
  return (live ? [window.MapV2Strings.sheet.videos.livestream, T.eventStartsIn(v.starts_at, now)] : [T.postedAgo(v.published_at, now)]).filter(Boolean).join(', ');
}

let show: ((s: Shown) => void) | null = null;
function open(s: Shown) { if (show && s.items[s.at]) show(s); }

interface CardProps { item: Item; platform: string; now: number; prefix: string; live?: boolean; flag?: string; source?: string; tone?: string; onOpen?: () => void }
function Card({ item: v, platform, now, prefix, live, flag, source, tone, onOpen }: CardProps) {
  const [shape, setShape] = useState(0);
  const [bad, setBad] = useState('');
  const pic = v.thumbnail && v.thumbnail !== bad ? window.UI.safeUrl(v.thumbnail) : '';
  const said = wordsOf(v);
  const words = said.words;
  const id = prefix + v.id;
  const title = pic || said.head ? said.head || v.title : '';      // words on their own say it all themselves
  const meta = [whenOf(v, now), source].filter(Boolean).join(' \u00b7 ');
  // a new tab, a middle click: the original, as the link says. A plain press: here
  const press = (e: React.MouseEvent) => { if (!onOpen || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); onOpen(); };
  return h(v.url ? 'a' : 'button', {
    className: 'so-card', ...(v.url ? { href: v.url, target: '_blank', rel: 'noopener noreferrer' } : { type: 'button' }), 'data-video': v.kind, 'data-tap': onOpen ? '' : undefined, 'aria-haspopup': onOpen ? 'dialog' : undefined,
    'aria-labelledby': [title ? id + '-t' : id + '-w', id + '-m'].join(' '), onClick: press,
    onPointerDown: onOpen ? () => { window.CCLater.load('social').catch(() => {}); } : undefined,      // on its way while the finger is still down
    style: { ...window.CCLook.colour(tone), '--so-r': String(pic ? shape || shapeOf(v, platform) : POST) },
  },
    h('span', { className: 'so-pic', 'data-words': pic ? undefined : '' },
      pic ? h('img', { src: pic, alt: '', loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer', onError: () => setBad(v.thumbnail || ''),
        onLoad: (e: React.SyntheticEvent<HTMLImageElement>) => { const i = e.currentTarget; if (i.naturalWidth && i.naturalHeight) setShape(clamp(i.naturalWidth / i.naturalHeight)); } })
        : h('span', { id: id + '-w', className: 'so-words', 'data-long': words.length > 180 ? 'very' : words.length > 80 ? 'yes' : undefined }, words),
      plays(v) && v.kind !== 'live_upcoming' ? h('span', { className: 'so-play', 'aria-hidden': 'true' }, h(window.Icon, { name: 'Play', size: 20, fill: 'currentColor' })) : null,
      platform === 'citizens' ? h('span', { className: 'so-crown', 'aria-hidden': 'true' }, h(window.CrownMark, { size: 17 })) : null,
      live || flag ? h('span', { className: 'so-live' }, flag || W().live) : null),
    title ? h('b', { id: id + '-t' }, title) : null, title ? ' ' : null,
    h('small', { id: id + '-m' }, meta));
}

function Host() {
  const [shown, setShown] = useState<Shown | null>(null);
  useEffect(() => { show = setShown; return () => { if (show === setShown) show = null; }; }, []);
  const close = useCallback(() => setShown(null), []);
  const go = useCallback((at: number) => setShown((was) => (was ? { ...was, at } : was)), []);
  return shown ? h(window.CCLater.Page, { name: 'SocialView', group: 'social', over: true, onClose: close, props: { ...shown, go, close } }) : null;
}

export const SocialPosts = { Card, Host, open, wordsOf, shapeOf, playerOf, plays, whenOf };
window.SocialPosts = SocialPosts;
