// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Citizens Posts: what an organisation posts on Connect itself (founder, 2027-01-02)
//  ------------------------------------------------------------------
//  "Could we adapt it to the quality of the other posts found in the other socials with a bit of the Citizens branding and styling on it."
//  The cards are the socials' own (social-posts.tsx), with the crown where a platform's play disc would be.
//
//    Row           the sideways row, folded until it is opened, on a Contributor's page and on their one place
//    card          one card of it, for a row that is drawn elsewhere (pull-up.tsx)
//    open(post)    opens one over everything else, and the rest of that page's posts under it (posts-view.tsx)
//    openLinked    the same for a link somebody was sent (/c/<slug>/posts/<id>), once
//    Host          draws what is open. Once, in shell.tsx. posts-view.tsx is fetched when somebody opens the first one
//    listOf, picturesOf, postedAt, linkify    how a post is read; pure, for the tests
//
//  Words: MapV2Strings.ex.posts. Styles: assets/explore.css, "Citizens Posts". Public: window.CitizensPosts.
// ════════════════════════════════════════════════════════════════════
import type { Item } from './social-posts';

const h = React.createElement;
const { useState, useEffect, useCallback } = React;

/** One of their own posts, as store.tsx keeps it (news_posts). */
export interface Post { id: string; contributorId: string; title?: string; body?: string; date?: string; createdAt?: string; image?: string | null; media?: { url: string; alt?: string }[] | null; momentLive?: boolean }
export interface Owner { id: string; slug?: string | null; name?: string; pageColour?: string }

const PICTURES = 10;
const W = () => window.MapV2Strings.ex.posts;

/** When it was posted. The day is the organisation's to choose; the hour counts only while it is still that day. */
function postedAt(p: Post): string {
  const made = new Date(p.createdAt || '');
  const day = Number.isFinite(made.getTime()) ? [made.getFullYear(), made.getMonth() + 1, made.getDate()].map((n) => String(n).padStart(2, '0')).join('-') : '';
  return day && (!p.date || p.date === day) ? p.createdAt || '' : p.date || '';
}
/** Everything one organisation posted here, newest first. */
function listOf(posts: Post[] | null | undefined, owner: string): Post[] {
  const key = (p: Post) => (p.date || '') + ' ' + (p.createdAt || '');
  return (posts || []).filter((p) => p && !!owner && p.contributorId === owner).sort((a, b) => key(b).localeCompare(key(a)));
}
function picturesOf(p: Post): { url: string; alt: string }[] {
  const all = p.media && p.media.length ? p.media : [{ url: p.image || '', alt: '' }];
  return all.map((m) => ({ url: window.UI.safeUrl(m.url) || '', alt: m.alt || '' })).filter((m) => m.url).slice(0, PICTURES);
}

// A bare https URL becomes a link. Trailing punctuation stays in the sentence.
// Anything safeUrl refuses, and every other scheme, stays plain text. Never HTML.
function linkify(text: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(/https:\/\/[^\s<>"]+/g)) {
    const url = m[0].replace(/[.,;:!?)]+$/, '');
    const safe = window.UI.safeUrl(url);
    if (!safe) continue;
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(h('a', { key: m.index, href: safe, target: '_blank', rel: 'noopener noreferrer' }, url));
    last = m.index + url.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Its own address on Connect, or '' for one that has none (sample data). */
function addressOf(p: Post, owner: Owner | null | undefined): string {
  const R = window.CC_ROUTES;
  const path = R.pathFor({ page: 'profile', params: { id: p.contributorId, post: p.id } }, { slugFor: () => (owner && owner.slug) || null });
  return path && path.endsWith(p.id.toLowerCase()) ? R.appUrl(path) : '';
}

function card(p: Post, owner: Owner | null | undefined, now: number, prefix: string) {
  const first = picturesOf(p)[0];
  const item: Item = { id: p.id, kind: 'post', title: p.title || '', head: p.title || '', text: p.body || p.title || '', url: addressOf(p, owner), thumbnail: first ? first.url : null, published_at: postedAt(p) };
  return h(window.SocialPosts.Card, { item, platform: 'citizens', now, prefix, source: W().on, tone: window.CCLook.toneOf(owner), flag: p.momentLive ? window.MapV2Strings.sheet.cp.momentLive : undefined, onOpen: () => open(p) });
}

function Row({ posts, owner, title, id, begin }: { posts: Post[]; owner: Owner | null | undefined; title: string; id: string; begin?: boolean }) {
  const P = window.MapV2Strings.explore.panel;
  const now = Date.now();
  return h('div', { 'data-mv2': 'cp-strip', 'data-social': 'citizens' },
    h(window.MapV2Row.Fold, { icon: 'Crown', title, level: 'h2', begin, children: () => h(window.MapV2Row.Row, {
      items: posts, idPrefix: id, nav: 'float', keyOf: (p: Post) => p.id, render: (p: Post) => card(p, owner, now, id + '-'),
      strings: { label: title, scrollLeft: P.scrollLeft, scrollRight: P.scrollRight },
    }) }));
}

interface Shown { owner: string; post: string }
let show: ((s: Shown) => void) | null = null;
function open(p: Post) { if (show) show({ owner: p.contributorId, post: p.id }); }

const linked = new Set<string>();
/** The post a link names, once it is here. Coming Back to the page later doesn't open it a second time. */
function openLinked(posts: Post[] | null | undefined, owner: string, post: unknown) {
  if (typeof post !== 'string' || linked.has(post)) return;
  const p = listOf(posts, owner).find((x) => x.id === post);
  if (!p || !show) return;
  linked.add(post);
  open(p);
}

function Host() {
  const [shown, setShown] = useState<Shown | null>(null);
  useEffect(() => { show = setShown; return () => { if (show === setShown) show = null; }; }, []);
  const close = useCallback(() => setShown(null), []);
  return shown ? h(window.CCLater.Page, { name: 'PostsView', group: 'social', over: true, onClose: close, props: { ...shown, close } }) : null;
}

export const CitizensPosts = { Row, Host, card, open, openLinked, listOf, picturesOf, postedAt, linkify };
window.CitizensPosts = CitizensPosts;
