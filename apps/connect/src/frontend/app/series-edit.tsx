// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — adding a course, a playlist or a recording to a page (founder, 2027-01-01; drawing "Courses on Connect")
//  ------------------------------------------------------------------
//    List    the portal's section: what there is, how many began and finished each (counts, never names), and the way to add one
//    Tool    making or changing one, in the frame every tool stands in (tool-frame.tsx). Two tabs, and nothing has to be done in order:
//              What's in it          paste a YouTube link or a whole playlist, add sound files, words, a PDF or an event, and put them in order
//              Make it look great    the card as people see it, and a list that ticks itself
//
//  What can go in a kind, what its parts are called and whose words a recording may hold are rows in the database (CCSeries.readLists).
//  A YouTube link is looked up by the server (/api/contributor/<slug>/series/youtube). Files go straight to series-media as the person
//  signed in, and everything is saved in one go by save_series(): the database decides who may, what fits and what is missing.
//  What is begun and not saved waits while the app is open (kept-lib.tsx).
//
//  Words: MapV2Strings.seriesEdit. Styles: assets/create.css, "Courses and recordings". Tests: seriesEdit.test.tsx. Public: window.SeriesEdit.
// ════════════════════════════════════════════════════════════════════
import type { ReactNode, ChangeEvent } from 'react';
import type { Card, Kind, Part, PartKind, Source } from './series-lib';

const h = React.createElement;
const { useState, useEffect, useRef } = React;
const S = window.CCSeries;
const P = window.PortalKit;
const F = window.ToolFrame;
const W = () => window.MapV2Strings.seriesEdit;
const Glyph = (p: { name: string; size?: number }) => h(window.Icon, { ...p, 'aria-hidden': true });

/** A part as it is being made. `key` is its id once it is saved; `fresh` until then. */
interface Piece extends Omit<Part, 'id' | 'series_id' | 'position' | 'words'> { key: string; fresh: boolean; transcript: string }
interface Draft { id: string; slug: string; kind: string; title: string; about: string; who: string; learn: string[]; cover_path: string | null; source: string | null; source_who: string; talk: boolean; live: boolean; items: Piece[]; files: string[]; sent: string[] }
interface EventRow { id: string; title: string; startsAt?: string; status?: string; visibility?: string }
interface App { toast: (words: string, tone?: string) => void; go: (page: string, params?: object) => void }
interface Ctx { app: App; slug: string; contributorId: string; contributor: { name?: string; category?: string }; canEdit: boolean; events: EventRow[] }

const MB = 1024 * 1024;
const FILE_MB = 50;              // the bucket's own limit (migration 240)
const MAX = { parts: 200, learn: 6, title: 80, part: 120, section: 40, about: 600, who: 60, line: 80, source: 120, body: 20000, words: 100000, refs: 10, ref: 40 };
const SOUND: Record<string, string> = { mp3: 'audio/mpeg', m4a: 'audio/mp4' };
const PICTURE: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const LOOK_UP = 15000;

const empty = (kind: string): Draft => ({ id: '', slug: '', kind, title: '', about: '', who: '', learn: [], cover_path: null, source: null, source_who: '', talk: false, live: false, items: [], files: [], sent: [] });
const piece = (kind: PartKind, over: Partial<Piece>): Piece => ({ key: 'n' + crypto.randomUUID(), fresh: true, section: '', kind, title: '', seconds: null, youtube_id: null, yt_title: '', yt_channel: '', yt_gone: false, file_path: null, event_id: null, body: '', transcript: '', refs: [], ...over });
/** `files` are what it held when it was last saved, `sent` what has been put in the store since: whatever it ends up without is cleared away. */
const filesOf = (d: Pick<Draft, 'items' | 'cover_path'>) => d.items.map((i) => i.file_path).concat(d.cover_path).filter((p): p is string => !!p);

/** What stands between this and the page: nothing, or the first thing missing. */
type Gap = '' | 'parts' | 'name' | 'names' | 'words' | 'source';
function gapOf(d: Draft, kind: Kind | undefined, source: Source | undefined, live: boolean): Gap {
  if (live && !d.items.length) return 'parts';
  if (d.title.trim().length < 2) return 'name';
  if (d.items.some((i) => (i.kind === 'audio' || i.kind === 'text' || i.kind === 'file') && !i.title.trim())) return 'names';
  if (d.items.some((i) => i.kind === 'text' && !i.body.trim())) return 'words';
  if (live && kind && kind.needs_source && (!source || (source.asks_who && !d.source_who.trim()))) return 'source';
  return '';
}
/** The references in what somebody typed: "Luke 14:12-14, Romans 12:13". */
const refsIn = (text: string) => Array.from(new Set(text.split(/[;\n]|,(?=\s*(?:\d\s*)?[^\d\s])/).map((r) => r.replace(/\s+/g, ' ').trim().slice(0, MAX.ref)).filter((r) => r.length > 1))).slice(0, MAX.refs);
/** What save_series is sent: a part it knows only says what may change, so the progress of its people stays. */
function asSent(d: Draft, live: boolean) {
  const line = (t: string) => t.replace(/\s+/g, ' ').trim();
  return {
    series: { ...(d.id ? { id: d.id } : { kind: d.kind }), title: line(d.title), about: d.about.trim(), who: line(d.who), learn: d.learn.map(line).filter((l) => l.length > 1), cover_path: d.cover_path, source: d.source, source_who: line(d.source_who), talk: d.talk, live },
    items: d.items.map((i) => {
      const said = { section: line(i.section), title: line(i.title), body: i.body.trim(), transcript: i.transcript.trim(), refs: i.refs };
      return i.fresh ? { ...said, kind: i.kind, seconds: i.seconds, youtube_id: i.youtube_id, yt_title: i.yt_title, yt_channel: i.yt_channel || '', file_path: i.file_path, event_id: i.event_id } : { ...said, id: i.key };
    }),
  };
}
/** The database's refusals, in the app's own words. */
function refusal(e: { message?: string; code?: string } | null) {
  const said = (e && e.message) || '';
  return /series_limit/.test(said) ? W().limit : /series_parts_limit/.test(said) ? W().partsLimit : /series_source/.test(said) ? W().needs.source : /series_empty/.test(said) ? W().needs.parts
    : /not plain words|not a reference/.test(said) ? W().notPlain : e && e.code === '42501' ? W().denied : W().failed;
}

async function open(slug: string): Promise<Draft | null> {
  const whole = await S.read(slug);
  if (!whole) return null;
  const { data } = await window.CC_SUPABASE.from('series_items').select('id, transcript').eq('series_id', whole.id);
  const words = new Map(((data || []) as { id: string; transcript: string }[]).map((r) => [r.id, r.transcript]));
  const items = whole.items.map(({ id, section, kind, title, seconds, youtube_id, yt_title, yt_channel, yt_gone, file_path, event_id, body, refs }): Piece => ({ key: id, fresh: false, section, kind, title, seconds, youtube_id, yt_title, yt_channel, yt_gone, file_path, event_id, body, refs, transcript: words.get(id) || '' }));
  const d = { id: whole.id, slug, kind: whole.kind, title: whole.title, about: whole.about, who: whole.who, learn: whole.learn, cover_path: whole.card.cover, source: whole.source, source_who: whole.source_who, talk: whole.talk, live: whole.live, items };
  return { ...d, files: filesOf(d), sent: [] };
}

// ── files ───────────────────────────────────────────────────────────
const nameIn = (file: File) => file.name.replace(/\.[^.]*$/, '').replace(/[_\s]+/g, ' ').trim().slice(0, MAX.part);
/** How long a sound file is, or null when this browser can't tell. */
const lengthOf = (file: File) => new Promise<number | null>((done) => {
  const url = URL.createObjectURL(file);
  const a = new Audio();
  const end = (n: number | null) => { window.clearTimeout(late); URL.revokeObjectURL(url); a.removeAttribute('src'); done(n); };
  const late = window.setTimeout(() => end(null), 8000);
  a.preload = 'metadata';
  a.onloadedmetadata = () => end(Number.isFinite(a.duration) && a.duration >= 1 ? Math.min(86400, Math.round(a.duration)) : null);
  a.onerror = () => end(null);
  a.src = url;
});
/** Puts a file among this organisation's own. Its path, or why not. */
async function send(contributorId: string, file: File, ext: string, type: string): Promise<{ path: string } | { why: string }> {
  if (file.size > FILE_MB * MB) return { why: W().file.big(FILE_MB) };
  const path = contributorId + '/' + crypto.randomUUID() + '.' + ext;
  const { error } = await window.CC_SUPABASE.storage.from(S.BUCKET).upload(path, file, { contentType: type, cacheControl: '31536000', upsert: false });
  if (!error) return { path };
  const room = await window.CC_SUPABASE.rpc('series_has_room', { _contributor: contributorId });
  return { why: room.data === false ? W().file.full : W().file.failed };
}

// ── what is in it ───────────────────────────────────────────────────
function Paste({ ctx, d, set, put }: { ctx: Ctx; d: Draft; set: (patch: Partial<Draft>) => void; put: (list: Piece[]) => void }) {
  const N = W().paste;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  const look = async (input: string) => {
    if (!input.trim() || busy) return;
    setBusy(true);
    setSaid('');
    type Found = { error?: string; title?: string; videos?: { id: string; title: string; channel: string; seconds: number | null }[]; left_out?: number; more?: boolean };
    const answer: Found = await window.authedFetch('/api/contributor/' + encodeURIComponent(ctx.slug) + '/series/youtube', { method: 'POST', body: JSON.stringify({ input: input.trim() }), signal: AbortSignal.timeout(LOOK_UP) })
      .then((r) => r.json() as Promise<Found>).catch(() => ({ error: 'unavailable' }));
    setBusy(false);
    if (!answer.videos) { setSaid(N.errors[answer.error as keyof typeof N.errors] || N.errors.unavailable); return; }
    const have = new Set(d.items.map((i) => i.youtube_id));
    const fresh = answer.videos.filter((v) => !have.has(v.id));
    const room = MAX.parts - d.items.length;
    put(fresh.slice(0, room).map((v) => piece('video', { youtube_id: v.id, yt_title: v.title, yt_channel: v.channel, seconds: v.seconds })));
    if (!d.title && answer.title) set({ title: answer.title.slice(0, MAX.title) });
    setSaid([fresh.length ? N.found(Math.min(fresh.length, room)) : answer.videos.length ? N.here : '', answer.left_out ? N.leftOut(answer.left_out) : '', answer.more || fresh.length > room ? N.more : ''].filter(Boolean).join(' '));
    setText('');
  };
  return h('form', { 'data-mv2': 'se-paste', onSubmit: (e: React.FormEvent) => { e.preventDefault(); void look(text); } },
    h('label', null, h(Glyph, { name: 'Link', size: 19 }), h('span', { className: 'sr-only' }, N.label),
      h('input', { type: 'text', inputMode: 'url', autoComplete: 'off', value: text, placeholder: N.hint, 'aria-label': N.label, onChange: (e: ChangeEvent<HTMLInputElement>) => setText(e.target.value),
        // a pasted link needs no button
        onPaste: (e: React.ClipboardEvent<HTMLInputElement>) => { const t = e.clipboardData.getData('text'); if (/youtu/i.test(t) && !text) { e.preventDefault(); setText(t); void look(t); } } })),
    text || busy ? h('button', { type: 'submit', 'data-mv2': 'wz-chip', 'aria-pressed': 'true', disabled: busy }, busy ? N.busy : N.go) : null,
    h('p', { role: 'status', 'data-mv2': 'wz-fine' }, said));
}
const upcoming = (ctx: Ctx) => ctx.events.filter((e) => (e.visibility || 'public') === 'public' && (e.status || 'published') === 'published' && Date.parse(e.startsAt || '') > Date.now()).sort((a, b) => String(a.startsAt).localeCompare(String(b.startsAt)));
const nameOf = (p: Piece, ctx: Ctx) => p.title || p.yt_title || (p.event_id && (ctx.events.find((e) => e.id === p.event_id) || { title: '' }).title) || W().untitled;

/** One part, in a sheet of its own: its name, and what goes with it. Kept as it is typed. */
function PartPull({ p, kind, set, remove, onClose, ctx }: { p: Piece; kind: Kind; set: (patch: Partial<Piece>) => void; remove: () => void; onClose: () => void; ctx: Ctx }) {
  const N = W().part;
  const [refs, setRefs] = useState(p.refs.join(', '));
  const long = p.kind === 'video' || p.kind === 'audio';
  const typed = (key: 'title' | 'section' | 'body' | 'transcript') => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ [key]: e.target.value });
  return h(P.Pull, { title: nameOf(p, ctx), onClose, over: true, foot: h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-tone': 'main', onClick: onClose }, N.done) },
    h('div', { 'data-mv2': 'portal-stack' },
      h(P.Field, { label: N.title, value: p.title, maxLength: MAX.part, placeholder: p.yt_title || undefined, onChange: typed('title') }),
      kind.item_kinds.length > 1 ? h(P.Field, { label: N.section, value: p.section, maxLength: MAX.section, placeholder: N.sectionHint, onChange: typed('section') }) : null,
      h(P.Field, { label: p.kind === 'text' ? N.body.text : N.body.other, area: p.kind === 'text' ? 10 : 3, value: p.body, maxLength: MAX.body, onChange: typed('body') }),
      kind.item_kinds.length > 1 ? h(P.Field, { label: N.refs, value: refs, placeholder: N.refsHint, onChange: (e: ChangeEvent<HTMLInputElement>) => { setRefs(e.target.value); set({ refs: refsIn(e.target.value) }); } }) : null,
      long ? h(P.Field, { label: N.words, hint: N.wordsHint, area: 6, value: p.transcript, maxLength: MAX.words, onChange: typed('transcript') }) : null,
      h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-tone': 'stop', onClick: remove }, N.remove)));
}
function EventPull({ ctx, pick, onClose }: { ctx: Ctx; pick: (e: EventRow) => void; onClose: () => void }) {
  const N = W().part;
  const list = upcoming(ctx);
  return h(P.Pull, { title: N.pickEvent, onClose, over: true }, list.length ? h('div', { 'data-mv2': 'portal-list' }, list.map((e) => h(P.Row, { key: e.id, icon: 'CalendarDays', title: e.title, sub: window.MapV2Time.dateLine(e.startsAt || ''), onClick: () => pick(e) })))
    : h('p', { 'data-mv2': 'portal-empty' }, N.noEvents));
}
function Parts({ ctx, d, set, kinds, kind }: { ctx: Ctx; d: Draft; set: (patch: Partial<Draft> | ((was: Draft) => Partial<Draft>)) => void; kinds: Kind[]; kind: Kind }) {
  const N = W();
  const [at, setAt] = useState('');
  const [picking, setPicking] = useState(false);
  const [sending, setSending] = useState<string[]>([]);
  const [said, setSaid] = useState('');
  const can = (k: PartKind) => kind.item_kinds.indexOf(k) !== -1;
  const put = (list: Piece[]) => set((was) => ({ items: was.items.concat(list).slice(0, MAX.parts) }));
  const change = (key: string, patch: Partial<Piece>) => set((was) => ({ items: was.items.map((i) => (i.key === key ? { ...i, ...patch } : i)) }));
  const files = async (e: ChangeEvent<HTMLInputElement>, what: 'audio' | 'file') => {
    const list = Array.from(e.target.files || []).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
    e.target.value = '';
    setSaid('');
    for (const file of list) {
      const ext = (/\.([a-z0-9]+)$/i.exec(file.name) || ['', ''])[1].toLowerCase();
      const type = what === 'file' ? (ext === 'pdf' ? 'application/pdf' : '') : SOUND[ext];
      if (!type) { setSaid(N.file.kind); continue; }
      setSending((was) => was.concat(file.name));
      const [seconds, sent] = await Promise.all([what === 'audio' ? lengthOf(file) : Promise.resolve(null), send(ctx.contributorId, file, ext, type)]);
      setSending((was) => was.filter((n) => n !== file.name));
      if ('why' in sent) { setSaid(sent.why); break; }
      set((was) => ({ sent: was.sent.concat(sent.path) }));
      put([piece(what, { file_path: sent.path, title: nameIn(file), seconds })]);
    }
  };
  const pick = (icon: string, label: string, what: 'audio' | 'file', accept: string) => h('label', { key: what, 'data-mv2': 'wz-chip', 'data-any': '' }, h(Glyph, { name: icon, size: 16 }), label,
    h('input', { type: 'file', accept, multiple: what === 'audio', 'aria-label': label, onChange: (e: ChangeEvent<HTMLInputElement>) => { void files(e, what); } }));
  const press = (icon: string, label: string, go: () => void) => h('button', { key: label, type: 'button', 'data-mv2': 'wz-chip', onClick: go }, h(Glyph, { name: icon, size: 16 }), label);
  const adds = [
    can('audio') ? pick('Upload', N.adds.audio, 'audio', '.mp3,.m4a,audio/mpeg,audio/mp4') : null,
    can('text') ? press('Pencil', N.adds.text, () => { const p = piece('text', {}); put([p]); setAt(p.key); }) : null,
    can('file') ? pick('FileText', N.adds.file, 'file', '.pdf,application/pdf') : null,
    can('event') ? press('CalendarDays', N.adds.event, () => setPicking(true)) : null,
  ].filter(Boolean);
  const keys = d.items.map((i) => i.key);
  const of = (key: string) => d.items.find((i) => i.key === key) as Piece;
  const sub = (p: Piece) => (p.kind === 'event' ? window.MapV2Time.dateLine((ctx.events.find((e) => e.id === p.event_id) || { startsAt: '' }).startsAt || '') : S.span(p.seconds));
  const now = d.items.find((i) => i.key === at);
  return h(React.Fragment, null,
    !d.id && !d.items.length && kinds.length > 1 ? h(React.Fragment, null, h('h3', { 'data-mv2': 'se-h' }, N.which),
      h('div', { 'data-mv2': 'se-kinds', role: 'group', 'aria-label': N.which }, kinds.map((k) => h('button', { key: k.key, type: 'button', 'data-kind': k.key, 'aria-pressed': k.key === d.kind, onClick: () => set({ kind: k.key }) }, h(Glyph, { name: S.iconOf(k), size: 24 }), k.label)))) : null,
    can('video') ? h(Paste, { ctx, d, set, put }) : null,
    adds.length ? h('div', { 'data-mv2': 'wz-chips', role: 'group', 'aria-label': N.addLabel }, adds) : null,
    can('audio') ? h('p', { 'data-mv2': 'wz-fine' }, N.file.hint(FILE_MB)) : null,
    sending.map((n) => h('p', { key: n, role: 'status', 'data-mv2': 'se-sending' }, h(Glyph, { name: 'Upload', size: 16 }), N.sending(n))),
    said ? h('p', { role: 'alert', 'data-mv2': 'wz-fine' }, said) : null,
    keys.length ? h(React.Fragment, null, h('h3', { 'data-mv2': 'se-h' }, N.order), h('p', { 'data-mv2': 'wz-fine' }, N.holdOne),
      h('div', { 'data-mv2': 'se-order' }, h(window.Arrange.Sorter, { rows: keys, all: keys, label: (k) => nameOf(of(k), ctx), off: [], flip: () => {}, put: (all) => set((was) => ({ items: all.map((k) => was.items.find((i) => i.key === k)).filter((i): i is Piece => !!i) })),
        middle: (k) => { const p = of(k); const name = nameOf(p, ctx); return h('button', { type: 'button', 'data-mv2': 'se-part', 'data-kind': p.kind, 'aria-label': N.part.change(name), onClick: () => setAt(k) },
          p.youtube_id ? h('img', { src: S.videoPic(p.youtube_id), alt: '', loading: 'lazy' }) : h('i', null, h(Glyph, { name: S.PART_ICON[p.kind], size: 18 })),
          h('span', null, p.section ? h('em', null, p.section) : null, h('b', null, name), sub(p) ? h('small', null, sub(p)) : null)); },
        end: () => h(Glyph, { name: 'ChevronRight', size: 18 }) }))) : null,
    now ? h(PartPull, { key: now.key, p: now, kind, ctx, set: (patch) => change(now.key, patch), onClose: () => setAt(''), remove: () => { setAt(''); set((was) => ({ items: was.items.filter((i) => i.key !== now.key) })); } }) : null,
    picking ? h(EventPull, { ctx, onClose: () => setPicking(false), pick: (e) => { setPicking(false); put([piece('event', { event_id: e.id })]); } }) : null);
}

// ── make it look great ──────────────────────────────────────────────
function Line({ id, title, sub, full, at, go, children }: { id: string; title: string; sub: string; full: boolean; at: string; go: (id: string) => void; children?: ReactNode }) {
  const on = at === id;
  return h('li', { 'data-line': id, 'data-full': full ? '' : undefined },
    h(children ? 'button' : 'div', children ? { type: 'button', 'data-mv2': 'se-line', 'aria-expanded': on, onClick: () => go(on ? '' : id) } : { 'data-mv2': 'se-line' },
      h('i', null, full ? h(Glyph, { name: 'Check', size: 16 }) : null), h('span', null, h('b', null, title), h('small', null, sub)), children ? h(Glyph, { name: on ? 'ChevronUp' : 'ChevronDown', size: 19 }) : null),
    on && children ? h('div', { 'data-mv2': 'se-open' }, children) : null);
}
function Look({ ctx, d, set, kind, sources, asked }: { ctx: Ctx; d: Draft; set: (patch: Partial<Draft> | ((was: Draft) => Partial<Draft>)) => void; kind: Kind; sources: Source[]; asked: string }) {
  const N = W().check;
  const [at, setAt] = useState(asked);
  useEffect(() => { if (asked) setAt(asked); }, [asked]);
  const [said, setSaid] = useState('');
  const [drawn, setDrawn] = useState(!!window.SeriesCard);
  useEffect(() => { let on = true; if (!drawn) window.CCLater.load('series').then(() => { if (on) setDrawn(!!window.SeriesCard); }, () => {}); return () => { on = false; }; }, [drawn]);
  const source = sources.find((x) => x.key === d.source);
  const video = d.items.find((i) => i.youtube_id && !i.yt_gone);
  const card: Card = { id: d.id, slug: d.slug, kind: d.kind, title: d.title || W().untitled, about: d.about, who: d.who, live: true, cover: d.cover_path, video: video ? video.youtube_id : null, contributor: ctx.contributorId, by: ctx.contributor.name || '', by_slug: ctx.slug, by_logo: null, by_category: ctx.contributor.category || null, parts: d.items.length, seconds: 0, next: null, at: '' };
  const cover = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setSaid('');
    const small = await window.CCPhoto.shrink(file);
    const ext = PICTURE[small.type];
    if (!ext) { setSaid(W().file.kind); return; }
    setSaid(W().sending(file.name));
    const sent = await send(ctx.contributorId, small, ext, small.type);
    setSaid('why' in sent ? sent.why : '');
    if ('path' in sent) set((was) => ({ cover_path: sent.path, sent: was.sent.concat(sent.path) }));
  };
  const typed = (key: 'title' | 'who' | 'about' | 'source_who') => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ [key]: e.target.value });
  const many = kind.item_kinds.length > 1;
  const learn = d.learn.length ? d.learn : [''];
  const dates = d.items.filter((i) => i.kind === 'event').length;
  const who = kind.key === 'course' ? N.who.course : kind.key === 'audio' ? N.who.audio : N.who.other;
  return h(React.Fragment, null,
    h('div', { 'data-mv2': 'se-card', className: 'ex', inert: '', 'aria-label': W().asPeople }, drawn ? h(window.SeriesCard, { card, kind, go: () => {} }) : null),
    h('p', { 'data-mv2': 'wz-fine', 'data-mid': '' }, W().asPeople),
    h('ul', { 'data-mv2': 'se-check', role: 'list' },
      h(Line, { id: 'name', title: N.name, sub: d.title || N.nameHint, full: d.title.trim().length > 1 && !!(d.cover_path || video), at, go: setAt },
        h(P.Field, { label: N.nameHint, value: d.title, maxLength: MAX.title, onChange: typed('title') }),
        h('div', { 'data-mv2': 'wz-chips' }, h('label', { 'data-mv2': 'wz-chip', 'data-any': '' }, h(Glyph, { name: 'Image', size: 16 }), d.cover_path ? N.pictureNew : N.picture, h('input', { type: 'file', accept: Object.keys(PICTURE).join(','), 'aria-label': N.picture, onChange: (e: ChangeEvent<HTMLInputElement>) => { void cover(e); } })),
          d.cover_path && video ? h('button', { type: 'button', 'data-mv2': 'wz-chip', onClick: () => set({ cover_path: null }) }, N.pictureOff) : null), said ? h('p', { role: 'status', 'data-mv2': 'wz-fine' }, said) : null),
      h(Line, { id: 'who', title: who, sub: d.who || ctx.contributor.name || N.whoHint, full: !!d.who.trim(), at, go: setAt }, h(P.Field, { label: N.whoHint, value: d.who, maxLength: MAX.who, placeholder: ctx.contributor.name, onChange: typed('who') })),
      kind.needs_source ? h(Line, { id: 'source', title: N.source, sub: source ? source.label : N.tap, full: !!source && (!source.asks_who || !!d.source_who.trim()), at, go: setAt },
        h('p', { 'data-mv2': 'wz-fine' }, N.sourceWhy),
        h('div', { 'data-mv2': 'se-sources', role: 'group', 'aria-label': N.source }, sources.map((x) => h('button', { key: x.key, type: 'button', 'aria-pressed': x.key === d.source, onClick: () => set({ source: x.key }) }, h('span', null, h('b', null, x.label), h('small', null, x.hint)), x.key === d.source ? h(Glyph, { name: 'Check', size: 20 }) : null))),
        source && source.asks_who ? h(P.Field, { label: N.sourceWho, value: d.source_who, maxLength: MAX.source, onChange: typed('source_who') }) : null) : null,
      h(Line, { id: 'about', title: N.about, sub: d.about || N.aboutHint, full: !!d.about.trim(), at, go: setAt }, h(P.Field, { label: N.aboutHint, area: 3, value: d.about, maxLength: MAX.about, onChange: typed('about') })),
      many ? h(Line, { id: 'learn', title: N.learn, sub: d.learn.some((l) => l.trim()) ? N.learnCount(d.learn.filter((l) => l.trim()).length) : N.learnHint, full: d.learn.some((l) => l.trim().length > 1), at, go: setAt },
        learn.map((l, i) => h('input', { key: i, type: 'text', 'data-mv2': 'wz-field', value: l, maxLength: MAX.line, placeholder: N.learnHint, 'aria-label': N.learn + ' ' + (i + 1), onChange: (e: ChangeEvent<HTMLInputElement>) => set({ learn: learn.map((x, n) => (n === i ? e.target.value : x)) }) })),
        learn.length < MAX.learn && learn[learn.length - 1].trim() ? h('button', { type: 'button', 'data-mv2': 'wz-chip', onClick: () => set({ learn: learn.concat('') }) }, h(Glyph, { name: 'Plus', size: 16 }), N.learnMore) : null) : null,
      h(Line, { id: 'talk', title: N.talk, sub: d.talk ? N.on : N.off, full: d.talk, at, go: setAt }, h(P.Tog, { label: N.talk, why: N.talkWhy, on: d.talk, onChange: (talk: boolean) => set({ talk }) })),
      kind.item_kinds.indexOf('event') !== -1 ? h(Line, { id: 'dates', title: N.dates, sub: dates ? N.datesCount(dates) : N.datesWhy, full: dates > 0, at, go: setAt }) : null,
      h(Line, { id: 'open', title: N.open, sub: N.everyone, full: true, at, go: setAt })));
}

// ── the tool ────────────────────────────────────────────────────────
type Tab = 'parts' | 'look';
function Tool({ ctx, slug, onClose }: { ctx: Ctx; slug: string; onClose: () => void }) {
  const N = W();
  const [lists, setLists] = useState<{ kinds: Kind[]; sources: Source[] } | null>(null);
  const [kept, keep, drop] = window.useKept('series:' + ctx.contributorId + ':' + slug, null as Draft | null);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  const [tab, setTab] = useState<Tab>('parts');
  const [asked, setAsked] = useState('');
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(!!kept);
  const came = useRef(!!kept);
  const d = kept as Draft | null;
  useEffect(() => {
    let on = true;
    setFailed(false);
    Promise.all([S.readLists(), slug && !d ? open(slug) : Promise.resolve(null)]).then(([l, was]) => {
      if (!on) return;
      setLists(l);
      if (!d) { if (slug && !was) { setFailed(true); return; } keep(was || empty(l.kinds[0].key)); }
    }, () => { if (on) setFailed(true); });
    return () => { on = false; };
  }, [again]);   // eslint-disable-line react-hooks/exhaustive-deps
  const leave = () => { if (!changed) drop(); onClose(); };
  const { card, heading } = P.useDialog({ onClose: leave, onBack: leave, guarded: true, covered: false });
  const room = F.useRoom();
  const about = ctx.contributor.name || '';
  const kind = d && lists ? lists.kinds.find((k) => k.key === d.kind) : undefined;
  if (!d || !lists || !kind) {
    return ReactDOM.createPortal(h('div', { ref: card, 'data-mv2': 'wz', 'data-waiting': '', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'se-t' }, h(F.Top, { id: 'se-t', heading, title: N.title, about, onClose: leave }),
      failed ? h('div', { 'data-mv2': 'tf-failed', role: 'status' }, h('p', null, window.MapV2Strings.later.failed), h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: () => setAgain((n) => n + 1) }, window.MapV2Strings.later.retry)) : h(window.CrownWheel, { label: window.MapV2Strings.later.waiting })), document.body);
  }
  const set = (patch: Partial<Draft> | ((was: Draft) => Partial<Draft>)) => { keep((was: Draft) => ({ ...was, ...(typeof patch === 'function' ? patch(was) : patch) })); setChanged(true); };
  const source = lists.sources.find((x) => x.key === d.source);
  const sb = window.CC_SUPABASE;
  const clear = (paths: string[]) => { if (paths.length) void sb.storage.from(S.BUCKET).remove(paths); };
  const save = async (live: boolean) => {
    const gap = gapOf(d, kind, source, live);
    if (gap) {
      ctx.app.toast(N.needs[gap], 'gold');
      const look = gap === 'name' || gap === 'source';
      setTab(look ? 'look' : 'parts');
      if (look) { setAsked(''); window.setTimeout(() => setAsked(gap), 0); }
      return;
    }
    setBusy(true);
    const sent = asSent(d, live);
    const { error } = await sb.rpc('save_series', { _contributor: ctx.contributorId, _series: sent.series, _items: sent.items });
    setBusy(false);
    if (error) { ctx.app.toast(refusal(error), 'red'); return; }
    // what it no longer holds goes from the store too, so it makes room
    clear(d.files.concat(d.sent).filter((f) => filesOf(d).indexOf(f) === -1));
    drop();
    S.forget();
    ctx.app.toast(live === d.live ? N.saved : live ? N.savedLive : N.savedOff, 'gold');
    onClose();
  };
  const remove = async () => {
    setBusy(true);
    const { error } = await sb.from('series').delete().eq('id', d.id);
    setBusy(false);
    if (error) { ctx.app.toast(refusal(error), 'red'); return; }
    clear(d.files.concat(d.sent));
    drop();
    S.forget();
    ctx.app.toast(N.removed, 'gold');
    onClose();
  };
  const ready = !gapOf(d, kind, source, true);
  return ReactDOM.createPortal(h('div', { ref: card, 'data-mv2': 'wz', 'data-series': d.slug || 'new', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'se-t', style: room.px ? { '--wz-h': room.px + 'px' } as React.CSSProperties : undefined },
    h(F.Top, { id: 'se-t', heading, title: d.title || N.title, about, onClose: leave, tick: { label: busy ? N.saving : N.save, go: () => { void save(d.live); }, lit: changed, off: busy || !changed },
      tabs: [{ id: 'parts', label: N.tabs.parts, icon: 'ListOrdered', mark: d.items.length ? 'done' : undefined }, { id: 'look', label: N.tabs.look, icon: 'Sparkles', mark: ready ? 'done' : undefined }], at: tab, go: (id) => setTab(id as Tab), choose: N.title }),
    h('div', { 'data-mv2': 'se-scroll' }, h('div', { 'data-mv2': 'se-in' },
      came.current && changed ? h('p', { 'data-mv2': 'se-back' }, N.back, ' ', h('button', { type: 'button', 'data-mv2': 'portal-link', onClick: () => { clear(d.sent); came.current = false; setChanged(false); drop(); if (slug) { keep(null); setAgain((n) => n + 1); } else keep(empty(lists.kinds[0].key)); } }, N.fresh)) : null,
      tab === 'parts' ? h(Parts, { ctx, d, set, kinds: lists.kinds, kind }) : h(Look, { ctx, d, set, kind, sources: lists.sources, asked }),
      tab === 'parts' ? (d.items.length ? h('button', { type: 'button', 'data-mv2': 'wz-go', onClick: () => setTab('look') }, N.nextTab) : null)
        : h('button', { type: 'button', 'data-mv2': 'wz-go', disabled: busy || (d.live && !changed), onClick: () => { void save(true); } }, busy ? N.saving : d.live ? N.keepLive : N.live),
      tab === 'look' && d.id ? h('div', { 'data-mv2': 'cp-actions' },
        h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: () => { leave(); ctx.app.go('series', { slug: d.slug }); } }, N.open),
        d.live ? h('button', { type: 'button', 'data-mv2': 'cp-action', disabled: busy, onClick: () => { void save(false); } }, N.off) : null,
        h(P.Sure, { label: N.remove, ask: N.removeSure, yes: N.removeYes, no: window.MapV2Strings.portal.event.keep, onYes: () => { void remove(); } })) : null))), document.body);
}

// ── in the portal ───────────────────────────────────────────────────
interface Count { series_id: string; started: number; finished: number }
function List({ ctx }: { ctx: Ctx }) {
  const N = W();
  const { cards, kinds, ready } = S.useShelf(ctx.contributorId);
  const [counts, setCounts] = useState<Count[]>([]);
  const [at, setAt] = useState<string | null>(null);
  useEffect(() => {
    if (!ctx.canEdit || !cards.length) return undefined;
    let on = true;
    window.CC_SUPABASE.rpc('series_numbers', { _contributor: ctx.contributorId }).then(({ data }) => { if (on && Array.isArray(data)) setCounts(data as Count[]); });
    return () => { on = false; };
  }, [ctx.contributorId, ctx.canEdit, cards]);
  // before its tables are there, or when they can't be read, there is nothing to offer
  const [there, setThere] = useState(false);
  useEffect(() => { let on = true; S.readLists().then((l) => { if (on) setThere(l.kinds.length > 0); }, () => {}); return () => { on = false; }; }, []);
  if (!there || !ready || (!ctx.canEdit && !cards.length)) return null;
  const sub = (c: Card) => {
    const kind = kinds.find((k) => k.key === c.kind);
    const n = counts.find((x) => x.series_id === c.id);
    const size = kind ? window.MapV2Strings.series.count(c.parts, kind.part, kind.parts) : '';
    // nobody finishes a playlist: YouTube's player doesn't say when a video is over
    return [size, n && n.started ? (kind && kind.item_kinds.length === 1 && kind.item_kinds[0] === 'video' ? N.began(n.started) : N.numbers(n.started, n.finished)) : ''].filter(Boolean).join(', ');
  };
  return h(React.Fragment, null,
    h(P.Section, { id: 'series', title: N.row, link: ctx.canEdit ? h(P.LinkButton, { label: N.add, onClick: () => setAt('') }) : null },
      cards.length ? h('div', { 'data-mv2': 'portal-list' }, cards.map((c) => h(P.Row, { key: c.id, icon: S.iconOf(kinds.find((k) => k.key === c.kind)), title: c.title, sub: sub(c), tag: c.live ? '' : N.draft, hook: { 'data-series-row': c.slug }, onClick: () => (ctx.canEdit ? setAt(c.slug) : ctx.app.go('series', { slug: c.slug })) })))
        : h('p', { 'data-mv2': 'portal-empty' }, N.none)),
    at !== null ? h(Tool, { key: at || 'new', ctx, slug: at, onClose: () => setAt(null) }) : null);
}

export const SeriesEdit = { List, Tool, gapOf, asSent, refsIn, empty, piece };
window.SeriesEdit = SeriesEdit;
