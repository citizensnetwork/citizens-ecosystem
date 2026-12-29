// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Moments in Explore: a row of bubbles that folds away (founder, 2026-12-29)
//  ------------------------------------------------------------------
//  "Moments to appear as a collapsable row of Bubbles with org (for events) and place (for places) profile pictures", in Explore's
//  pull-up over the map and on its full page. One bubble for each listing with something up: about an event it wears the picture of
//  whoever runs it, about a place the place's own, and what is about nothing in particular is its Contributor's. Gold while something
//  is unseen, grey after; the unseen ones stand first. A press opens the Moment over everything (moment-view.tsx).
//
//  Nothing up, nothing drawn. Folded or not stays on this device. Who has something up: moments-lib.tsx (about). Words:
//  MapV2Strings.ex.moment. Styles: assets/explore.css, "Moments, in a row". Public surface: window.ExploreMoments.
// ════════════════════════════════════════════════════════════════════
import type { Row } from './explore-lib';

const h = React.createElement;
const { useState, useEffect, useMemo } = React;
const SHUT = 'cc_ex_moments_shut';  // one for each of the two: the pull-up is small, so there it starts folded
const PEEK = 4;                     // faces that still show when it is folded

export interface Bubble { row: Row; pic: string; whole: boolean; ring: 'new' | 'seen' }
/** The bubbles for these rows, what is unseen first, and otherwise the newest first. */
export function bubblesOf(rows: Row[]): Bubble[] {
  const M = window.CCMoments;
  const by = new Map(rows.map((r) => [r.key, r]));
  const list = M.about().map((key): Bubble | null => {
    const row = by.get(key);
    if (!row) return null;
    const own = row.type === 'place' && !!row.photo;
    return { row, pic: own ? row.photo : row.pic || row.photo, whole: !own && row.whole && !!row.pic, ring: M.ringAbout(key) || 'seen' };
  }).filter((b): b is Bubble => !!b);
  return list.filter((b) => b.ring === 'new').concat(list.filter((b) => b.ring !== 'new'));
}
const shutNow = (small: boolean) => { try { const kept = window.localStorage.getItem(SHUT + (small ? '_near' : '')); return kept ? kept === '1' : small; } catch { return small; } };

function Moments({ rows, small }: { rows: Row[]; small?: boolean }) {
  const K = window.ExploreKit;
  const W = window.MapV2Strings.ex.moment;
  const [turn, setTurn] = useState(0);
  const [shut, setShut] = useState(() => shutNow(!!small));
  useEffect(() => window.CCMoments.onChange(() => setTurn((n) => n + 1)), []);
  const list = useMemo(() => bubblesOf(rows), [rows, turn]);     // eslint-disable-line react-hooks/exhaustive-deps -- turn: something was seen, went up or ended
  if (!list.length) return null;
  const fold = () => { setShut(!shut); try { window.localStorage.setItem(SHUT + (small ? '_near' : ''), shut ? '0' : '1'); } catch { /* private mode: it holds while the page is open */ } };
  const face = (b: Bubble, size: 'small' | 'title') => h(K.Portrait, { name: b.row.ownerName || b.row.title, photo: b.pic, whole: b.whole, ring: b.ring, size, icon: K.iconOf(b.row), colour: K.colourOf(b.row) });
  return h('div', { className: 'ex-moments', 'data-moments': shut ? 'shut' : 'open' },
    h('button', { type: 'button', className: 'ex-moments-top', 'aria-expanded': !shut, onClick: fold },
      h('b', null, W.row), shut ? h('span', { className: 'ex-moments-peek', 'aria-hidden': 'true' }, list.slice(0, PEEK).map((b) => h(React.Fragment, { key: b.row.key }, face(b, 'small')))) : null,
      h('small', null, W.up(list.length)), h(window.Icon, { name: shut ? 'ChevronDown' : 'ChevronUp', size: 18, 'aria-hidden': true })),
    shut ? null : h('div', { className: 'ex-hs ex-moments-row', role: 'group', 'aria-label': W.row }, list.map((b) => h('button', {
      key: b.row.key, type: 'button', className: 'ex-moment', 'data-moment-of': b.row.key, 'aria-label': W.of(b.row.title) + '. ' + W.ring[b.ring], onClick: () => window.MomentView.open(b.row.type, b.row.id),
    }, face(b, 'title'), h('span', null, b.row.title)))));
}

export const ExploreMoments = { Row: Moments, bubblesOf };
window.ExploreMoments = ExploreMoments;
