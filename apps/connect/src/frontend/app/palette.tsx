// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — picking the colours of a page (founder, 2027-01-01: "auto-picked from logos, or set by themselves (option for hex, colour
//  table, or selection from a picture, maybe a magnification circle)")
//  ------------------------------------------------------------------
//    Pick      whole sets from their own pictures, one tap each; under them the three colours, each of them changed from a picture, from the
//              table or by its code. Without room for three in the database (migration 241) it is the one colour there always was
//    Lens      a picture to drag over, with a glass that shows what is under the finger; the arrow keys move it, Enter takes the colour
//    OfEvent   the same for one event, while it is made and after (create.tsx, studio.tsx). Until somebody picks, it is as those around it are
//    useStudies   what each picture is made of, worked out on this device
//
//  Where they end up, and what keeps every word readable: look.tsx. Rules: palette-lib.tsx. Words: MapV2Strings.palette. Styles: assets/create.css,
//  "The colours". Public surface: window.Palette.
// ════════════════════════════════════════════════════════════════════
import type { PointerEvent, KeyboardEvent, CSSProperties } from 'react';
import type { Tones } from './look';
import type { Study, Set as Mix, Which } from './palette-lib';
import type { Details } from './listing-details';

const h = React.createElement;
const { useState, useRef, useEffect, useMemo } = React;
const C = window.CCLook;
const L = window.PaletteLib;
const { Chip, Chips, Head } = window.WizardKit;
const W = () => window.MapV2Strings.palette;
const safe = (url: string) => window.UI.safeUrl(url) || '';

const STUDIED = 96;               // dots across: enough to see what a picture is made of
const GLASS = 112;                // px: the glass, and...
const DOTS = 11;                  // ...how many dots of the picture it shows across
const TALL = 210;                 // px: the picture under it at most
const ABOVE = 10;                 // px left above what comes into sight
const WELLS: Which[] = ['colour', 'accent', 'ground'];
type Way = 'lens' | 'table' | 'code';

/** What each picture is made of, worked out on this device. One that will not be read simply has nothing to say. `logo`: that one's colours are taken as they are. */
function useStudies(urls: string[], logo: string): Record<string, Study> {
  const [all, setAll] = useState<Record<string, Study>>({});
  const asked = useRef(new Set<string>());
  useEffect(() => {
    urls.forEach((url) => {
      if (!url || asked.current.has(url)) return;
      asked.current.add(url);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const down = Math.max(8, Math.min(STUDIED * 3, Math.round((STUDIED * img.naturalHeight) / (img.naturalWidth || 1))));
        const small = document.createElement('canvas');
        small.width = STUDIED;
        small.height = down;
        try {
          const g = small.getContext('2d', { willReadFrequently: true });
          if (!g) return;
          g.drawImage(img, 0, 0, STUDIED, down);
          const s = L.study(g.getImageData(0, 0, STUDIED, down).data, STUDIED, down, img.naturalWidth / img.naturalHeight, url === logo);
          setAll((was) => ({ ...was, [url]: s }));
        } catch (e) { /* a picture from a site that does not let it be read: no colours from it */ }
      };
      img.src = url;
    });
  }, [urls, logo]);
  return all;
}

// ── from a picture ──────────────────────────────────────────────────
interface Spot { x: number; y: number }
/** `take` is called when the finger lets go: until then only the glass follows it. */
function Lens({ url, name, take }: { url: string; name: string; take: (hex: string) => void }) {
  const N = W();
  const box = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLCanvasElement>(null);
  const glass = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [at, setAt] = useState<Spot>({ x: 0.5, y: 0.5 });
  const spot = useRef<Spot>(at);      // where it is this instant: a quick hand lets go before the screen has caught up
  const [under, setUnder] = useState('');
  const [held, setHeld] = useState(false);
  const go = (to: Spot) => { spot.current = to; setAt(to); };
  const read = (p: Spot) => {
    const from = paper.current;
    const g = from && from.getContext('2d', { willReadFrequently: true });
    if (!from || !g || !from.width || !from.height) return null;
    const x = Math.min(from.width - 1, Math.floor(p.x * from.width));
    const y = Math.min(from.height - 1, Math.floor(p.y * from.height));
    const d = g.getImageData(x, y, 1, 1).data;
    return { from, x, y, hex: C.hexOf([d[0], d[1], d[2]]) };
  };
  const pick = () => { const r = img && size.w ? read(spot.current) : null; if (r) take(r.hex); };
  useEffect(() => {
    let on = true;
    const next = new Image();
    next.crossOrigin = 'anonymous';
    next.onload = () => { if (on) { setImg(next); go({ x: 0.5, y: 0.5 }); } };
    next.src = url;
    return () => { on = false; };
  }, [url]);
  // the whole picture, as large as there is room for
  useEffect(() => {
    const el = box.current;
    if (!el || !img) return undefined;
    const fit = () => {
      const ratio = img.naturalWidth / (img.naturalHeight || 1);
      const wide = Math.min(el.clientWidth, TALL * ratio);
      setSize({ w: Math.round(wide), h: Math.round(wide / ratio) });
    };
    fit();
    if (!window.ResizeObserver) return undefined;
    const o = new ResizeObserver(fit);
    o.observe(el);
    return () => o.disconnect();
  }, [img]);
  useEffect(() => {
    const g = paper.current && paper.current.getContext('2d', { willReadFrequently: true });
    if (!g || !img || !size.w) return;
    // what a see-through logo stands on everywhere in Connect
    g.fillStyle = getComputedStyle(g.canvas).backgroundColor;
    g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    g.drawImage(img, 0, 0, g.canvas.width, g.canvas.height);
  }, [img, size.w, size.h]);
  useEffect(() => {
    const z = glass.current && glass.current.getContext('2d');
    const r = z && size.w && img ? read(at) : null;
    if (!z || !r) return;
    const { from, x, y } = r;
    setUnder(r.hex);
    const half = (DOTS - 1) / 2;
    z.imageSmoothingEnabled = false;
    z.clearRect(0, 0, z.canvas.width, z.canvas.height);
    z.drawImage(from, x - half, y - half, DOTS, DOTS, 0, 0, z.canvas.width, z.canvas.height);
  }, [at, img, size.w, size.h]);
  const within = (v: number) => Math.min(1, Math.max(0, v));
  const move = (e: PointerEvent<HTMLDivElement>) => { const b = paper.current?.getBoundingClientRect(); if (b && b.width) go({ x: within((e.clientX - b.left) / b.width), y: within((e.clientY - b.top) / b.height) }); };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); return; }
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!by || !size.w) return;
    e.preventDefault();
    const far = e.shiftKey ? 20 : 2;
    setHeld(true);
    go({ x: within(spot.current.x + (by[0] * far) / size.w), y: within(spot.current.y + (by[1] * far) / size.h) });
  };
  // the glass stands beside the finger, never under it, and inside the picture's box
  const wide = box.current ? box.current.clientWidth : size.w;
  const left = (wide - size.w) / 2 + at.x * size.w;
  const top = at.y * size.h;
  const aside = { left: Math.min(wide - GLASS / 2 - 4, Math.max(GLASS / 2 + 4, left + (left > wide / 2 ? -1 : 1) * GLASS * 0.78)), top: Math.min(Math.max(size.h - GLASS / 2 - 4, GLASS / 2 + 4), Math.max(GLASS / 2 + 4, top - GLASS * 0.3)) };
  return h('div', {
    ref: box, 'data-mv2': 'pk-lens', 'data-held': held ? '' : undefined, tabIndex: 0, role: 'application', 'aria-label': N.lens(name), onKeyDown: key,
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => { if (e.currentTarget.setPointerCapture) e.currentTarget.setPointerCapture(e.pointerId); setHeld(true); move(e); },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => { if (e.buttons) move(e); },
    onPointerUp: () => { if (held) pick(); }, onPointerCancel: () => setHeld(false),
  },
  h('canvas', { ref: paper, width: size.w * 2, height: size.h * 2, style: { width: size.w, height: size.h } }),
  size.w ? h('i', { 'aria-hidden': true, style: { left, top, background: under } }) : null,
  h('span', { 'aria-hidden': true, 'data-mv2': 'pk-glass', style: { ...aside, width: GLASS, height: GLASS, borderColor: under } }, h('canvas', { ref: glass, width: DOTS * 20, height: DOTS * 20 }), h('b', null, under)),
  h('output', { 'data-mv2': 'pk-said' }, held ? under : ''));
}

// ── by its code ─────────────────────────────────────────────────────
function Code({ value, name, take }: { value: string; name: string; take: (hex: string, merge: string) => void }) {
  const N = W();
  const [text, setText] = useState(value);
  const last = useRef(value);
  useEffect(() => { if (value !== last.current) { last.current = value; setText(value); } }, [value]);
  const say = (v: string) => { setText(v); const hex = L.typed(v); if (hex && (v.replace('#', '').length === 6)) { last.current = hex; take(hex, 'code'); } };
  const done = () => { const hex = L.typed(text); if (hex) { last.current = hex; setText(hex); if (hex !== value) take(hex, 'code'); } else setText(value); };
  return h('div', { 'data-mv2': 'pk-code' }, h('i', { 'aria-hidden': true, style: { background: L.typed(text) || value || undefined } }),
    h('input', { 'data-mv2': 'wz-field', type: 'text', value: text, maxLength: 7, spellCheck: false, autoCapitalize: 'off', autoComplete: 'off', 'aria-label': N.codeOf(name), placeholder: N.codeHint, onChange: (e: { target: { value: string } }) => say(e.target.value), onBlur: done,
      onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') { e.preventDefault(); done(); } } }));
}

// ── the colours ─────────────────────────────────────────────────────
/** A picture to take colours from, the one that says most about them first. */
export interface Picture { url: string; what: 'logo' | 'photo' | 'poster' }
interface PickProps {
  value: Tones; follows: Tones; set: (t: Tones, merge?: string) => void; pictures: Picture[]; studies: Record<string, Study>;
  /** What they wear without a choice of their own, in words. */
  usual: string; pair: boolean; more?: boolean;
}
/** How a set looks: its three colours, the last as soft as it will be behind the page. */
const Trio = ({ t, pair }: { t: Tones; pair: boolean }) => h('span', { 'data-mv2': 'pk-trio', 'aria-hidden': true }, (pair ? WELLS : WELLS.slice(0, 1)).map((k) => h('i', { key: k, 'data-of': k, style: { '--c': t[k] } as CSSProperties })));

function Pick({ value, follows, set, pictures, studies, usual, pair, more = true }: PickProps) {
  const N = W();
  const read = pictures.filter((p) => studies[p.url]);
  const [well, setWell] = useState<Which>('colour');
  const [way, setWay] = useState<Way | ''>('');
  const [open, setOpen] = useState(more);
  const [pic, setPic] = useState('');
  const [shown, setShown] = useState(0);
  const from = read.find((p) => p.url === pic) || read[0];
  const all = useMemo(() => L.table(), []);
  const list: { t: Tones; id: string; words: string }[] = useMemo(() => {
    const [a, b] = [pictures[0], pictures[1]].map((p) => (p ? studies[p.url] : undefined));
    if (pair) return L.sets(a, b).map((s: Mix) => ({ t: { colour: s.colour, accent: s.accent, ground: s.ground }, id: s.id, words: s.id === 'one' ? N.your[pictures[0].what] : s.id === 'swap' ? N.swap : N.with[pictures[1] ? pictures[1].what : pictures[0].what] }));
    const one = Array.from(new Set((a ? a.colours.slice(0, L.OF_ONE) : []).concat(b ? b.colours.slice(0, L.OF_ONE) : [])));
    return one.map((c) => ({ t: { ...C.PLAIN, colour: c }, id: c, words: c }));
  }, [pair, pictures, studies, N]);
  const worn = value.colour ? value : follows;
  const same = (t: Tones) => WELLS.every((k) => value[k] === t[k]);
  const has = worn.colour !== '';
  const wells = useRef<HTMLDivElement>(null);
  const choose = (w: Way | '') => { setWay(w); setShown((n) => (w ? n + 1 : n)); };
  const press = (k: Which) => { setWell(k); if (!way) choose(read.length ? 'lens' : 'table'); };
  // what opens under them comes into sight, with the three above it: on a phone the preview covers the rest
  useEffect(() => {
    const room = shown && wells.current ? wells.current.closest<HTMLElement>("[data-mv2='wz-ask']") : null;
    if (room && wells.current && room.scrollTo) room.scrollTo({ top: room.scrollTop + wells.current.getBoundingClientRect().top - room.getBoundingClientRect().top - ABOVE, behavior: window.MapV2.prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [shown]);
  const take = (hex: string, merge?: string) => set(L.put(value, follows, well, hex), merge);
  const name = N.wells[well];
  const ways: { id: Way; icon: string }[] = [...(read.length ? [{ id: 'lens' as const, icon: 'Pipette' }] : []), { id: 'table', icon: 'Grid3x3' }, { id: 'code', icon: 'Hash' }];
  return h('div', { 'data-mv2': 'pk' },
    list.length ? h('div', { 'data-mv2': 'pk-sets', role: 'group', 'aria-label': N.sets }, list.map((x) => h('button', { key: x.id, type: 'button', 'data-set': x.id, 'aria-pressed': same(x.t) ? 'true' : 'false', 'aria-label': pair ? undefined : window.MapV2Strings.pageLook.colour(x.words), onClick: () => set(x.t) }, h(Trio, { t: x.t, pair }), h('span', null, x.words)))) : null,
    h(Chips, { label: N.sets }, h(Chip, { label: usual, on: !value.colour, go: () => set(C.PLAIN), hook: { 'data-usual': '' } }),
      open ? null : h(Chip, { label: N.own, icon: 'Droplet', go: () => { setOpen(true); press('colour'); } })),
    open ? h(React.Fragment, null,
      pair ? h(Head, null, N.change) : null,
      pair ? h('div', { ref: wells, 'data-mv2': 'pk-wells', role: 'group', 'aria-label': N.change }, WELLS.map((k) => h('button', {
        key: k, type: 'button', 'data-well': k, 'data-bare': worn[k] ? undefined : '', 'aria-pressed': well === k && !!way ? 'true' : 'false', disabled: k !== 'colour' && !has, onClick: () => press(k),
        style: worn[k] ? { '--c': worn[k], '--on': C.readsBlack(k === 'ground' ? C.hexOf(C.mix(C.rgbOf(worn[k]), [255, 255, 255], 0.5)) : worn[k]) ? 'var(--ex-ink)' : 'var(--ex-white)' } as CSSProperties : undefined,
      }, h('b', null, N.wells[k]), h('small', null, N.where[k])))) : null,
      h(Chips, { label: N.ways }, ways.map((w) => h(Chip, { key: w.id, label: N.way[w.id], icon: w.icon, on: way === w.id, go: () => choose(way === w.id ? '' : w.id), hook: { 'data-way': w.id } })),
        well !== 'colour' && value[well] ? h(Chip, { label: N.without[well], icon: 'X', go: () => set({ ...value, [well]: '' }), hook: { 'data-without': well, 'aria-label': N.withoutWhy[well] } }) : null),
      way === 'lens' && from ? h(React.Fragment, null,
        h(Lens, { url: from.url, name, take }),
        read.length > 1 ? h('div', { 'data-mv2': 'pl-photos', role: 'group', 'aria-label': N.pictures }, read.map((p, i) => h('button', { key: p.url, type: 'button', 'aria-pressed': p.url === from.url ? 'true' : 'false', 'aria-label': N.nth(i + 1), 'data-whole': p.what === 'logo' ? '' : undefined, onClick: () => setPic(p.url) }, h('img', { src: safe(p.url), alt: '', loading: 'lazy' })))) : null,
        h('p', { 'data-mv2': 'wz-fine' }, N.lensWhy)) : null,
      way === 'table' ? h('div', { 'data-mv2': 'pk-table', role: 'group', 'aria-label': N.way.table }, all.map((c) => h('button', { key: c, type: 'button', 'aria-label': window.MapV2Strings.pageLook.colour(c), 'aria-pressed': value[well] === c ? 'true' : 'false', style: { background: c }, onClick: () => take(c) }))) : null,
      way === 'code' ? h(Code, { key: well, value: value[well] || '', name, take }) : null) : null);
}

// ── an event ────────────────────────────────────────────────────────
interface Org { id: string; name: string; kind?: string; profilePhoto?: string; pageColour?: string; pageAccent?: string; pageGround?: string }
interface Place { id: string; name: string; organizerId?: string; pageColour?: string; pageAccent?: string; pageGround?: string }
/** Only for an organisation's own event, and once the database has room for it. */
const forEvent = (org: Org | null | undefined, details?: Details | null) => !!details && window.PageLookLib.paired(org);
function OfEvent({ details, set, photos, placeId, org }: { details: Details; set: (d: Details) => void; photos: string[]; placeId?: string; org: Org }) {
  const N = W();
  const app = window.useApp() as unknown as { places: Place[] };
  const at = app.places.find((p) => p.id === placeId && p.organizerId === org.id);
  const follows = C.tonesOf(at, org);
  const poster = photos[0] || '';
  const logo = org.profilePhoto || '';
  const pictures: Picture[] = useMemo(() => [poster ? { url: poster, what: 'poster' as const } : null, logo ? { url: logo, what: 'logo' as const } : null].filter((p): p is NonNullable<typeof p> => !!p), [poster, logo]);
  const urls = useMemo(() => pictures.map((p) => p.url), [pictures]);
  const studies = useStudies(urls, logo);
  const value: Tones = { colour: details.colour || '', accent: details.accent || '', ground: details.ground || '' };
  return h('div', { 'data-mv2': 'pk-event' }, h(Head, null, N.event),
    h(Pick, { value, follows, set: (t) => set({ ...details, ...t }), pictures, studies, usual: window.MapV2Strings.pageLook.likes(at && at.pageColour ? at.name : org.name), pair: true, more: false }));
}

export const Palette = { Pick, OfEvent, forEvent, useStudies };
window.Palette = Palette;
