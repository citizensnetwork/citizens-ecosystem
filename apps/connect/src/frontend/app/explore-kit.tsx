// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Explore, the parts it is drawn from (founder's drawing, approved 2026-12-26)
//  ------------------------------------------------------------------
//  One component for each shape in the drawing: a head, lines, dates, faces, pills, chips, cards, a cover, the send bar, a sheet.
//  They only draw: what is in them is worked out in explore-lib. Used by the page (connect-explore), its sheets (explore-sheets)
//  and the pull-up (explore-near), so the three look like one thing.
//
//  Words: MapV2Strings.ex. Styles: assets/explore.css. Icons: the drawing's own line paths. Public surface: window.ExploreKit.
// ════════════════════════════════════════════════════════════════════
import type { ReactNode, CSSProperties, RefObject } from 'react';
import type { Row, Stat, Kind } from './explore-lib';
import type { Entry } from './social-posts';
import type { Tones } from './look';

const h = React.createElement;
const { useState, useRef, useEffect, useId } = React;
const W = window.MapV2Strings.ex;

const IC = {
  pin: 'M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0M9 10a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  search: 'M21 21l-4.34-4.34M3 11a8 8 0 1 0 16 0a8 8 0 1 0-16 0',
  sliders: 'M10 5H3M12 19H3M14 3v4M16 17v4M21 12h-9M21 19h-5M21 5h-7M8 10v4M8 12H3',
  cal: 'M8 2v3M16 2v3M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM3 9h18M8 13h.01M12 13h.01M16 13h.01M8 17h.01M12 17h.01',
  clock: 'M12 6v6l4 2M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0',
  heart: 'M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5',
  save: 'M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z',
  map: 'M15 6V21M15 6L21 3V18L15 21M15 6L9 3M15 21L9 18M9 18L3 21V6L9 3M9 18V3',
  nav: 'M3 11 22 2 13 21 11 13Z',
  share: 'M15 5a3 3 0 1 0 6 0a3 3 0 1 0-6 0M3 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M15 19a3 3 0 1 0 6 0a3 3 0 1 0-6 0M8.59 13.51L15.42 17.49M15.41 6.51L8.59 10.49',
  eye: 'M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  check: 'M20 6 9 17l-5-5',
  down: 'M6 9l6 6 6-6',
  plus: 'M5 12h14M12 5v14',
  music: 'M9 18V5l12-2v13M3 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0M15 16a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  store: 'M3.5 9 5.2 4.6C5.4 4 5.9 3.7 6.5 3.7H17.5C18.1 3.7 18.6 4 18.8 4.6L20.5 9M3.5 9H20.5M3.5 9C3.5 10.4 4.6 11.5 6 11.5S8.5 10.4 8.5 9C8.5 10.4 9.6 11.5 11 11.5H13C14.4 11.5 15.5 10.4 15.5 9C15.5 10.4 16.6 11.5 18 11.5S20.5 10.4 20.5 9M5 11.3V20.3H19V11.3M10 20.3V16.3C10 15.7 10.4 15.3 11 15.3H13C13.6 15.3 14 15.7 14 16.3V20.3',
  mic: 'M12 19v3M19 10v2a7 7 0 0 1-14 0v-2M12 2a3 3 0 0 1 3 3v7a3 3 0 0 1-6 0V5a3 3 0 0 1 3-3z',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 3.128a4 4 0 0 1 0 7.744M22 21v-2a4 4 0 0 0-3-3.87M5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0',
  help: 'M11 12h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 14M7 18l1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9M2 13l6 6',
  book: 'M12 5v16M20 19a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2h-4a5 5 0 0 0-4 2 5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4a5 5 0 0 1 4 2 5 5 0 0 1 4-2z',
  food: 'M16 2l-2.3 2.3a3 3 0 0 0 0 4.2l1.8 1.8a3 3 0 0 0 4.2 0L22 8M15 15 3.3 3.3a4.2 4.2 0 0 0 0 6l7.3 7.3c.7.7 2 .7 2.8 0L15 15Zm0 0 7 7M2.1 21.8l6.4-6.3M19 5l-7 7',
  church: 'M10 9h4M12 7v5M14 21v-3a2 2 0 0 0-4 0v3M18 9l3.52 2.147a1 1 0 0 1 .48.854V19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6.999a1 1 0 0 1 .48-.854L6 9M6 21V7a1 1 0 0 1 .376-.782l5-3.999a1 1 0 0 1 1.249.001l5 4A1 1 0 0 1 18 7v14',
  shirt: 'M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z',
  horn: 'M11 6a13 13 0 0 0 8.4-2.8A1 1 0 0 1 21 4v12a1 1 0 0 1-1.6.8A13 13 0 0 0 11 14H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM6 14a12 12 0 0 0 2.4 7.2 2 2 0 0 0 3.2-2.4A8 8 0 0 1 10 14M8 6v8',
  coffee: 'M10 2v2M14 2v2M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1M6 2v2',
  bag: 'M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4ZM3 6h18M16 10a4 4 0 0 1-8 0',
  tent: 'M3.5 21 14 3M20.5 21 10 3M15.5 21 12 15l-3.5 6M2 21h20',
  run: 'M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0ZM20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0ZM16 17h4M4 13h4',
  palette: 'M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2zM13 6.5a.5.5 0 1 0 1 0a.5.5 0 1 0-1 0M17 10.5a.5.5 0 1 0 1 0a.5.5 0 1 0-1 0M8 7.5a.5.5 0 1 0 1 0a.5.5 0 1 0-1 0M6 12.5a.5.5 0 1 0 1 0a.5.5 0 1 0-1 0',
  pulse: 'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7ZM3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27',
  hands: 'M19.414 14.414C21 12.828 22 11.5 22 9.5a5.5 5.5 0 0 0-9.591-3.676.6.6 0 0 1-.818.001A5.5 5.5 0 0 0 2 9.5c0 2.3 1.5 4 3 5.5l5.535 5.362a2 2 0 0 0 2.879.052 2.12 2.12 0 0 0-.004-3 2.124 2.124 0 1 0 3-3 2.124 2.124 0 0 0 3.004 0 2 2 0 0 0 0-2.828l-1.881-1.882a2.41 2.41 0 0 0-3.409 0l-1.71 1.71a2 2 0 0 1-2.828 0 2 2 0 0 1 0-2.828l2.823-2.762',
  flower: 'M9 8a3 3 0 1 1 6 0 3 3 0 1 1-6 0M12 11v11M12 22c4.2 0 7-1.667 7-5-4.2 0-7 1.667-7 5ZM12 22c-4.2 0-7-1.667-7-5 4.2 0 7 1.667 7 5Z',
  speaker: 'M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM12 6h.01M8 14a4 4 0 1 0 8 0a4 4 0 1 0-8 0M12 14h.01',
  hall: 'M10 12h4M10 8h4M14 21v-3a2 2 0 0 0-4 0v3M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16',
  bus: 'M8 6v6M15 6v6M2 12h19.6M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3M5 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0M9 18h5M14 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  camera: 'M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4zM9 13a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  baby: 'M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5M15 12h.01M9 12h.01M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0',
  list: 'M9 4h6v3H9zM9 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-3M9 12h6M9 16h6',
  globe: 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20',
  info: 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0M12 16v-4M12 8h.01',
  chat: 'M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719',
  x: 'M18 6 6 18M6 6l12 12',
  back: 'm15 18-6-6 6-6',
  fwd: 'm9 18 6-6-6-6',
  minus: 'M5 12h14',
  play: 'M8 5v14l11-7z',
};
export type IconName = keyof typeof IC;
const Ico = ({ n, s = 20, w = 2 }: { n: IconName; s?: number; w?: number }) => h('svg', {
  width: s, height: s, viewBox: '0 0 24 24', fill: n === 'play' ? 'currentColor' : 'none', stroke: n === 'play' ? 'none' : 'currentColor',
  strokeWidth: w, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }, h('path', { d: IC[n] }));

// ── a listing's own look ────────────────────────────────────────────
const GROUP: Record<string, { colour: string; icon: IconName }> = {
  worship: { colour: 'var(--grp-worship)', icon: 'music' }, serve: { colour: 'var(--grp-serve)', icon: 'help' }, culture: { colour: 'var(--grp-culture)', icon: 'users' },
  learn: { colour: 'var(--grp-learn)', icon: 'book' }, audiences: { colour: 'var(--grp-audiences)', icon: 'users' }, business: { colour: 'var(--ex-business)', icon: 'store' },
};
/** The organisation's own colour where it has one (look.tsx), else that of what it is. */
const colourOf = (r: Row) => r.tone || (GROUP[r.group] ? GROUP[r.group].colour : 'var(--ex-brown)');
/** The same colour for a listing that is not a Row: what stands behind its cover on its card, its listing and its page, so a see-through one looks alike on all. */
const toneOf = (x: { category?: string; kind?: string; pageColour?: string }) => colourOf({ tone: x.pageColour, group: window.MapV2Explore.groupOf(x) || (x.kind === 'business' ? 'business' : '') } as Row);
const iconOf = (r: Row): IconName => (GROUP[r.group] ? GROUP[r.group].icon : r.type === 'event' ? 'cal' : 'pin');
const style = (v: Record<string, string | undefined>) => v as CSSProperties;

/** A picture that is simply not there when it does not load, so a broken image is never shown. */
function Pic({ src, className, eager, colour }: { src: string; className?: string; eager?: boolean; colour?: string }) {
  const [bad, setBad] = useState('');
  if (!src || bad === src) return null;
  return h('img', { src, alt: '', className, style: colour ? style({ backgroundColor: colour }) : undefined, loading: eager ? undefined : 'lazy', decoding: 'async', onError: () => setBad(src) });
}
function Face({ name, photo, size, font, colour, corner }: { name: string; photo?: string; size: number; font: string; colour?: string; corner?: string }) {
  return h('span', { className: 'ex-face', 'aria-hidden': 'true', style: style({ '--face': size + 'px', '--who': colour || 'var(--ex-person)', fontSize: 'var(' + font + ')', borderRadius: corner }) },
    photo ? h(Pic, { src: photo }) : window.UI.initials(name));
}

/** The small gold calendar beside whatever has an event coming up (founder, 2026-12-27). Never without one: `Row.soon`. */
const Soon = ({ s = 16 }: { s?: number }) => h('span', { className: 'ex-soon', role: 'img', 'aria-label': W.soon }, h(Ico, { n: 'cal', s, w: 2.2 }));

/** The profile picture beside a name, with the ring of a Moment round it. With no picture anywhere: the icon of what it is, never a stand-in photo. */
function Portrait({ name, photo, whole, ring, size, icon, colour }: { name: string; photo: string; whole?: boolean; ring?: Row['moment']; size: 'small' | 'title' | 'large'; icon?: IconName; colour?: string }) {
  return h('span', { className: 'ex-portrait', 'data-size': size, 'data-whole': whole ? '' : undefined, 'data-ring': ring || undefined, style: colour ? style({ '--who': colour }) : undefined },
    h('span', null, photo ? null : icon ? h(Ico, { n: icon, s: 26 }) : window.UI.initials(name), h(Pic, { src: photo, eager: true })));
}
/** The picture of a listing: whoever runs it, else its own photo. */
const portraitOf = (r: Row, size: 'small' | 'title') => ({ name: r.ownerName || r.title, photo: r.pic || r.photo, whole: r.whole && !!r.pic, ring: r.moment, size, icon: iconOf(r), colour: colourOf(r) });

// ── words between the parts ─────────────────────────────────────────
/** `dates`: what follows are events, so its name wears the gold calendar. */
function Head({ title, sub, link, go, tight, dates }: { title: string; sub?: string; link?: string; go?: () => void; tight?: boolean; dates?: boolean }) {
  return h('div', { className: 'ex-head', 'data-tight': tight ? '' : undefined },
    h('div', null, h('h2', { className: 'ex-h2' }, dates ? h('span', { className: 'ex-soon', 'aria-hidden': 'true' }, h(Ico, { n: 'cal', s: 20 })) : null, title), sub ? h('p', { className: 'ex-note' }, sub) : null),
    link ? h('button', { type: 'button', className: 'ex-link', onClick: go }, link) : null);
}
const Note = ({ children }: { children?: ReactNode }) => h('p', { className: 'ex-note' }, children);
const Btn = ({ words, go, quiet, disabled }: { words: string; go: () => void; quiet?: boolean; disabled?: boolean }) => h('button', { type: 'button', className: quiet ? 'ex-btn2' : 'ex-btn', onClick: go, disabled }, words);

// ── lines ───────────────────────────────────────────────────────────
export interface Line {
  key: string; title: string; sub?: string; time?: string; pic?: string; icon?: IconName; face?: { name: string; photo?: string; colour?: string };
  tag?: string; on?: boolean; go?: () => void; href?: string;
  colour?: string;                // behind a see-through picture
  soon?: boolean;                 // it has an event coming up
  gold?: boolean;                 // its icon stands for an event
}
const inLine = (l: Line) => [
  l.time ? h('span', { key: 't', className: 'ex-ln-time' }, l.time) : null,
  l.pic ? h(Pic, { key: 'p', src: l.pic, colour: l.colour, className: 'ex-ln-pic' }) : null,
  l.icon && !l.pic ? h('span', { key: 'i', className: 'ex-ln-icon', 'data-gold': l.gold ? '' : undefined }, h(Ico, { n: l.icon })) : null,
  l.face && !l.pic ? h(Face, Object.assign({ key: 'f', size: 48, font: '--ex-fs-15' }, l.face)) : null,
  h('span', { key: 'w', className: 'ex-t' }, h('b', null, l.title, l.soon ? h(Soon, null) : null), l.sub ? h('small', null, l.sub) : null),
  l.tag ? h('span', { key: 'g', className: 'ex-tag' }, l.tag) : null,
  l.on === undefined ? null : h('span', { key: 's', className: 'ex-sw', 'aria-hidden': 'true' }, h('i')),
];
function Lines({ rows }: { rows: Line[] }) {
  return h('div', { className: 'ex-lines' }, rows.map((l) => (l.href
    ? h('a', { key: l.key, className: 'ex-ln', href: l.href, target: '_blank', rel: 'noopener noreferrer' }, inLine(l))
    : l.go ? h('button', { key: l.key, type: 'button', className: 'ex-ln', 'data-line': l.key, role: l.on === undefined ? undefined : 'switch', 'aria-checked': l.on, onClick: l.go }, inLine(l))
      : h('div', { key: l.key, className: 'ex-ln', 'data-line': l.key }, inLine(l)))));
}
/** A listing as a line: its picture, or its logo, or the icon of what it is. */
function lineOf(r: Row, sub: string, go: () => void, time?: string): Line {
  const face = r.type === 'contributor' || r.group === 'business';
  return { key: r.key, title: r.title, sub, time, go, colour: colourOf(r), soon: r.soon, gold: r.type === 'event', pic: r.photo && r.type !== 'contributor' ? r.photo : undefined,
    face: face ? { name: r.title, photo: r.photo, colour: colourOf(r) } : undefined, icon: face ? undefined : iconOf(r) };
}

// ── cards in a row ──────────────────────────────────────────────────
/**
 * A row that goes on sideways. A finger swipes it. A mouse cannot, so on a computer it gets an arrow at each end, there only while
 * the row goes on that way (founder, 2026-12-28). They are the mouse's own: Tab brings each card into sight (`seen`), clear of them, and
 * a screen reader walks the cards, so to both the row is what it was.
 */
function Side({ className, children, ...rest }: { className?: string; children?: ReactNode; role?: string; 'aria-label'?: string; 'data-many'?: string }) {
  const mouse = window.MapV2Explore.useDeskMouse();
  const row = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ prev: false, next: false });
  const n = React.Children.count(children);
  useEffect(() => {
    const el = row.current;
    if (!el || !mouse) return undefined;
    const look = () => {
      const e = window.MapV2Row.edgesOf(el.scrollLeft, el.clientWidth, el.scrollWidth);
      setEnds((was) => (was.prev === !e.start && was.next === !e.end ? was : { prev: !e.start, next: !e.end }));
    };
    look();
    el.addEventListener('scroll', look, { passive: true });
    const watch = new ResizeObserver(look);
    watch.observe(el);
    return () => { el.removeEventListener('scroll', look); watch.disconnect(); };
  }, [mouse, n]);
  const line = h('div', { ...rest, ref: row, className: 'ex-hs' + (className ? ' ' + className : '') }, children);
  if (!mouse) return line;
  const go = (way: number) => () => {
    const el = row.current;
    if (!el) return;
    const [a, b] = Array.from(el.children) as HTMLElement[];
    const step = a && b ? b.offsetLeft - a.offsetLeft : el.clientWidth;
    el.scrollBy({ left: way * window.MapV2Row.pageStep(step, el.clientWidth), behavior: window.MapV2.prefersReducedMotion() ? 'auto' : 'smooth' });
  };
  const arrow = (way: 'prev' | 'next') => (ends[way] ? h('button', { key: way, type: 'button', className: 'ex-side-go', 'data-way': way, 'aria-hidden': true, tabIndex: -1,
    onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault(), onClick: go(way === 'prev' ? -1 : 1) }, h(Ico, { n: way === 'prev' ? 'back' : 'fwd', s: 20, w: 2.2 })) : null);
  return h('div', { className: 'ex-side', 'data-prev': ends.prev ? '' : undefined, 'data-next': ends.next ? '' : undefined }, line, arrow('prev'), arrow('next'));
}
function Dates({ rows, open }: { rows: Row[]; open: (r: Row) => void }) {
  const M = window.MapV2Time;
  return h(Side, null, rows.map((r) => {
    const p = M.dateParts(r.start);
    const words = [M.clockTime(r.start), r.where].filter(Boolean).join(' in ');
    return h('button', { key: r.key, type: 'button', className: 'ex-date', onClick: () => open(r) },
      h('span', { className: 'ex-date-day' }, h('span', null, p ? p.day : ''), h('b', null, p ? p.month + ', ' + M.dateLine(r.start).slice(0, 3) : '')),
      h('span', { className: 'ex-t' }, h('b', null, r.title), h('span', null, words)));
  }));
}
function Faces({ rows, open }: { rows: Row[]; open: (r: Row) => void }) {
  return h(Side, { className: 'ex-faces' }, rows.map((r) => h('button', { key: r.key, type: 'button', className: 'ex-who', onClick: () => open(r) },
    h('span', { className: 'ex-ring', 'data-ring': r.moment || undefined }, h(Face, { name: r.title, photo: r.photo, size: 68, font: '--cn-fs-20', colour: r.tone || 'var(--grp-serve)' })),
    h('span', null, h('b', null, r.title), r.what ? h('small', null, r.what) : null), r.soon ? h(Soon, null) : null)));
}
export interface Chip { id: string; label: string; on?: boolean; go: () => void }
function Pills({ label, list, wrap }: { label: string; list: Chip[]; wrap?: boolean }) {
  const pills = list.map((o) => h('button', { key: o.id, type: 'button', className: 'ex-pill', 'aria-pressed': o.on, onClick: o.go }, o.label));
  return wrap ? h('div', { className: 'ex-chips', role: 'group', 'aria-label': label }, pills) : h(Side, { className: 'ex-pills', role: 'group', 'aria-label': label }, pills);
}
function Spot({ title, text, words, go, quiet }: { title: string; text: string; words: string; go: () => void; quiet?: boolean }) {
  return h('div', { className: 'ex-spot' }, h('div', null, h('h3', null, title), h('p', null, text)), h(Btn, { words, go, quiet }));
}
export interface Pop { row: Row; why: string; sub: string }
function Pops({ list, open, tell }: { list: Pop[]; open: (r: Row) => void; tell: () => void }) {
  return h(Side, { className: 'ex-pops' },
    list.map((p) => h('button', { key: p.row.key, type: 'button', className: 'ex-pop', style: style({ backgroundColor: colourOf(p.row) }), onClick: () => open(p.row) },
      h(Pic, { src: p.row.photo, className: 'ex-fill', eager: true }), h('span', { className: 'ex-pop-veil' }), h('span', { className: 'ex-pop-why' }, p.why),
      h('span', { className: 'ex-pop-words' }, h('b', null, p.row.title), p.sub ? h('span', null, p.sub) : null))),
    h('button', { type: 'button', className: 'ex-pop-tell', onClick: tell }, h(Ico, { n: 'plus', s: 28 }), h('b', null, W.tellCard)));
}
/** A browser leaves a half-hidden button where it is when Tab reaches it. In a sideways row it is brought into sight. */
function seen(e: { target: EventTarget }) {
  const el = e.target instanceof Element ? e.target : null;
  const item = el && el.closest('.ex-hs > *');
  if (item && el.matches(':focus-visible')) item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function Days({ days, on, pick }: { days: { at: number; day: string; wd: string }[]; on: number; pick: (at: number) => void }) {
  return h('div', { className: 'ex-days', role: 'group', 'aria-label': W.chooseDay }, days.map((d) => h('button', {
    key: d.at, type: 'button', className: 'ex-day', 'aria-pressed': d.at === on, onClick: () => pick(d.at) },
    h('span', null, d.wd), ' ', h('b', null, d.day), h('i', { 'aria-hidden': 'true' }))));
}
/** Something to watch or listen to, from a channel somebody connected: it opens over Explore (social-posts.tsx), one after the other. */
export interface Watch { id: string; title: string; sub: string; owner: string; tone: string; entry: Entry }
function Media({ list }: { list: Watch[] }) {
  const now = Date.now();
  const items = list.map((m) => m.entry);
  return h(Side, { className: 'ex-medias' }, list.map((m, i) => h('div', { key: m.id, 'data-listing': 'contributor:' + m.owner },
    h(window.SocialPosts.Card, { item: m.entry, platform: m.entry.platform, now, prefix: 'ex-media-', live: window.MapV2Sheet.videos.isLiveNow(m.entry, now), source: m.sub, tone: m.tone, onOpen: () => window.SocialPosts.open({ items, at: i }) }))));
}
function Sites({ list }: { list: { row: Row; site: { href: string; host: string } }[] }) {
  return h('div', { className: 'ex-sites' }, list.map((x) => h('a', { key: x.row.key, className: 'ex-site', href: x.site.href, target: '_blank', rel: 'noopener noreferrer', 'data-listing': x.row.key, style: style({ '--who': colourOf(x.row) }) },
    h('b', null, x.row.title), h('span', null, x.site.host))));
}
function Cols({ rows, sub, open }: { rows: Row[]; sub: (r: Row) => string; open: (r: Row) => void }) {
  const cols: Row[][] = [];
  rows.forEach((r, i) => { if (i % 3 === 0) cols.push([]); cols[cols.length - 1].push(r); });
  return h(Side, { className: 'ex-cols' }, cols.map((c, i) => h('div', { key: i }, c.map((r) => h('button', { key: r.key, type: 'button', className: 'ex-ln', onClick: () => open(r) },
    h(Face, { name: r.title, photo: r.photo, size: 48, font: '--ex-fs-15', colour: 'var(--ex-business)', corner: '16px' }),
    h('span', { className: 'ex-t' }, h('b', null, r.title), h('small', null, sub(r))))))));
}

// ── things to press and fill in ─────────────────────────────────────
/** `glyph`: an icon of the app's own set, for a button the drawing has no picture of. */
export interface Act { id: string; label: string; icon?: IconName; glyph?: string; on?: boolean; go?: (from: HTMLElement) => void; href?: string; dialog?: boolean; wait?: boolean }
/** Four stand side by side; with more, the row goes on sideways and the fifth shows its edge. */
/** `own`: the organisation's own colour, which its first button then has. */
function Acts({ list, own }: { list: Act[]; own?: Tones }) {
  const tiles = list.map((a) => {
    const inner = [a.icon ? h(Ico, { key: 'i', n: a.icon }) : h(window.Icon, { key: 'i', name: a.glyph, size: 20 }), h('span', { key: 'w' }, a.label)];
    // which buttons its Contributor chose is still on its way: its place is held, so nothing moves under a finger
    if (a.wait) return h('span', { key: a.id, className: 'ex-tile', 'data-wait': '', 'aria-hidden': 'true' });
    return a.href ? h('a', { key: a.id, className: 'ex-tile', 'data-act': a.id, href: a.href, target: '_blank', rel: 'noopener noreferrer' }, inner)
      : h('button', { key: a.id, type: 'button', className: 'ex-tile', 'data-act': a.id, 'aria-pressed': a.on, 'aria-haspopup': a.dialog ? 'dialog' : undefined, onClick: (e: { currentTarget: HTMLElement }) => { if (a.go) a.go(e.currentTarget); } }, inner);
  });
  const look = own ? window.CCLook.wear(own) : {};
  return list.length > 4 ? h(Side, { className: 'ex-acts', 'data-many': '', ...look }, tiles) : h('div', { className: 'ex-acts', ...look }, tiles);
}
function Find({ label, hint, value, type, big }: { label: string; hint: string; value: string; type: (v: string) => void; big?: boolean }) {
  return h('label', { className: big ? 'ex-search' : 'ex-find' }, h(Ico, { n: 'search', s: big ? 22 : 18 }),
    h('input', { type: 'search', 'aria-label': label, placeholder: hint, value, enterKeyHint: 'search', autoComplete: 'off', onChange: (e: { target: { value: string } }) => type(e.target.value) }));
}
function Field({ label, hint, value, type }: { label: string; hint: string; value: string; type: (v: string) => void }) {
  return h('label', { className: 'ex-field' }, label, h('input', { type: 'text', placeholder: hint, value, maxLength: 2000, onChange: (e: { target: { value: string } }) => type(e.target.value) }));
}
/** Who a message goes out as: yourself always; an organisation of yours when it may write to them. */
export interface Sender { id: string; name: string; full: string; role: string; photo: string; person: boolean; colour: string }
/** `say`: other words on the button than Send as. */
function Send({ who, list, pick, go, busy, say }: { who: Sender; list: Sender[]; pick: (id: string) => void; go: () => void; busy: boolean; say?: (name: string) => string }) {
  const [menu, setMenu] = useState(false);
  const many = list.length > 1;
  return h('div', { className: 'ex-send' },
    many && menu ? h('div', { className: 'ex-send-menu', role: 'group', 'aria-label': W.msg.as }, list.map((x) => h('button', { key: x.id, type: 'button', 'aria-pressed': x.id === who.id, onClick: () => { pick(x.id); setMenu(false); } },
      h(Face, { name: x.full, photo: x.photo, size: 44, font: '--fs-2', colour: x.colour, corner: x.person ? undefined : '14px' }),
      h('span', { className: 'ex-t' }, h('b', null, x.full), h('small', null, x.role)), x.id === who.id ? h(Ico, { n: 'check', w: 2.6 }) : null))) : null,
    h('div', { className: 'ex-send-bar' },
      h('button', { type: 'button', className: 'ex-send-go', disabled: busy, onClick: go }, h(Face, { name: who.full, photo: who.photo, size: 28, font: '--cn-fs-11', colour: who.colour, corner: who.person ? undefined : '10px' }), (say || W.msg.send)(who.name)),
      many ? h('button', { type: 'button', className: 'ex-send-more', 'aria-label': W.msg.other, 'aria-expanded': menu, onClick: () => setMenu(!menu) }, h(Ico, { n: 'down', w: 2.2 })) : null));
}

// ── cards on the page ───────────────────────────────────────────────
interface CardProps { id: string; title: string; shrink?: () => void; children?: ReactNode; icon?: IconName; photo?: string; colour?: string; wash?: string; gold?: boolean }
/** A bubble that has been opened: its name on top, a minus that makes it a bubble again. Without `shrink` it is simply a card. */
function Card({ id, title, shrink, children, icon, photo, wash, gold }: CardProps) {
  return h('section', { className: 'ex-card ex-std', 'data-card': id, 'data-gold': gold ? '' : undefined, 'aria-label': title, style: style({ '--ex-wash': gold ? undefined : wash }) },
    h('div', null, h('div', { className: 'ex-std-top' }, photo ? h(Pic, { src: photo }) : icon ? h(Ico, { n: icon, s: 22 }) : null, h('h2', null, title),
      shrink ? h('button', { type: 'button', className: 'ex-rd ex-minus', 'aria-label': W.bubble(title), onClick: shrink }, h(Ico, { n: 'minus', s: 18 })) : null), children));
}
function Cover({ id, title, head, sub, pic, colour, open, shrink, half }: { id: string; title: string; head: string; sub: string; pic: string; colour?: string; open: () => void; shrink: () => void; half?: boolean }) {
  return h('section', { className: 'ex-card', 'data-card': id, 'data-half': half ? '' : undefined, 'aria-label': title }, h('div', { className: 'ex-cover' },
    h('button', { type: 'button', className: 'ex-cover-go', onClick: open }, h(Pic, { src: pic, colour, className: 'ex-fill' }), h('span', { className: 'ex-cover-veil' }), h('b', { className: 'ex-cover-title' }, title),
      h('span', { className: 'ex-cover-words' }, h('b', null, head), h('span', null, sub))),
    h('button', { type: 'button', className: 'ex-rd ex-minus', 'aria-label': W.bubble(title), onClick: shrink }, h(Ico, { n: 'minus', s: 18 }))));
}
/** A section that is always open: its own head, then what is in it. */
const Open = ({ id, days, children }: { id: string; days?: boolean; children?: ReactNode }) => h('section', { className: 'ex-card ex-open', 'data-card': id, 'data-days': days ? '' : undefined }, children);
export interface Bubble { id: string; label: string; say: string; go: () => void; pic?: string; icon: IconName; colour: string; n?: number }
function Bubbles({ id, title, list, choose }: { id: string; title: string; list: Bubble[]; choose?: () => void }) {
  return h('section', { className: 'ex-card ex-row', 'data-card': id }, h('h2', { className: 'ex-h2' }, title),
    h(Side, { role: 'group', 'aria-label': title }, list.map((b) => h('button', { key: b.id, type: 'button', className: 'ex-bub', 'data-bubble': b.id, 'aria-label': b.say, onClick: b.go, style: style({ '--who': b.colour }) },
      h(BubblePic, { pic: b.pic, icon: b.icon, n: b.n }), h('span', null, b.label))),
    choose ? h('button', { type: 'button', className: 'ex-bub', 'data-choose': '', onClick: choose }, h('span', null, h(Ico, { n: 'sliders', s: 24 })), h('span', null, W.choose)) : null));
}
function BubblePic({ pic, icon, n }: { pic?: string; icon: IconName; n?: number }) {
  const [bad, setBad] = useState(false);
  if (pic && !bad) return h('img', { src: pic, alt: '', loading: 'lazy', decoding: 'async', onError: () => setBad(true) });
  return h('span', null, h(Ico, { n: icon, s: 28 }), n ? h('span', { className: 'ex-n' }, n) : null);
}

// ── the card of a listing: in Explore's pull-up, under the map's pins, and wherever else one is shown (founder, 2026-12-27) ──
const cardSub = (r: Row, mine?: boolean) => [r.what || (r.type === 'contributor' ? r.kindWord : W.word[r.type]), mine && Number.isFinite(r.km) ? W.km(window.ExploreLib.kmText(r.km)) : r.where].filter(Boolean).join(', ');
/** A listing the way the map and Explore show it, for its owner to look at. Nothing in it can be pressed. */
function AsCard({ type, item }: { type: Kind; item: Parameters<typeof import('./explore-lib').rowFor>[1] }) {
  const L = window.ExploreLib;
  const now = Date.now();
  const app = window.useApp();
  const row = L.rowFor(type, item, now, app.contributors, app.places);
  return row ? h('div', { className: 'ex' }, h(NearCard, { row, stat: L.stat(row, now), sub: cardSub(row), go: () => {} })) : null;
}
/**
 * The picture first, and the fewest words that say what it is (founder, 2026-12-27): an event wears its day in gold, then its time and its area;
 * a place says whether it is open, and wears the gold calendar while something is coming up there.
 * What it shows is what is heard: there is no second name to keep in step.
 * `on`: whether it is the chosen one; left out where a card only opens.
 */
function NearCard({ row, stat, sub, on, go }: { row: Row; stat: Stat | null; sub: string; on?: boolean; go: () => void }) {
  const day = stat && stat.day ? window.MapV2Time.dateParts(stat.day) : null;
  const time = stat && (stat.now ? stat.text : window.MapV2Time.clockTime(row.start));
  // A short way for a finger: the picture opens the Moment from the card. By keyboard it is the pin pressed again, or the picture in the listing
  const face = row.pic || row.moment ? h('span', { className: 'ex-ncard-face', onClick: row.moment ? (e: { stopPropagation: () => void }) => { e.stopPropagation(); window.MomentView.face(row.type, row.id, row.ownerId); } : undefined },
    h(Portrait, portraitOf(row, 'small')), row.moment ? h('span', { 'data-mv2': 'sr' }, W.moment.ring[row.moment]) : null) : null;
  const spot = window.CCLook.focus(row.focus);
  return h('button', { type: 'button', className: 'ex-ncard', 'data-near': row.key, 'aria-pressed': on, onClick: go, 'data-spot': spot ? '' : undefined, 'data-brand': row.tone ? '' : undefined,
    style: { ...style({ '--who': colourOf(row) }), ...window.CCLook.colour(row.tone), ...spot } },
    row.type !== 'event' && row.tone && !row.cover ? h(window.CCLook.Ground, { colour: row.tone, logo: row.pic, whole: row.whole }) : row.photo ? h(Pic, { src: row.photo, className: 'ex-fill' }) : h('span', { className: 'ex-ncard-none' }, h(Ico, { n: iconOf(row), s: 40, w: 1.6 })), h('span', { className: 'ex-ncard-veil' }),
    day ? h('span', { className: 'ex-ncard-day' }, h('b', null, day.day), ' ', day.month)
      : stat ? h('span', { className: 'ex-ncard-stat', 'data-tone': stat.tone }, h('i'), h('span', null, stat.text)) : null,
    row.soon ? h('span', { className: 'ex-ncard-soon', role: 'img', 'aria-label': W.soon }, h(Ico, { n: 'cal', s: 16, w: 2.2 })) : null,
    h('span', { className: 'ex-ncard-words' }, h('span', { className: 'ex-ncard-name' }, face, h('b', null, row.title)),
      day ? h('span', { className: 'ex-ncard-when' }, h(Ico, { n: 'cal', s: 15, w: 2.2 }), h('span', null, [time, row.where].filter(Boolean).join(', '))) : h('span', null, sub)),
    on ? h('span', { 'data-mv2': 'sr' }, W.near.again) : null);
}

// ── one Back, one level ─────────────────────────────────────────────
function Level({ back }: { back: () => void }) { window.useBackGuard(true, back); return null; }
/** `n` things open over each other: each is one step of the phone's and the browser's Back. */
const Levels = ({ n, back }: { n: number; back: () => void }) => h(React.Fragment, null, Array.from({ length: n }, (_, i) => h(Level, { key: i, back })));

// ── a sheet ─────────────────────────────────────────────────────────
/** The colours of its picture, behind its top. */
const Splash = ({ photo }: { photo?: string }) => (photo ? h('div', { className: 'ex-splash', 'aria-hidden': 'true' }, h(Pic, { src: photo, eager: true })) : null);
/** The top of a sheet: picture, name, a line under it, and the way out when there is one. `head`: the name, for whoever moves the focus there. */
/** `of`: the listing it is about, whose profile picture stands beside the name and opens (moment-view.tsx); `still`: it only shows. */
function Top({ id, title, why, photo, of, still, stacked, onBack, head }: { id: string; title: string; why?: ReactNode; photo?: string; of?: Row; still?: boolean; stacked?: boolean; onBack?: () => void; head?: RefObject<HTMLHeadingElement> }) {
  const face = of ? h(Portrait, portraitOf(of, 'title')) : null;
  const opens = of && !still && (of.moment || of.pic || of.photo);
  return h('div', { className: 'ex-sheet-top' }, of && opens ? h('button', { type: 'button', className: 'ex-portrait-go', 'aria-haspopup': 'dialog', 'aria-label': W.moment.press(of.ownerName || of.title, of.moment), onClick: () => window.MomentView.face(of.type, of.id, of.ownerId) }, face)
    : face || (photo ? h(Pic, { src: photo, eager: true }) : null),
    h('div', null, h('h2', { id, ref: head, tabIndex: head ? -1 : undefined }, title), why ? h('p', null, why) : null),
    onBack ? h(Out, { stacked: !!stacked, onBack }) : null);
}
/** The way out of a sheet, or back to the one under it. `own`: attributes for the button; `over`: it stands over a photo, and stays there. */
const Out = ({ stacked, onBack, own, over }: { stacked: boolean; onBack: () => void; own?: Record<string, string>; over?: boolean }) => h('button', { type: 'button', className: over ? 'ex-rd ex-out' : 'ex-rd', 'data-quiet': over ? undefined : '', 'data-back': '', 'aria-label': stacked ? W.back : W.close, onClick: onBack, ...own }, h(Ico, { n: stacked ? 'back' : 'x' }));
/**
 * The top of a listing (founder, 2026-12-28, "Fade"): its cover photo melts into the card, with its name and its own words where it fades. The words lie
 * on the card's own colour, however light or dark the photo is. Without a cover it keeps the soft colour of its picture. It scrolls away with the listing.
 * `see`: pressing the photo shows all of it.
 */
export interface HeroTop { id: string; why: string; still?: boolean; head?: RefObject<HTMLHeadingElement>; own?: Record<string, string> }
function Hero({ id, why, still, head, own, of, words, see, tones }: HeroTop & { of: Row; words: string; tones?: Tones; see?: { label: string; go: (from: HTMLElement) => void } }) {
  const [bad, setBad] = useState('');
  const cover = of.cover && of.cover !== bad ? of.cover : '';
  const ground = !cover && !!of.tone && of.type !== 'event';
  const spot = window.CCLook.focus(of.focus);
  // only a listing whose people chose a colour for behind it wears one here: its first button has theirs already
  const air = tones && tones.ground ? window.CCLook.wear(tones) : {};
  return h('div', { className: 'ex-hero', 'data-cover': cover || ground ? '' : undefined, ...air, ...own },
    cover ? h('div', { className: 'ex-hero-pic', 'aria-hidden': 'true', 'data-spot': spot ? '' : undefined, style: { ...style({ backgroundColor: colourOf(of) }), ...spot } }, h('img', { src: cover, alt: '', decoding: 'async', onError: () => setBad(cover) }))
      : ground ? h('div', { className: 'ex-hero-pic', 'aria-hidden': 'true' }, h(window.CCLook.Ground, { colour: of.tone, logo: of.pic, whole: of.whole })) : h(Splash, { photo: of.photo }),
    cover && see ? h('button', { type: 'button', className: 'ex-hero-see', 'aria-label': see.label, onClick: (e: { currentTarget: HTMLElement }) => see.go(e.currentTarget) }) : null,
    h('div', { className: 'ex-hero-in' }, h(Top, { id, title: of.title, why, of, still, head }), words ? h('p', { 'data-mv2': 'pull-words' }, words) : null));
}
/** A sheet from the foot of the screen. A listing brings its own top (Hero): it is given the id its name must carry. */
function Sheet({ id, title, why, photo, of, stacked, onBack, onClose, children }: { id: string; title: string; why?: ReactNode; photo?: string; of?: Row; stacked: boolean; onBack: () => void; onClose: () => void; children?: ReactNode | ((name: string) => ReactNode) }) {
  const own = typeof children === 'function';
  const box = useRef<HTMLDivElement>(null);
  const name = useId();
  useEffect(() => {
    const at = box.current;
    if (!at) return undefined;
    const from = document.activeElement;
    const free = window.MapV2.lockBehind();
    const loose = window.MapV2.trapFocus(at);
    const first = at.querySelector<HTMLElement>('[data-back]');
    if (first) first.focus({ preventScroll: true });
    return () => { loose(); free(); if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true }); };
  }, [id]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); onBack(); } };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onBack]);
  return ReactDOM.createPortal(h('div', { className: 'ex ex-over', ref: box },
    h('button', { type: 'button', className: 'ex-dim', 'aria-label': W.close, tabIndex: -1, onClick: onClose }),
    h('div', { className: 'ex-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': name, 'data-sheet': id },
      own ? h(Out, { stacked, onBack, over: true }) : h(React.Fragment, null, h(Splash, { photo }), h(Top, { id: name, title, why, photo, of, stacked, onBack })),
      h('div', { className: 'ex-sheet-in', onFocus: seen }, typeof children === 'function' ? children(name) : children))), document.body);
}

export const ExploreKit = {
  IC, Ico, Pic, toneOf, seen, Face, Head, Soon, Note, Btn, Lines, lineOf, Side, Dates, Faces, Pills, Spot, Pops, Days, Media, Sites, Cols, Acts, Find, Field, Send, Card, Cover, Open, Bubbles, NearCard, Portrait, cardSub, AsCard, Splash, Top, Out, Hero, Levels, Sheet, colourOf, iconOf,
};
window.ExploreKit = ExploreKit;
