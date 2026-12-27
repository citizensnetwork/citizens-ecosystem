// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — what a person changes about themself on Me, each on a sheet of its own (founder, 2026-12-27)
//  ------------------------------------------------------------------
//  MePlace      a new cover or profile picture in the frame it will have: move it, zoom it, Save. It settles on the centre lines
//  MeUsername   the @name, and whether it is free
//  MeAbout      name, words, home area, links and intro video
//
//  How a picture is kept in place: it is cut before it is sent, so every page that shows it shows the same part, and nothing about
//  its position has to be stored. A cover keeps what lies above and below the frame (as much on either side), because other pages
//  show covers taller than Me does; all of them show the middle, and the middle is what was chosen.
//
//  Fetched when it is first needed (`laterFiles`, scripts/build-frontend.js). Words: MapV2Strings.me. Styles: assets/connect-shell.css.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect, useRef } = React;

type Shape = 'cover' | 'face' | 'logo';
interface Size { w: number; h: number }
interface At { x: number; y: number; zoom: number }
interface Rect { x: number; y: number; w: number; h: number }

const T = () => window.MapV2Strings.me;
const Glyph = ({ name, size }: { name: string; size: number }) => h(window.Icon, { name, size });

// ── where a picture stands in its frame ───────────────────────────

const CLOSEST = 3;          // times larger than the size that just fills the frame
const SNAP = 10;            // px from a centre line within which it settles on it
const NUDGE = 12;           // px an arrow key moves it
const LINGER = 700;         // ms the guide lines stay after the last move
const WIDEST = 2048;        // px of the longer side of a cover as kept (photo-lib.tsx sends the same)
const FACE = 1024;          // px of a profile picture as kept

const fills = (pic: Size, frame: Size) => Math.max(frame.w / pic.w, frame.h / pic.h);
/** The furthest out it may go: a logo until all of it is seen, any other picture until it just fills the frame. */
const furthest = (pic: Size, frame: Size, shape: Shape) => (shape === 'logo' ? Math.min(frame.w / pic.w, frame.h / pic.h) / fills(pic, frame) : 1);
/** The nearest place to `at` that leaves no gap. x and y: how far the picture's middle is from the frame's, in the frame's own px. */
function held(pic: Size, frame: Size, at: At, shape: Shape, snap: number) {
  const zoom = Math.min(CLOSEST, Math.max(furthest(pic, frame, shape), at.zoom));
  const by = fills(pic, frame) * zoom;
  const room = { x: Math.abs(pic.w * by - frame.w) / 2, y: Math.abs(pic.h * by - frame.h) / 2 };
  const one = (v: number, most: number) => { const kept = Math.min(most, Math.max(-most, v)); return Math.abs(kept) <= snap ? 0 : kept; };
  return { x: one(at.x, room.x), y: one(at.y, room.y), zoom, room };
}
/** The part of the picture to keep, in its own px. It reaches past the picture only where a logo has room around it. */
function cut(pic: Size, frame: Size, at: At, shape: Shape): Rect {
  const by = fills(pic, frame) * at.zoom;
  const w = frame.w / by;
  const high = frame.h / by;
  const x = pic.w / 2 - at.x / by - w / 2;
  const y = pic.h / 2 - at.y / by - high / 2;
  if (shape !== 'cover') return { x, y, w, h: high };
  const above = Math.max(0, Math.min(y, pic.h - y - high));
  if (above >= 1) return { x, y: y - above, w, h: high + above * 2 };
  const beside = Math.max(0, Math.min(x, pic.w - x - w));
  return { x: x - beside, y, w: w + beside * 2, h: high };
}
async function draw(img: HTMLImageElement, pic: Size, part: Rect, shape: Shape, file: File): Promise<File | null> {
  const most = shape === 'cover' ? WIDEST : FACE;
  const by = Math.min(1, most / Math.max(part.w, part.h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(part.w * by));
  canvas.height = Math.max(1, Math.round(part.h * by));
  const pen = canvas.getContext('2d');
  if (!pen) return null;
  // what is see-through in a logo or a face stays so; a cover gets paper behind it
  const clear = shape === 'logo' || (shape === 'face' && /png|webp/.test(file.type));
  if (!clear) { pen.fillStyle = 'white'; pen.fillRect(0, 0, canvas.width, canvas.height); }
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(img, -part.x * by, -part.y * by, pic.w * by, pic.h * by);
  const type = clear ? 'image/png' : 'image/jpeg';
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.9));
  if (!blob || blob.type !== type) return null;
  return new File([blob], (file.name.replace(/\.[^.]*$/, '') || shape) + (clear ? '.png' : '.jpg'), { type, lastModified: file.lastModified });
}

/** `ratio`: how wide the real frame is for its height, when it is on screen. `face`: their picture, which stands over a cover on Me. */
function MePlace({ file, shape, square, name, face, tone, busy, ratio, onSave, onBack, onUnreadable }: { file: File; shape: Shape; square?: boolean; name?: string; face?: string; tone?: string; busy: boolean; ratio?: number; onSave: (file: File) => void; onBack: () => void; onUnreadable: () => void }) {
  const W = T().place;
  const [url, setUrl] = useState('');
  const [pic, setPic] = useState<Size | null>(null);
  const [frame, setFrame] = useState<Size | null>(null);
  const [at, setAt] = useState<At>({ x: 0, y: 0, zoom: 1 });
  const [moving, setMoving] = useState(false);
  const [cutting, setCutting] = useState(false);
  const hole = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const loose = useRef<At>(at);                                    // where the finger has it, before it settles on a line
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const rest = useRef(0);
  const stop = busy || cutting;

  useEffect(() => { const made = URL.createObjectURL(file); setUrl(made); return () => URL.revokeObjectURL(made); }, [file]);
  useEffect(() => {
    const measure = () => { const r = hole.current && hole.current.getBoundingClientRect(); if (r && r.width && r.height) setFrame({ w: r.width, h: r.height }); };
    measure();
    window.addEventListener('resize', measure);
    return () => { window.removeEventListener('resize', measure); window.clearTimeout(rest.current); };
  }, []);

  // a logo starts with all of it in view, any other picture filling its frame
  useEffect(() => { if (pic && frame && shape === 'logo') setAt({ x: 0, y: 0, zoom: furthest(pic, frame, shape) }); }, [pic, shape, !!frame]);   // eslint-disable-line react-hooks/exhaustive-deps

  const now = pic && frame ? held(pic, frame, at, shape, 0) : null;
  const put = (next: At, snap: number) => {
    if (!pic || !frame || stop) return;
    const kept = held(pic, frame, next, shape, snap);
    loose.current = Object.assign({}, held(pic, frame, next, shape, 0));
    const settled = (kept.x === 0 && at.x !== 0 && kept.room.x > 1) || (kept.y === 0 && at.y !== 0 && kept.room.y > 1);
    if (settled && snap && navigator.vibrate) navigator.vibrate(8);
    setAt({ x: kept.x, y: kept.y, zoom: kept.zoom });
    setMoving(true);
    window.clearTimeout(rest.current);
    rest.current = window.setTimeout(() => setMoving(false), LINGER);
  };
  const zoomTo = (zoom: number) => { const by = zoom / at.zoom; put({ x: at.x * by, y: at.y * by, zoom }, SNAP); };   // around the middle of the frame
  const apart = () => { const [a, b] = [...fingers.current.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
  const drag = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (e.currentTarget.setPointerCapture) e.currentTarget.setPointerCapture(e.pointerId);
      loose.current = at;
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const from = fingers.current.get(e.pointerId);
      if (!from) return;
      const before = apart();
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (before) { zoomTo(at.zoom * (apart() / before)); return; }
      put({ x: loose.current.x + e.clientX - from.x, y: loose.current.y + e.clientY - from.y, zoom: at.zoom }, SNAP);
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => { fingers.current.delete(e.pointerId); loose.current = at; },
    onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => { fingers.current.delete(e.pointerId); },
    onWheel: (e: React.WheelEvent<HTMLDivElement>) => zoomTo(at.zoom * (e.deltaY < 0 ? 1.06 : 1 / 1.06)),
    onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
      const by = ({ ArrowLeft: [-NUDGE, 0], ArrowRight: [NUDGE, 0], ArrowUp: [0, -NUDGE], ArrowDown: [0, NUDGE] } as Record<string, [number, number] | undefined>)[e.key];
      if (!by) return;
      e.preventDefault();
      // a key moves further than the pull of the line, so it always gets away from it
      put({ x: at.x + by[0], y: at.y + by[1], zoom: at.zoom }, NUDGE / 2);
    },
  };
  const save = async () => {
    if (!pic || !frame || !now || !img.current || stop) return;
    setCutting(true);
    let ready: File | null = null;
    try { ready = await draw(img.current, pic, cut(pic, frame, now, shape), shape, file); } catch (e) { ready = null; }
    setCutting(false);
    if (ready) onSave(ready); else onUnreadable();
  };

  const by = pic && frame && now ? fills(pic, frame) * now.zoom : 0;
  const lines = moving && now ? [now.x === 0 && now.room.x > 1 ? 'upright' : '', now.y === 0 && now.room.y > 1 ? 'level' : ''].filter(Boolean) : [];
  const least = pic && frame ? furthest(pic, frame, shape) : 1;
  return h(window.MePerson.Panel, { title: W.title[shape], why: W.how, small: true, onBack },
    h('div', Object.assign({ className: 'me-place', 'data-shape': shape, 'data-square': square ? '' : undefined, 'data-moving': moving ? '' : undefined, role: 'group', tabIndex: 0, 'aria-label': W.move,
      style: shape === 'cover' && ratio ? { '--frame': String(ratio), height: 'auto' } as React.CSSProperties : undefined }, drag),
      h('div', { className: 'me-place-pic', 'aria-hidden': 'true' },
        url ? h('img', { ref: img, src: url, alt: '', draggable: false, onError: onUnreadable,
          onLoad: (e: React.SyntheticEvent<HTMLImageElement>) => { const el = e.currentTarget; if (el.naturalWidth && el.naturalHeight) setPic({ w: el.naturalWidth, h: el.naturalHeight }); else onUnreadable(); },
          style: pic && now ? { width: pic.w * by + 'px', height: pic.h * by + 'px', transform: 'translate(-50%,-50%) translate(' + now.x + 'px,' + now.y + 'px)' } : { visibility: 'hidden' } }) : null),
      h('div', { ref: hole, className: 'me-place-hole', 'aria-hidden': 'true' }),
      shape === 'cover' ? h('div', { className: 'me-place-face', 'aria-hidden': 'true' }, h(window.MeIdentity.Pic, { photo: face, name, size: 104, colour: tone })) : null,
      lines.map((l) => h('i', { key: l, 'data-line': l, 'aria-hidden': 'true' }))),
    h('label', { className: 'me-place-zoom' }, h(Glyph, { name: 'Search', size: 18 }), h('input', { type: 'range', min: least, max: CLOSEST, step: 0.01, value: now ? now.zoom : 1, disabled: !now || stop, 'aria-label': W.zoom,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => zoomTo(Number(e.target.value)) })),
    h('div', { className: 'me-two' },
      h('button', { type: 'button', 'data-place': 'cancel', disabled: stop, onClick: onBack }, W.cancel),
      h('button', { type: 'button', 'data-place': 'save', 'data-lead': '', disabled: !now || stop, onClick: save }, stop ? W.saving : W.save)));
}

// ── the @name ─────────────────────────────────────────────────────

const ASK_AFTER = 350;      // ms without typing before it is looked up
const IDEAS = 3;
const NAME_MAX = 30;
/** As it is kept: the database takes lowercase letters, numbers and underscores (profiles.handle). */
const asHandle = (typed: string) => typed.trim().toLowerCase().replace(/^@/, '').slice(0, NAME_MAX);
/** Names to look up for them, from their own name, what they typed and where they live. Only the free ones are offered. */
function ideasFor(name: string, typed: string, area: string): string[] {
  const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const words = plain(name).split(/[^a-z0-9]+/).filter(Boolean);
  const first = words[0] || '';
  const last = words.length > 1 ? words[words.length - 1] : '';
  const near = plain(area).split(/[^a-z0-9]+/).filter(Boolean)[0] || '';
  const base = typed.replace(/_+$/, '');
  const all = [last ? first + last : first, last ? first + '_' + last : '', base && last && base !== last && base !== first + last ? base + '_' + last : '', base && near ? base + '_' + near : '', last ? last + '_' + first : '', first && near ? first + '_' + near : '', last ? first + '_' + last[0] : ''];
  return all.filter((x, i) => window.CC_ROUTES.isHandle(x) && x !== typed && all.indexOf(x) === i);
}
/** Which of these somebody has. Every @name can be looked up, also of people who are private: only that it is taken is told. */
async function takenOf(names: string[]): Promise<Set<string>> {
  const { data, error } = await window.CC_SUPABASE.from('profiles').select('handle').in('handle', names);
  if (error) throw error;
  return new Set((data || []).map((r: { handle: string }) => r.handle));
}

type Answer = '' | 'asking' | 'free' | 'taken' | 'unknown';
interface NameApp {
  realUser: { id: string } | null;
  user: { name?: string } | null;
  myProfileMeta: { handle?: string; discoverable?: boolean } | null;
  myDetails: { homeArea: string };
  saveProfile: (fields: { handle?: string; name?: string; bio?: string }, done: (ok: boolean) => void) => void;
}
function MeUsername({ app, onBack }: { app: NameApp; onBack: () => void }) {
  const W = T().username;
  const kept = (app.myProfileMeta && app.myProfileMeta.handle) || '';
  const [typed, setTyped] = useState(kept);
  const [answer, setAnswer] = useState<Answer>('');
  const [ideas, setIdeas] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const want = asHandle(typed);
  const fits: boolean = window.CC_ROUTES.isHandle(want);
  const area = (app.myDetails && app.myDetails.homeArea) || '';
  const name = (app.user && app.user.name) || '';

  // an answer that comes after the next question was asked is not shown
  useEffect(() => {
    let on = true;
    setIdeas([]);
    const own = want === kept && !!kept;
    if (own || (want && !fits)) { setAnswer(''); return undefined; }
    setAnswer(want ? 'asking' : '');
    const wait = window.setTimeout(async () => {
      const more = kept && !want ? [] : ideasFor(name, want, area).filter((x) => x !== kept);
      const asked = (want ? [want] : []).concat(more);
      if (!asked.length) return;
      try {
        const taken = await takenOf(asked);
        if (!on) return;
        setAnswer(!want ? '' : taken.has(want) ? 'taken' : 'free');
        if (!want || taken.has(want)) setIdeas(more.filter((x) => !taken.has(x)).slice(0, IDEAS));
      } catch (e) { if (on) setAnswer(want ? 'unknown' : ''); }
    }, want ? ASK_AFTER : 0);
    return () => { on = false; window.clearTimeout(wait); };
  }, [want, kept, name, area, fits]);

  const drop = !want && !!kept;                                        // an empty box takes the @name off
  const ready = want !== kept && (drop || (fits && (answer === 'free' || answer === 'unknown')));
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    // somebody can still be a moment faster: the database keeps one of each, and the store says so
    app.saveProfile({ handle: want }, (ok) => { setBusy(false); if (ok) onBack(); else setAnswer('unknown'); });
  };
  const bad = typed.trim() && !fits ? (/[^a-z0-9_]/.test(want) ? W.letters : W.short) : '';
  const says = bad || (drop ? W.dropped : want === kept && kept ? W.yours : answer ? W.answers[answer] : W.rule);
  const tone = bad || answer === 'taken' || answer === 'unknown' ? 'bad' : answer === 'free' ? 'good' : undefined;
  const link = fits ? window.CC_ROUTES.publicUrl('/u/' + want, { webOrigin: window.location.origin }) : '';
  const seen = !!(app.myProfileMeta && app.myProfileMeta.discoverable);
  return h(window.MePerson.Panel, { title: W.title, small: true, onBack },
    h('form', { className: 'me-form', noValidate: true, 'data-username': '', onSubmit: save },
      h('label', { className: 'me-at', 'data-tone': tone }, h('span', { 'aria-hidden': 'true' }, W.at), h('input', { type: 'text', value: typed, autoFocus: !kept, autoCapitalize: 'none', autoCorrect: 'off', autoComplete: 'off', spellCheck: false, enterKeyHint: 'done', maxLength: NAME_MAX + 1,
        'aria-label': W.title, 'aria-describedby': 'me-at-says', 'aria-invalid': tone === 'bad' ? 'true' : undefined, placeholder: W.hint, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setTyped(e.target.value.toLowerCase().replace(/\s+/g, '_')) }),
        answer === 'free' ? h(Glyph, { name: 'Check', size: 20 }) : null),
      h('p', { id: 'me-at-says', role: 'status', 'data-says': '', 'data-tone': tone }, says),
      ideas.length ? h('div', { className: 'me-chips', role: 'group', 'aria-label': W.ideas, 'data-ideas': '' }, ideas.map((x) => h('button', { key: x, type: 'button', onClick: () => setTyped(x) }, W.at + x))) : null,
      link && (answer === 'free' || want === kept) ? h('p', { 'data-link': '' }, link.replace(/^https?:\/\/(www\.)?/, ''), seen ? null : h('small', null, W.onlyFriends)) : null,
      kept && ready ? h('p', { 'data-old': '' }, W.oldLink(kept)) : null,
      h('button', { type: 'submit', className: 'me-spot-do', 'data-lead': '', disabled: !ready || busy }, busy ? W.saving : drop ? W.drop : W.save)));
}

// ── about me ──────────────────────────────────────────────────────

const ABOUT_MAX = 160;
interface Links { website: string; instagram: string; whatsapp: string }
interface AboutApp extends NameApp {
  user: { name?: string; bio?: string } | null;
  myProfileMeta: { handle?: string; discoverable?: boolean; profileVideoUrl?: string } | null;
  myDetails: Links & { ready: boolean; homeArea: string };
  saveMyDetails: (patch: Links & { homeArea: string }) => Promise<boolean>;
  updateProfileVideo: (url: string) => void;
  clearProfileVideo: () => Promise<void>;
  toast: (words: string, tone?: string) => void;
}
function MeAbout({ app, onBack }: { app: AboutApp; onBack: () => void }) {
  const E = T().edit;
  const kept = app.myDetails;
  const user = app.user || {};
  const [form, setForm] = useState({ name: user.name || '', about: user.bio || '', home: kept.homeArea, website: kept.website, instagram: kept.instagram, whatsapp: kept.whatsapp });
  const [wrong, setWrong] = useState('');
  const [busy, setBusy] = useState(false);
  const typed = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { const value = e.target.value; setForm((was) => Object.assign({}, was, { [key]: value })); };
  // It closes only when everything is kept: what could not be saved is still in its box.
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const tidy: (kind: keyof Links, typed: string) => string | null = window.ConnectMe.tidy;
    const links = { website: tidy('website', form.website), instagram: tidy('instagram', form.instagram), whatsapp: tidy('whatsapp', form.whatsapp) };
    const bad = kept.ready ? (Object.keys(links) as (keyof Links)[]).find((k) => links[k] === null) : undefined;
    if (bad) { setWrong(E.bad[bad]); return; }
    setWrong('');
    setBusy(true);
    const details = { homeArea: form.home.trim(), website: links.website || '', instagram: links.instagram || '', whatsapp: links.whatsapp || '' };
    const changed = kept.ready && (Object.keys(details) as (keyof typeof details)[]).some((k) => details[k] !== kept[k]);
    if (changed && !(await app.saveMyDetails(details))) { setWrong(T().notSaved); setBusy(false); return; }
    const ok = await new Promise<boolean>((done) => { app.saveProfile({ name: form.name.trim(), bio: form.about.trim() }, done); });
    setBusy(false);
    if (ok) onBack();
  };
  const line = (key: keyof typeof form, label: string, more?: React.InputHTMLAttributes<HTMLInputElement>, why?: string) => h('label', null, h('span', null, label), h('input', Object.assign({ type: 'text', value: form[key], onChange: typed(key) }, more)), why ? h('small', null, why) : null);
  const plain = { autoCapitalize: 'none', spellCheck: false };
  return h(window.MePerson.Panel, { title: T().aboutMe, onBack },
    h('form', { className: 'me-form', noValidate: true, 'data-about': '', onSubmit: save },
      line('name', E.name, { maxLength: 80, autoComplete: 'name' }),
      h('label', null, h('span', null, E.about), h('textarea', { rows: 3, maxLength: ABOUT_MAX, value: form.about, onChange: typed('about') }), h('small', null, form.about.length + '/' + ABOUT_MAX)),
      kept.ready ? h(React.Fragment, null,
        line('home', E.area, { maxLength: 60 }, E.areaHint),
        line('instagram', E.instagram, plain),
        line('website', E.website, Object.assign({ inputMode: 'url' as const }, plain)),
        line('whatsapp', E.whatsapp, { type: 'tel' }, E.whatsappWhy)) : null,
      h(IntroVideo, { app }),
      wrong ? h('p', { role: 'alert', className: 'me-share-note' }, wrong) : null,
      h('button', { type: 'submit', className: 'me-spot-do', 'data-lead': '', disabled: busy }, busy ? E.saving : E.save)));
}

/** Kept as soon as it is chosen, apart from the rest of the form. */
function IntroVideo({ app }: { app: AboutApp }) {
  const V = T().video;
  const url = window.UI.safeUrl((app.myProfileMeta && app.myProfileMeta.profileVideoUrl) || '');
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<void>, done: string, failed: string) => {
    setBusy(true);
    try { await work(); app.toast(done, 'green'); } catch (e) { app.toast((e instanceof Error && e.message) || failed, 'red'); }
    setBusy(false);
  };
  const chosen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (file) run(async () => { app.updateProfileVideo(await window.uploadImage(file, { scope: 'profile-video' })); }, V.kept, V.failed);
  };
  return h('div', { className: 'me-form-part', role: 'group', 'aria-label': V.title, 'data-me': 'intro-video' },
    h('span', null, V.title),
    url ? h('video', { className: 'me-video', src: url, controls: true, playsInline: true, preload: 'metadata' }) : h('small', null, V.why),
    h('input', { ref: input, type: 'file', accept: 'video/mp4,video/webm,video/quicktime', hidden: true, 'aria-label': V.title, onChange: chosen }),
    h('div', { className: 'me-two' },
      url ? h('button', { type: 'button', disabled: busy, onClick: () => run(() => app.clearProfileVideo(), V.gone, V.failedOff) }, V.remove) : null,
      h('button', { type: 'button', disabled: busy, onClick: () => { if (input.current) input.current.click(); } }, busy ? V.working : url ? V.replace : V.add)));
}

export const MeEdit = { fills, furthest, held, cut, ideasFor, asHandle, SNAP };
window.MeEdit = MeEdit;
export { MePlace, MeUsername, MeAbout };
window.MePlace = MePlace;
window.MeUsername = MeUsername;
window.MeAbout = MeAbout;
