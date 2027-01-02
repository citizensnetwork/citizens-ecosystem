// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — a course, a playlist or a recording, opened (founder, 2027-01-01; drawing "Courses on Connect")
//  ------------------------------------------------------------------
//  /s/<slug> and /s/<slug>/<part>. One screen for every kind, told apart by what is in it:
//    Course     its picture, what people will learn, its lessons in sections, and where to go on
//    Lesson     one part: the video, recording, words, file or date; its notes, every word of it, and the talk; done, and the next one
//    Playlist   the video, and what is up next
//    Listen     a recording, on its own dark ground: the player, the words to read along, and the chapters
//
//  A video plays in YouTube's own player, made only on a press, with nothing of ours on it and no lesson locked behind another (YouTube's
//  developer policies, III.F.3). A recording of ours plays in series-sound.tsx and goes on when this page closes.
//  Fetched with the group 'series' (later.tsx). Words: MapV2Strings.series. Styles: assets/series.css. Tests: series.test.tsx.
//  Public surface: window.SeriesPage.
// ════════════════════════════════════════════════════════════════════
import type { ReactNode, CSSProperties } from 'react';
import type { Kind, Marks, Part, Source, Whole } from './series-lib';
import type { Album } from './series-sound';

const h = React.createElement;
const { useState, useEffect, useMemo, useRef } = React;
const S = window.CCSeries;
const K = window.ExploreKit;
const Sound = window.SeriesSound;
const T = () => window.MapV2Strings.series;
const Glyph = (p: { name: string; size?: number; fill?: string }) => h(window.Icon, { ...p, 'aria-hidden': true });

interface App {
  realUser: { id: string } | null; nav: { page: string; params: { slug?: string; item?: string } };
  go: (page: string, params?: object, opts?: { replace?: boolean; keepScroll?: boolean }) => void; goBack: () => void; showSignIn: () => void;
  shareLink: (nav: { page: string; params: object }) => void; toast: (words: string, tone?: string) => void;
}
interface Seen { app: App; me: string; whole: Whole; kind: Kind; source: Source | null; marks: Marks; slug: string; to: (item?: string, replace?: boolean) => void }

const Round = ({ icon, label, go, size = 20 }: { icon: string; label: string; go: () => void; size?: number }) => h('button', { type: 'button', className: 'ex-rd', 'aria-label': label, onClick: go }, h(Glyph, { name: icon, size }));
function Top({ s, item, children, down }: { s: Seen; item?: string; children?: ReactNode; down?: boolean }) {
  return h('div', { className: 'sr-top' }, h(Round, { icon: down ? 'ChevronDown' : 'ArrowLeft', label: T().back, go: s.app.goBack }), children ? h('span', null, children) : null,
    h(Round, { icon: 'Share2', label: T().share, size: 19, go: () => s.app.shareLink({ page: 'series', params: item ? { slug: s.slug, item } : { slug: s.slug } }) }));
}
const Bar = ({ pct, label }: { pct: number; label: string }) => h('div', { className: 'sr-line', role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': pct }, h('i', { style: { width: pct + '%' } }));
/** Whose it is, and the way to their page. `role`: who teaches or made it, when they said. */
function By({ s, children }: { s: Seen; children?: ReactNode }) {
  const { card, who } = s.whole;
  const go = () => s.app.go('profile', { id: card.contributor });
  return h('div', { className: 'sr-by' }, h('button', { type: 'button', onClick: go }, h(K.Face, { name: card.by || who, photo: window.UI.safeUrl(card.by_logo) || undefined, size: 44, font: '--ex-fs-15', colour: K.toneOf({ category: card.by_category || undefined }) }),
    h('span', { className: 'ex-t' }, h('b', null, who || card.by), who && card.by ? h('small', null, card.by) : null), children ? null : h(Glyph, { name: 'ChevronRight', size: 20 })), children);
}
const Draft = ({ s }: { s: Seen }) => (s.whole.live ? null : h('p', { className: 'sr-draft', role: 'status' }, h('b', null, T().draft), ' ', T().draftWhy));
const report = (s: Seen) => h('div', { className: 'sr-report' }, h(window.CCReport.Action, { targetType: 'series', targetId: s.whole.id, ownerId: s.whole.card.contributor, strings: window.MapV2Strings.report }));
function Talk({ s }: { s: Seen }) {
  return h('div', { className: 'sr-talk' }, h(window.CCEngagement.Comments, { type: 'series', id: s.whole.id, ownerId: s.whole.card.contributor, app: s.app, gate: s.whole.live ? undefined : h('p', { className: 'ex-note' }, T().draftWhy) }));
}
function KeepIt({ s }: { s: Seen }) {
  const [on, flip] = S.useKeep(s.me, s.whole.id);
  const press = async () => {
    if (!s.me) { s.app.showSignIn(); return; }
    const was = on;
    const ok = await flip();
    s.app.toast(!ok ? T().notKept : was ? T().unkept : T().keptSaid, ok ? 'gold' : 'red');
  };
  return h('button', { type: 'button', className: 'ex-pill sr-keep', 'aria-pressed': !!on, disabled: on === null, onClick: () => { void press(); } }, h(Glyph, { name: on ? 'BookmarkCheck' : 'Bookmark', size: 16 }), on ? T().kept : T().keep);
}

// ── a video ─────────────────────────────────────────────────────────
/** The picture, and on a press YouTube's own player in its place. Whatever else was playing stops. */
function Video({ part, onPlay, auto }: { part: Part; onPlay?: () => void; auto?: boolean }) {
  const [on, setOn] = useState(!!auto);
  const title = S.titleOf(part);
  useEffect(() => { if (on) Sound.pause(); }, [on]);
  if (part.yt_gone || !part.youtube_id) return h('div', { className: 'sr-video', 'data-gone': '' }, h('p', null, T().videoGone));
  const player = on ? window.SocialPosts.playerOf({ id: part.youtube_id, kind: 'video', title, url: 'https://www.youtube.com/watch?v=' + part.youtube_id, thumbnail: null, published_at: null }, 'youtube') : null;
  return h('div', { className: 'sr-video' }, player ? h('iframe', { src: player.src, title, 'data-player': 'youtube', allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', allowFullScreen: true, referrerPolicy: 'strict-origin-when-cross-origin' })
    : h('button', { type: 'button', 'aria-label': T().playThis(title), onClick: () => { setOn(true); if (onPlay) onPlay(); } }, h(K.Pic, { src: S.videoPic(part.youtube_id, true), eager: true }), h('span', { className: 'sr-go' }, h(Glyph, { name: 'Play', size: 24, fill: 'currentColor' }))));
}

// ── a recording ─────────────────────────────────────────────────────
function albumOf(s: Seen): Album {
  const { whole } = s;
  const tracks = whole.items.filter((p) => p.kind === 'audio' && p.file_path).map((p) => ({ id: p.id, title: p.title, src: S.fileUrl(p.file_path), seconds: p.seconds || 0 })).filter((t) => !!t.src);
  return { slug: s.slug, title: whole.title, by: whole.who || whole.card.by || '', pic: S.picOf(whole.card), tracks };
}
/** The line somebody drags to another moment, and the two times under it. */
function Seek({ at, of, go, ready }: { at: number; of: number; go: (to: number) => void; ready: boolean }) {
  return h('div', { className: 'sr-seek', style: { '--at': (of ? Math.min(100, (at / of) * 100) : 0) + '%' } as CSSProperties },
    h('input', { type: 'range', min: 0, max: Math.max(1, Math.floor(of)), step: 1, value: Math.floor(at), disabled: !ready || !of, 'aria-label': T().place, 'aria-valuetext': T().placeOf(S.clock(at), S.clock(of)), onChange: (e: React.ChangeEvent<HTMLInputElement>) => go(Number(e.target.value)) }),
    h('div', null, h('span', null, S.clock(at)), h('span', null, S.clock(of))));
}
/** The buttons of a recording, for the one that is `part`. Until it is pressed, whatever plays elsewhere goes on. */
function Player({ s, part }: { s: Seen; part: Part }) {
  const now = Sound.use();
  const album = useMemo(() => albumOf(s), [s.whole, s.slug]);   // eslint-disable-line react-hooks/exhaustive-deps
  const i = album.tracks.findIndex((t) => t.id === part.id);
  const mine = !!now.album && !!now.album.tracks[now.i] && now.album.tracks[now.i].id === part.id;
  const left = s.marks[part.id] && !s.marks[part.id].done ? s.marks[part.id].at : 0;
  const at = mine ? now.at : left;
  const of = mine && now.of ? now.of : part.seconds || 0;
  const on = mine && now.on;
  useEffect(() => { Sound.listener(s.me); }, [s.me]);
  const press = () => { if (mine) Sound.toggle(); else if (i !== -1) Sound.play(album, i, left); };
  const small = (icon: string, word: string, label: string, go: () => void, off?: boolean) => h('button', { type: 'button', className: 'sr-small', 'aria-label': label, disabled: off, onClick: go }, h(Glyph, { name: icon, size: 22 }), h('span', { 'aria-hidden': 'true' }, word));
  return h('div', { className: 'sr-player' },
    h(Seek, { at, of, ready: mine, go: Sound.seek }),
    h('div', { className: 'sr-ctl' },
      small('Gauge', Sound.speedOf(now), T().speed(Sound.speedOf(now)), Sound.faster),
      small('RotateCcw', String(Sound.BACK), T().backBy(Sound.BACK), () => Sound.skip(-Sound.BACK), !mine),
      h('button', { type: 'button', className: 'sr-big', 'aria-label': on ? T().pause : T().playThis(part.title), disabled: i === -1, onClick: press }, h(Glyph, { name: on ? 'Pause' : 'Play', size: 27, fill: 'currentColor' })),
      small('RotateCw', String(Sound.ON), T().onBy(Sound.ON), () => Sound.skip(Sound.ON), !mine),
      small('Moon', Sound.sleepOf(now), T().sleep(Sound.sleepOf(now)), Sound.sleepy)),
    mine && now.stuck ? h('p', { className: 'ex-note', role: 'status' }, T().stuck) : null);
}
/** Every word of one part, read when it is asked for. */
function useWords(id: string, want: boolean) {
  const [words, setWords] = useState<string | null>(null);
  useEffect(() => {
    setWords(null);
    if (!want) return undefined;
    let on = true;
    S.readWords(id).then((w) => { if (on) setWords(w); }, () => { if (on) setWords(''); });
    return () => { on = false; };
  }, [id, want]);
  return words;
}
/** A number at the start of a verse, as in "1 In the beginning", small and gold. Anything else is as it was written. */
const VERSE = /(^|\n|\s)(\d{1,3})\s+(?=[^\d\s])/g;
function Read({ words, verses }: { words: string; verses: boolean }) {
  const bits: ReactNode[] = [];
  let from = 0;
  if (verses) for (const m of words.matchAll(VERSE)) { const at = (m.index || 0) + m[1].length; bits.push(words.slice(from, at), h('sup', { key: at }, m[2])); from = at + m[2].length; }
  bits.push(words.slice(from));
  return h('div', { className: 'sr-read', tabIndex: 0, role: 'region', 'aria-label': T().alone }, ...bits);
}

function Listen({ s }: { s: Seen }) {
  const { whole, kind, source, marks, app } = s;
  const now = Sound.use();
  const list = whole.items;
  const playing = now.album && now.album.slug === s.slug ? now.album.tracks[now.i].id : '';
  const next = S.standing(list, marks).next;
  const at = list.find((p) => p.id === app.nav.params.item) || list.find((p) => p.id === playing) || list[next] || list[0];
  // the next chapter begins by itself: the page goes with it, unless somebody is looking at another one
  const was = useRef(playing);
  useEffect(() => { if (playing && was.current && playing !== was.current && at.id === was.current) s.to(playing, true); was.current = playing; }, [playing]);   // eslint-disable-line react-hooks/exhaustive-deps
  const words = useWords(at.id, true);
  const credit = source ? source.credit + (source.asks_who ? ' ' + whole.source_who : '') : '';
  const pick = (p: Part) => { s.to(p.id, true); if (now.on && playing) { const album = albumOf(s); Sound.play(album, album.tracks.findIndex((t) => t.id === p.id), marks[p.id] && !marks[p.id].done ? marks[p.id].at : 0); } };
  const numbered = list.every((p, i) => new RegExp('(^|\\D)' + (i + 1) + '$').test(p.title));
  return h(React.Fragment, null, h(Top, { s, item: at.id, down: true }, whole.who ? T().reads(whole.who) : whole.card.by),
    h('div', { className: 'sr-in' }, h(Draft, { s }),
      h('div', { className: 'sr-cov' }, h(window.SeriesCover, { card: whole.card, kind, large: true }), h('span', null, credit ? h('small', null, credit) : null, h('b', null, whole.title))),
      h('h1', { className: 'sr-h1', 'data-mid': '' }, at.title), h('p', { className: 'sr-sub', 'data-mid': '' }, whole.card.by),
      h(Player, { key: at.id, s, part: at }),
      words ? h(Read, { key: 'w' + at.id, words, verses: !!source && !source.asks_who && source.key !== 'own' }) : null,
      at.body ? h('p', { className: 'sr-note' }, at.body) : null,
      list.length > 1 ? h(React.Fragment, null, h('div', { className: 'sr-sec' }, h('h2', null, kind.parts.charAt(0).toUpperCase() + kind.parts.slice(1)), h('small', null, list.length)),
        numbered ? h('div', { className: 'sr-nums' }, list.map((p, i) => h('button', { key: p.id, type: 'button', 'aria-pressed': p.id === at.id, 'data-done': marks[p.id] && marks[p.id].done ? '' : undefined, 'aria-label': marks[p.id] && marks[p.id].done ? T().isDone(p.title) : p.title, onClick: () => pick(p) }, i + 1)))
          : list.map((p) => h(Row, { key: p.id, s, p, here: p.id === at.id, go: () => pick(p) }))) : null,
      h('div', { className: 'sr-foot' }, h(By, { s }, h(KeepIt, { s }))), whole.about ? h('p', { className: 'sr-note' }, whole.about) : null,
      whole.talk ? h(React.Fragment, null, h('div', { className: 'sr-sec' }, h('h2', null, T().talk)), h(Talk, { s })) : null, report(s)));
}

// ── a list of parts ─────────────────────────────────────────────────
function under(p: Part, whole: Whole) {
  const e = p.event_id ? whole.events[p.event_id] : null;
  if (e) return e.status === 'cancelled' ? T().off : [window.MapV2Time.dateLine(e.date), e.location].filter(Boolean).join(', ');
  const long = S.span(p.seconds);
  return p.kind === 'text' ? T().read : p.kind === 'file' ? T().file : long;
}
/** `on`: it has been pressed, so its player is open. */
function Row({ s, p, here, on, go, wide }: { s: Seen; p: Part; here?: boolean; on?: boolean; go: () => void; wide?: boolean }) {
  const done = !!(s.marks[p.id] && s.marks[p.id].done);
  const title = S.titleOf(p, s.whole.events);
  const sub = on ? T().playing : under(p, s.whole);
  return h('button', { type: 'button', className: 'sr-part', 'data-part': p.id, 'aria-current': here ? 'true' : undefined, 'aria-label': done ? T().isDone(title) : undefined, onClick: go },
    wide ? h('span', { className: 'sr-thumb' }, h(K.Pic, { src: p.yt_gone ? '' : S.videoPic(p.youtube_id) })) : h('span', { className: 'sr-ic', 'data-done': done ? '' : undefined }, h(Glyph, { name: done ? 'Check' : S.PART_ICON[p.kind], size: 18 })),
    h('span', { className: 'ex-t' }, h('b', null, title), sub ? h('small', null, sub) : null));
}

// ── a playlist ──────────────────────────────────────────────────────
function Playlist({ s }: { s: Seen }) {
  const { whole, app, marks } = s;
  const list = whole.items;
  // where they were last, else the first one
  const last = list.filter((p) => !!marks[p.id]).sort((a, b) => marks[b.id].when.localeCompare(marks[a.id].when))[0];
  const at = list.find((p) => p.id === app.nav.params.item) || last || list[0];
  const [pressed, setPressed] = useState('');
  const seen = (p: Part) => { void S.mark(s.me, p.id, 0); };
  const pick = (p: Part) => { setPressed(p.id); s.to(p.id, true); seen(p); window.scrollTo({ top: 0 }); };
  return h(React.Fragment, null, h(Top, { s, item: app.nav.params.item }), h('div', { className: 'sr-stay' }, h(Video, { key: at.id, part: at, auto: pressed === at.id, onPlay: () => { setPressed(at.id); seen(at); } })),
    h('div', { className: 'sr-in' }, h(Draft, { s }), h('h1', { className: 'sr-h1', 'data-small': '' }, S.titleOf(at)),
      h(By, { s }, h(KeepIt, { s })),
      h('p', { className: 'sr-sub' }, whole.title + ', ' + T().of(list.indexOf(at) + 1, list.length)), whole.about ? h('p', { className: 'sr-note' }, whole.about) : null,
      at.body ? h('p', { className: 'sr-note' }, at.body) : null,
      list.length > 1 ? h(React.Fragment, null, h('div', { className: 'sr-sec' }, h('h2', null, T().upNext)), list.map((p) => h(Row, { key: p.id, s, p, wide: true, here: p.id === at.id, on: p.id === at.id && pressed === at.id, go: () => pick(p) }))) : null,
      whole.talk ? h(React.Fragment, null, h('div', { className: 'sr-sec' }, h('h2', null, T().talk)), h(Talk, { s })) : null, report(s)));
}

// ── a course ────────────────────────────────────────────────────────
function Course({ s }: { s: Seen }) {
  const { whole, kind, marks } = s;
  const list = whole.items;
  const at = S.standing(list, marks);
  const long = S.span(whole.card.seconds);
  const go = at.next === -1 ? 0 : at.next;
  const words = at.all ? T().once : at.begun ? T().carryOn(kind.part, go + 1) : T().start;
  return h(React.Fragment, null,
    h('div', { className: 'sr-hero' }, h(window.SeriesCover, { card: whole.card, kind, large: true }), h('i', { 'aria-hidden': 'true' }), h(Top, { s })),
    h('div', { className: 'sr-in', 'data-up': '' }, h('h1', { className: 'sr-h1' }, whole.title), whole.about ? h('p', { className: 'sr-sub' }, whole.about) : null,
      h('div', { className: 'sr-facts' }, h('span', null, h(Glyph, { name: S.iconOf(kind), size: 15 }), T().count(list.length, kind.part, kind.parts)), long ? h('span', null, h(Glyph, { name: 'Clock', size: 15 }), long) : null, h('span', null, T().free)),
      h(Draft, { s }),
      list.length ? h('button', { type: 'button', className: 'ex-btn', onClick: () => s.to(list[go].id) }, h(Glyph, { name: 'Play', size: 17, fill: 'currentColor' }), words) : null,
      at.begun ? h(Bar, { pct: at.pct, label: whole.title }) : null,
      h(By, { s }),
      whole.learn.length ? h('div', { className: 'sr-learns' }, h('h2', null, T().learn), h('ul', { role: 'list' }, whole.learn.map((l) => h('li', { key: l }, h(Glyph, { name: 'Check', size: 17 }), l)))) : null,
      list.map((p, i) => h(React.Fragment, { key: p.id }, p.section && (i === 0 || list[i - 1].section !== p.section) ? h('div', { className: 'sr-sec' }, h('h2', null, p.section)) : null, h(Row, { s, p, go: () => s.to(p.id) }))),
      whole.talk ? h(React.Fragment, null, h('div', { className: 'sr-sec' }, h('h2', null, T().talk)), h(Talk, { s })) : null,
      h('div', { className: 'sr-foot' }, h(KeepIt, { s }), report(s))));
}
/** Where a Bible reference can be read: one press away, in a version anybody may read. */
const bible = (ref: string) => 'https://www.biblegateway.com/passage/?version=WEB&search=' + encodeURIComponent(ref);
type Tab = 'notes' | 'words' | 'talk';
function Lesson({ s, part }: { s: Seen; part: Part }) {
  const { whole, marks, app } = s;
  const list = whole.items;
  const i = list.indexOf(part);
  const title = S.titleOf(part, whole.events);
  const done = !!(marks[part.id] && marks[part.id].done);
  const words = useWords(part.id, part.kind === 'video' || part.kind === 'audio');
  const [tab, setTab] = useState<Tab>('notes');
  const tabs: Tab[] = ([part.kind !== 'text' && (part.body || part.refs.length) ? 'notes' : '', words ? 'words' : '', whole.talk ? 'talk' : ''] as (Tab | '')[]).filter((t): t is Tab => !!t);
  const now = tabs.indexOf(tab) !== -1 ? tab : tabs[0];
  const [busy, setBusy] = useState(false);
  const flip = async () => {
    if (!s.me) { app.showSignIn(); return; }
    setBusy(true);
    const ok = await S.mark(s.me, part.id, 0, !done);
    setBusy(false);
    if (!ok) app.toast(T().notKept, 'red');
  };
  const e = part.event_id ? whole.events[part.event_id] : null;
  const file = part.kind === 'file' ? S.fileUrl(part.file_path) : '';
  const refs = part.refs.length ? h('div', { className: 'sr-refs' }, part.refs.map((r) => h('a', { key: r, className: 'ex-pill', href: bible(r), target: '_blank', rel: 'noopener noreferrer' }, h(Glyph, { name: 'BookOpen', size: 15 }), r))) : null;
  return h(React.Fragment, null, h(Top, { s, item: part.id }, T().of(i + 1, list.length)),
    part.kind === 'video' ? h(Video, { key: part.id, part, onPlay: () => { if (!done) void S.mark(s.me, part.id, 0); } }) : null,
    h('div', { className: 'sr-in' }, h(Draft, { s }), h('h1', { className: 'sr-h1', 'data-small': '' }, title), h('p', { className: 'sr-sub' }, under(part, whole)),
      part.kind === 'audio' ? h(Player, { key: part.id, s, part }) : null,
      part.kind === 'text' ? h(React.Fragment, null, h('p', { className: 'sr-note' }, part.body), refs) : null,
      file ? h('a', { className: 'sr-opt', href: file, target: '_blank', rel: 'noopener noreferrer' }, h(Glyph, { name: 'FileText', size: 20 }), h('span', { className: 'ex-t' }, h('b', null, T().openFile), h('small', null, T().file)), h(Glyph, { name: 'ArrowUpRight', size: 18 })) : null,
      e ? h('button', { type: 'button', className: 'sr-opt', onClick: () => app.go('event', { id: e.id }) }, h(Glyph, { name: 'CalendarDays', size: 20 }), h('span', { className: 'ex-t' }, h('b', null, T().seeEvent), h('small', null, e.title)), h(Glyph, { name: 'ChevronRight', size: 18 })) : null,
      tabs.length > 1 ? h('div', { className: 'sr-tabs', role: 'tablist', 'aria-label': T().tabsLabel }, tabs.map((t) => h('button', { key: t, type: 'button', role: 'tab', id: 'sr-tab-' + t, 'aria-controls': 'sr-panel', 'aria-selected': t === now, tabIndex: t === now ? 0 : -1, onClick: () => setTab(t),
        onKeyDown: (k: React.KeyboardEvent<HTMLButtonElement>) => { const by = k.key === 'ArrowRight' ? 1 : k.key === 'ArrowLeft' ? -1 : 0; if (!by) return; const to = tabs[(tabs.indexOf(t) + by + tabs.length) % tabs.length]; setTab(to); document.getElementById('sr-tab-' + to)?.focus(); } }, T().tabs[t]))) : null,
      now ? h('div', { id: 'sr-panel', key: now, role: tabs.length > 1 ? 'tabpanel' : undefined, 'aria-labelledby': tabs.length > 1 ? 'sr-tab-' + now : undefined },
        now === 'notes' ? h(React.Fragment, null, part.body ? h('p', { className: 'sr-note' }, part.body) : null, refs) : now === 'words' ? h('p', { className: 'sr-note' }, words) : h(Talk, { s })) : null,
      h('div', { className: 'sr-end' }, h('button', { type: 'button', className: done ? 'ex-pill' : 'ex-btn', 'aria-pressed': done, disabled: busy, onClick: () => { void flip(); } }, h(Glyph, { name: 'Check', size: 18 }), done ? T().done : T().markDone),
        list[i + 1] ? h(Round, { icon: 'ArrowRight', label: T().next, go: () => s.to(list[i + 1].id, true) }) : null),
      s.me ? null : h('button', { type: 'button', className: 'ex-link', onClick: app.showSignIn }, T().signIn)));
}

// ── the page ────────────────────────────────────────────────────────
type State = { slug: string; at: 'waiting' | 'none' | 'failed' } | { slug: string; at: 'here'; whole: Whole; kind: Kind; source: Source | null };
function SeriesPage() {
  const app = window.useApp() as unknown as App;
  const slug = app.nav.params.slug || '';
  const me = app.realUser ? app.realUser.id : '';
  const [state, setState] = useState<State>({ slug, at: 'waiting' });
  const [again, setAgain] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let on = true;
    setState({ slug, at: 'waiting' });
    Promise.all([S.read(slug), S.readLists()]).then(([whole, lists]) => {
      if (!on) return;
      const kind = whole && lists.kinds.find((k) => k.key === whole.kind);
      if (!whole || !kind) { setState({ slug, at: 'none' }); return; }
      document.title = window.CC_ROUTES.titleFor({ page: 'series', params: { slug } }, whole.title);
      setState({ slug, at: 'here', whole, kind, source: lists.sources.find((x) => x.key === whole.source) || null });
    }, () => { if (on) setState({ slug, at: 'failed' }); });
    return () => { on = false; };
  }, [slug, me, again]);
  const ids = useMemo(() => (state.at === 'here' ? state.whole.items.map((i) => i.id) : []), [state]);
  const marks = S.useMarks(me, ids);
  const item = app.nav.params.item;
  // a part opens at its top
  useEffect(() => { if (box.current) box.current.scrollTop = 0; }, [slug, item]);
  const frame = (children: ReactNode, look: string) => h('div', { ref: box, className: 'ex sr', 'data-screen': 'series', 'data-look': look, 'data-dark': look === 'listen' ? '' : undefined }, h('div', { className: 'sr-page' }, children));
  if (state.slug !== slug || state.at === 'waiting') return frame(h(window.CrownWheel, { label: window.MapV2Strings.later.waiting }), 'waiting');
  if (state.at !== 'here') {
    return frame(h('div', { className: 'sr-none' }, h('p', { role: 'status' }, state.at === 'none' ? T().gone : T().failed),
      state.at === 'failed' ? h(K.Btn, { words: T().again, go: () => setAgain((n) => n + 1) }) : null, h(K.Btn, { words: T().back, quiet: true, go: app.goBack })), 'none');
  }
  const { whole, kind, source } = state;
  const s: Seen = { app, me, whole, kind, source, marks, slug, to: (to, replace) => app.go('series', to ? { slug, item: to } : { slug }, { replace: !!replace, keepScroll: !!replace && kind.key !== 'course' }) };
  const only = (k: Part['kind']) => whole.items.length > 0 && whole.items.every((p) => p.kind === k);
  const part = item ? whole.items.find((p) => p.id === item) : undefined;
  // what it looks like follows from what can be in it, so a kind added to the database later has a page too
  if (kind.item_kinds.length === 1 && only('video')) return frame(h(Playlist, { s }), 'playlist');
  if (kind.item_kinds.length === 1 && only('audio')) return frame(h(Listen, { s }), 'listen');
  return part ? frame(h(Lesson, { key: part.id, s, part }), 'lesson') : frame(h(Course, { s }), 'course');
}

export { SeriesPage };
window.SeriesPage = SeriesPage;
