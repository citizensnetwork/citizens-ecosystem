// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the pieces the Contributor portal and the page editor are both made of (portal.tsx, studio.tsx, create.tsx).
//  ------------------------------------------------------------------
//    · Section, Row, Item, Tog, Choice, Splash, Plate, Field: how a line, a switch, a choice and a field look; Doors: the large ways in
//    · Pull: the pull-up every deeper thing opens in, with its explanation always in view under its title
//    · Menu: what can be done with one item, in one order everywhere: the everyday things, then what can be changed, telling
//      people, the people themselves, how it is going, and last what takes it away, which is always asked once more
//    · useDisplay: the buttons and rows a Contributor chose; DisplayGroup: one of those choices, switched and put in order;
//      RowTitles: their own words above those rows (migration 227)
//    · Drafts: what somebody began and did not finish, kept by the server for the owner alone
//
//  Words: MapV2Strings.portal and .studio. Styles: assets/map-v2.css, "Contributor portal". Public surface: window.PortalKit.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect, useMemo, useRef } = React;
const P = window.CCPortal;
const S = () => window.MapV2Strings.portal;
const Glyph = (props) => (window.Icon ? h(window.Icon, props) : null);
const useBackGuard = window.useBackGuard || function () {};
const TABBABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex="0"]';

function Section({ title, link, children, id, why }: { title: string; link?: any; children?: React.ReactNode; id: string; why?: any }) {
  return h('section', { 'data-mv2': 'cp-section', 'data-section': id, 'aria-label': title },
    h('div', { 'data-mv2': 'portal-h' }, h('h2', { 'data-mv2': 'cp-h' }, title), link || null),
    why ? h('small', null, why) : null, children);
}
const LinkButton = ({ label, onClick }: { label: string; onClick: Fn }) => h('button', { type: 'button', 'data-mv2': 'portal-link', onClick }, label);

/** One line that opens something: an icon or a picture, a title, a line under it, a count or a tag. `menu`: it opens the item's menu. */
function Row({ icon, media, title, sub, count, tag, onClick, disabled, hook, menu }: { icon?: string; media?: any; title?: string; sub?: string; count?: any; tag?: string; onClick?: Fn; disabled?: boolean; hook?: any; menu?: boolean }) {
  return h('button', Object.assign({ type: 'button', 'data-mv2': 'portal-row', onClick, disabled: disabled || undefined, 'aria-haspopup': menu ? 'dialog' : undefined }, hook),
    media || h('span', { 'data-mv2': 'portal-ico' }, Glyph({ name: icon, size: 18 })),
    h('span', { 'data-mv2': 'portal-row-text' }, h('b', null, title), sub ? h('small', null, sub) : null),
    count ? h('span', { 'data-mv2': 'portal-count' }, count) : null,
    tag ? h('span', { 'data-mv2': 'portal-tag' }, tag) : null,
    disabled ? null : Glyph({ name: menu ? 'MoreHorizontal' : 'ChevronRight', size: menu ? 18 : 16, 'aria-hidden': true }));
}
function Tog({ on, onChange, label, why, disabled }: { on: boolean; onChange: Fn; label: string; why?: string; disabled?: boolean }) {
  const id = React.useId();
  return h('button', {
    type: 'button', role: 'switch', 'data-mv2': 'portal-toggle', 'aria-checked': on ? 'true' : 'false', 'aria-labelledby': id + 'l',
    'aria-describedby': why ? id + 'w' : undefined, 'aria-disabled': disabled ? 'true' : undefined, onClick: () => { if (!disabled) onChange(!on); },
  }, h('span', null, h('b', { id: id + 'l' }, label), why ? h('small', { id: id + 'w' }, why) : null), h('i', { 'aria-hidden': 'true' }));
}
/** A card with the section's colours soaking through: the picture, blurred, behind the glass. */
function Splash({ src, cat, children }: { src: any; cat: any; children?: React.ReactNode }) {
  return h('div', { 'data-mv2': 'portal-splash' },
    h('div', { 'data-mv2': 'portal-splash-bg', 'aria-hidden': 'true' }, h(window.UI.SmartImage, { src, cat, alt: '', className: 'w-full h-full' })), children);
}
/** The large way in to something, in the colours of what it is about: how it looks, and its details. One of each for a page and a place. */
interface Way { src?: string; cat: unknown; icon: string; title: string; sub: string; onClick: () => void; hook?: Record<string, string> }
const Doors = ({ ways }: { ways: (Way | null)[] }) => h('div', { 'data-mv2': 'portal-doors' }, ways.filter((w): w is Way => !!w)
  .map(({ src, cat, ...row }) => h(Splash, { key: row.title, src, cat }, h(Row, row))));
/** A choice of a few, as pressed buttons (not tabs: they change what is on this card, not the page). `scroll`: more than fit side by side. */
function Choice({ options, value, onPick, label, scroll }: { options: any; value: number | string; onPick: Fn; label: string; scroll?: boolean }) {
  return h('div', { 'data-mv2': 'portal-choice', 'data-scroll': scroll ? '' : undefined, role: 'group', 'aria-label': label }, options.map((o) => h('button', {
    key: o.id, type: 'button', 'data-choice': o.id, 'aria-pressed': value === o.id ? 'true' : 'false', onClick: () => onPick(o.id),
  }, o.label)));
}
/** The same as chips that wrap, for more choices or longer ones. options: [{ id, label, icon }] */
function Chips({ options, value, onPick, label }: { options: any; value?: any; onPick: Fn; label: string }) {
  return h('div', { 'data-mv2': 'portal-chips', role: 'group', 'aria-label': label }, options.map((o) => h('button', {
    key: o.id, type: 'button', 'data-mv2': 'portal-chip', 'data-choice': o.id, 'aria-pressed': value === undefined ? undefined : (value === o.id ? 'true' : 'false'), onClick: () => onPick(o.id),
  }, o.icon ? Glyph({ name: o.icon, size: 16, 'aria-hidden': true }) : null, o.label)));
}
/** A labelled field: `area` for the rows of a text area; the rest goes to the input. */
function Field({ label, area, hint, ...own }: { label: string; area?: number; hint?: any; [prop: string]: any }) {
  return h('label', { 'data-mv2': 'portal-field' }, h('span', null, label),
    area ? h('textarea', Object.assign({ rows: area }, own)) : h('input', Object.assign({ type: 'text' }, own)), hint ? h('small', null, hint) : null);
}

let returned: HTMLElement | null = null;      // where focus last went back to: one dialog may take another's place

/**
 * What every full-height dialog here does: the page behind is out of reach, focus moves in, stays in and goes back, Escape and Back
 * close it. covered: something else is on top of it for now. onBack: when Back does something else than close it (store.tsx: it may
 * answer 'stay'). guarded: false when what opened it answers Back itself. Returns the refs of the card and of its heading.
 */
function useDialog({ onClose, onBack, guarded, covered }: { onClose: Fn; onBack: Fn; guarded: boolean; covered: any }) {
  const card = useRef(null);
  const heading = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  const isCovered = useRef(covered);
  isCovered.current = covered;
  useBackGuard(guarded !== false, onBack || onClose);
  const opener = useRef<any>(document.activeElement);
  // the page behind is out of reach while this is on top; a form opened over it (it lives in the page) takes its place back
  useEffect(() => {
    const root = document.getElementById('root');
    if (!root || covered) return undefined;
    const before = !!root.inert;
    root.inert = true;
    return () => { root.inert = before; };
  }, [covered]);
  // declared after the one above on purpose: on closing, the page is in reach again before focus goes back into it
  useEffect(() => {
    const from = opener.current && opener.current.isConnected ? opener.current : returned;
    if (heading.current) heading.current.focus({ preventScroll: true });
    const before = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = before;
      if (from && from.isConnected && from.focus) { from.focus({ preventScroll: true }); returned = from; }
    };
  }, []);
  useEffect(() => {
    const mine = () => {
      if (isCovered.current || !card.current) return false;
      const over = document.activeElement && document.activeElement.closest('[role="dialog"], [role="alertdialog"]');
      return !over || over === card.current;      // a dialog opened on top answers for itself
    };
    // Escape is heard last, so an open question or a field inside can take it first (it stops the event)
    const onEscape = (e) => { if (e.key === 'Escape' && !e.defaultPrevented && mine() && !document.querySelector('[data-overlay]')) { e.preventDefault(); close.current(); } };
    const onTab = (e) => {
      if (e.key !== 'Tab' || !mine()) return;
      const all = Array.from<HTMLElement>(card.current.querySelectorAll(TABBABLE)).filter((n) => n.getClientRects().length && !n.closest('[inert]'));
      if (!all.length) return;
      const i = all.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey ? i <= 0 : i === all.length - 1 || i === -1) { e.preventDefault(); all[e.shiftKey ? all.length - 1 : 0].focus(); }
    };
    document.addEventListener('keydown', onEscape);
    document.addEventListener('keydown', onTab, true);
    return () => { document.removeEventListener('keydown', onEscape); document.removeEventListener('keydown', onTab, true); };
  }, []);
  return { card, heading };
}

/**
 * The pull-up every deeper thing opens in. why: what this is about, always in view under the title however far the rest is scrolled;
 * foot: the buttons that stay at the bottom; over: it belongs to the page editor, so it stands above it.
 */
function Pull({ title, why, onClose, onBack, children, backdrop, guarded, covered, foot, over }: { title: string; why?: string; onClose: Fn; onBack?: Fn; children?: React.ReactNode; backdrop?: any; guarded?: boolean; covered?: boolean; foot?: any; over?: boolean }) {
  const { card, heading } = useDialog({ onClose, onBack, guarded, covered });
  const id = React.useId();
  return ReactDOM.createPortal(h('div', {
    'data-mv2': 'portal-scrim', 'data-covered': covered ? '' : undefined, 'data-over': over ? '' : undefined, onClick: (e: React.MouseEvent<HTMLDivElement>) => { if (e.target === e.currentTarget) onClose(); },
  },
    h('div', { ref: card, 'data-mv2': 'portal-pull', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id, 'aria-describedby': why ? id + 'w' : undefined },
      backdrop || null,
      h('div', { 'data-mv2': 'portal-pull-bar' },
        h('div', null, h('h2', { id, ref: heading, tabIndex: -1 }, title), why ? h('p', { id: id + 'w' }, why) : null),
        h('button', { type: 'button', 'data-mv2': 'portal-close', 'aria-label': S().close, onClick: onClose }, Glyph({ name: 'X', size: 18 }))),
      h('div', { 'data-mv2': 'portal-pull-body' }, children),
      foot ? h('div', { 'data-mv2': 'portal-pull-foot' }, foot) : null)), document.body);
}
/** The soft picture at the top of a pull-up. */
const PullPicture = ({ src, cat }: { src: any; cat: any }) => h('div', { 'data-mv2': 'portal-pull-bg', 'aria-hidden': 'true' }, h(window.UI.SmartImage, { src, cat, alt: '', className: 'w-full h-full' }));
/** The forms from before the dark look keep their own light plate, so their words stay readable on it. */
const Plate = ({ children }: { children?: React.ReactNode }) => h('div', { 'data-mv2': 'portal-plate' }, children);

/** Two presses for what takes something away: the second one says what happens. */
function Sure({ label, ask, yes, no, onYes }: { label?: string; ask?: string; yes?: string; no?: string; onYes?: Fn }) {
  const [open, setOpen] = useState(false);
  if (!open) return h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-tone': 'stop', onClick: () => setOpen(true) }, label);
  return h('div', { 'data-mv2': 'portal-ask', role: 'alert' }, h('b', null, ask),
    h('div', { 'data-mv2': 'cp-actions' },
      h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-tone': 'stop', onClick: () => { setOpen(false); onYes(); } }, yes),
      h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: () => setOpen(false) }, no)));
}

/**
 * One item's menu. A part with nothing in it is not drawn.
 *   show    the item itself, as visitors see it
 *   two     [{ label, onClick, primary }]              an answer somebody waits for: yes, and not this time
 *   ways    [Doors' ways]                              where it is changed: how it looks, and its details
 *   tiles   [{ icon, label, onClick, primary }]        the everyday things
 *   groups  [{ title, rows: [Row props] }]             with no title: a few rows that need none
 *   main    { icon, label, onClick }                   what brings it back, or puts it up
 *   end     { label, ask, yes, no, onYes }             what takes it away
 *   foot    a last word under it all
 */
function Menu({ show, two, ways, tiles, groups, main, end, foot, hook }: { show?: any; two?: { label: string; onClick: () => void; primary?: boolean }[]; ways?: (Way | null)[]; tiles?: any; groups?: any; main?: any; end?: any; foot?: React.ReactNode; hook?: any }) {
  const some = (tiles || []).filter(Boolean);
  return h('div', Object.assign({ 'data-mv2': 'portal-stack' }, hook),
    show || null,
    two ? h('div', { 'data-mv2': 'cp-actions' }, two.map((t) => h(window.PageHero.Button, { key: t.label, primary: t.primary, label: t.label, onClick: t.onClick }))) : null,
    ways && ways.some(Boolean) ? h(Doors, { ways }) : null,
    some.length ? h('div', { 'data-mv2': 'portal-tiles' }, some.map((t) => h('button', {
      key: t.label, type: 'button', 'data-mv2': 'portal-tile', 'data-primary': t.primary ? '' : undefined, onClick: t.onClick,
    }, Glyph({ name: t.icon, size: 22 }), t.label))) : null,
    (groups || []).map((g) => { const rows = g ? g.rows.filter(Boolean) : []; return rows.length ? h('div', { key: g.title || 'rows', 'data-mv2': 'portal-group' },
      g.title ? h('h3', { 'data-mv2': 'cp-h' }, g.title) : null, h('div', { 'data-mv2': 'portal-list' }, rows.map((r) => h(Row, Object.assign({ key: r.title }, r))))) : null; }),
    main ? h(window.PageHero.Button, { primary: true, icon: main.icon, label: main.label, onClick: main.onClick }) : null,
    end ? h(Sure, end) : null, foot || null);
}

// ── what a Contributor shows ──────────────────────────────────────

/**
 * What the Contributor shows: { status: 'loading' | 'ok' | 'missing', groups, value, save(surface, part, keys), usual() }.
 * groups: CCPortal.displayGroups; value: the same in the shape every page reads. usual() goes back to the defaults.
 */
function useDisplay(contributorId) {
  const [st, setSt] = useState<any>({ status: 'loading', groups: [] });
  const [again, setAgain] = useState(0);
  useEffect(() => {
    const sb = window.CC_SUPABASE;
    if (!sb || !contributorId) { setSt({ status: 'missing', groups: [] }); return undefined; }
    let live = true;
    Promise.all([
      sb.from('display_groups').select('surface,part,most'), sb.from('display_options').select('surface,part,key,sort,is_default'),
      sb.from('contributor_display').select('*').eq('contributor_id', contributorId),      // titles are there once migration 227 is
    ]).then((r) => { if (live) setSt(r.some((x) => x.error) ? { status: 'missing', groups: [] } : { status: 'ok', groups: P.displayGroups(r[0].data, r[1].data, r[2].data) }); })
      .catch(() => { if (live) setSt({ status: 'missing', groups: [] }); });
    return () => { live = false; };
  }, [contributorId, again]);
  const value: any = useMemo(() => (st.status === 'ok' ? P.displayOf(st.groups) : null), [st]);
  /** titles: their own words above rows, saved with what shows; left out, the ones there are stay. */
  const save = async (surface, part, keys, titles?: Record<string, string>) => {
    const was = st;
    setSt({ status: 'ok', groups: st.groups.map((g) => (g.surface === surface && g.part === part ? Object.assign({}, g, { show: keys, chosen: true }, titles ? { titles } : null) : g)) });
    const { error } = await window.CC_SUPABASE.from('contributor_display')
      .upsert(Object.assign({ contributor_id: contributorId, surface, part, keys }, titles ? { titles } : null), { onConflict: 'contributor_id,surface,part' });
    if (error) setSt(was);
    return !error;
  };
  /** Their own words above one row; '' takes the app's words again. What shows is stored with it, so the row stays where it is. */
  const saveTitle = async (surface, key, words) => {
    const was = st;
    const g = st.groups.find((x) => x.surface === surface && x.part === 'section');
    const titles = Object.assign({}, g.titles);
    if (words) titles[key] = words; else delete titles[key];
    setSt({ status: 'ok', groups: st.groups.map((x) => (x === g ? Object.assign({}, g, { titles, chosen: true }) : x)) });
    const { error } = await window.CC_SUPABASE.from('contributor_display')
      .upsert({ contributor_id: contributorId, surface, part: 'section', keys: g.show, titles }, { onConflict: 'contributor_id,surface,part' });
    if (error) setSt(was);
    return !error;
  };
  const usual = async () => {
    const { error } = await window.CC_SUPABASE.from('contributor_display').delete().eq('contributor_id', contributorId);
    setAgain((n) => n + 1);
    return !error;
  };
  return { status: st.status, groups: st.groups, value, save, saveTitle, usual, reload: () => setAgain((n) => n + 1) };
}

/**
 * One group of choices (the buttons of a place, the rows of an event), saved as they are pressed. Every choice, limit and default is a
 * row in the database; one this app has no word for yet is left out. The chosen ones come first, in the order people see them, with
 * their place in it to move. lacks(key): what is missing before this button has something behind it, '' when nothing is.
 */
// the rows whose words can be the Contributor's own; a social row is named after its platform
const OWN_TITLES = ['gallery', 'events', 'posts'];
const TITLE_MAX = 30;
function RowTitle({ label, usual, value, onSave }: { label: any; usual: any; value: any; onSave: Fn }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const keep = () => { const words = text.replace(/\s+/g, ' ').trim(); if (words !== value) onSave(words); };
  // leaving the field saves it, and so does leaving with the field still open (Back closes the card without a blur)
  const leave = useRef(keep);
  leave.current = keep;
  useEffect(() => () => leave.current(), []);
  return h(Field, { label, placeholder: usual, value: text, maxLength: TITLE_MAX, onChange: (e) => setText(e.target.value), onBlur: keep, onKeyDown: (e) => { if (e.key === 'Enter') keep(); } });
}
/** What stands above each row that shows, in the Contributor's own words. Nothing before migration 227 is live. */
function RowTitles({ display, surface, locked, onSave }: { display: any; surface: any; locked?: boolean; onSave: Fn }) {
  const { live } = window.CCDetails.useChoices('event');
  const g = display.groups.find((x) => x.surface === surface && x.part === 'section');
  const keys = g ? g.show.filter((k) => OWN_TITLES.indexOf(k) !== -1) : [];
  if (!live || locked || !keys.length) return null;
  const L = S().look;
  const sheet = window.MapV2Strings.sheet;
  const usual = { gallery: sheet.tabs.gallery, events: sheet.pull.events[surface], posts: sheet.tabs.posts };
  return h('div', { 'data-mv2': 'portal-group', 'data-group': surface + '.titles' },
    h('h3', { 'data-mv2': 'cp-h' }, L.own), h('small', null, L.ownWhy),
    keys.map((k) => h(RowTitle, { key: k, label: L.section[k], usual: usual[k], value: g.titles[k] || '', onSave: (words) => onSave(surface, k, words) })));
}
function DisplayGroup({ display, surface, part, title, note, locked, onSave, toast, lacks }: { display: any; surface: any; part: any; title: any; note?: any; locked?: boolean; onSave: Fn; toast: any; lacks?: any }) {
  const g = display.groups.find((x) => x.surface === surface && x.part === part);
  if (!g) return null;
  const L = S().look;
  const T = window.MapV2Strings.studio;
  const word = (key) => (part === 'social' ? window.DATA.getSocialPlatform(key).label : L[part][key] || '');
  const shown = g.show.filter((k) => g.options.indexOf(k) !== -1 && word(k));
  const rest = g.options.filter((k) => shown.indexOf(k) === -1 && word(k));
  const why = (k) => (lacks ? lacks(k) : '');
  const flip = (k) => {
    const next = P.toggled(shown, k, g.most);
    if (next === shown) { toast(L.upTo(g.most), 'gold'); return; }
    onSave(surface, part, next);
  };
  const line = (k, i: number) => h('div', { key: k, 'data-mv2': 'portal-order' },
    h(Tog, { label: word(k), why: why(k) || (i < 0 && part === 'button' ? T.underMore : ''), on: i >= 0, disabled: locked || (i < 0 && !!why(k)), onChange: () => flip(k) }),
    i >= 0 && shown.length > 1 && !locked ? h('span', { 'data-mv2': 'portal-moves' },
      h('button', { type: 'button', 'data-mv2': 'portal-round', 'aria-label': T.earlier(word(k)), disabled: i === 0, onClick: () => onSave(surface, part, window.CCStudio.moved(shown, i, -1)) }, Glyph({ name: 'ChevronUp', size: 18 })),
      h('button', { type: 'button', 'data-mv2': 'portal-round', 'aria-label': T.later(word(k)), disabled: i === shown.length - 1, onClick: () => onSave(surface, part, window.CCStudio.moved(shown, i, 1)) }, Glyph({ name: 'ChevronDown', size: 18 }))) : null);
  return h('div', { 'data-mv2': 'portal-group', 'data-group': surface + '.' + part },
    h('h3', { 'data-mv2': 'cp-h' }, title),
    h('div', { 'data-mv2': 'portal-card' }, shown.map(line), rest.map((k) => line(k, -1))),
    note || g.most ? h('small', null, [g.most ? L.upTo(g.most) : '', note].filter(Boolean).join(' ')) : null);
}

// ── drafts ────────────────────────────────────────────────────────
//  Kept by the server (contributor_drafts), for the owner alone: the database shows them to nobody else, not even an editor.

const listeners = new Set<() => void>();
const draftsAt = (slug) => '/api/contributor/' + encodeURIComponent(slug) + '/drafts';
async function saveDraft(slug, { id, type, title, form }) {
  const body = id ? { id, title, body: form } : { draft_type: type, title, body: form };
  const r = await window.authedFetch(draftsAt(slug), { method: id ? 'PATCH' : 'POST', body: JSON.stringify(body) }).catch(() => null);
  if (r && r.ok) listeners.forEach((fn) => fn());
  return !!(r && r.ok);
}
async function removeDraft(slug, id) {
  const r = await window.authedFetch(draftsAt(slug) + '?id=' + encodeURIComponent(id), { method: 'DELETE' }).catch(() => null);
  if (r && r.ok) listeners.forEach((fn) => fn());
  return !!(r && r.ok);
}
/** The owner's drafts, newest first: [{ id, type, title, form, at }]. */
function useDrafts(slug) {
  const [list, setList] = useState([]);
  useEffect(() => {
    if (!slug || !window.authedFetch) { setList([]); return undefined; }
    let live = true;
    const read = () => window.authedFetch(draftsAt(slug)).then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (!live || !j || !Array.isArray(j.drafts)) return;
      setList(j.drafts.map((d) => ({ id: d.id, type: d.draft_type, title: d.title, at: d.updated_at, form: window.CCStudio.fromDraft(d.draft_type, d.body) })));
    }).catch(() => {});
    read();
    listeners.add(read);
    return () => { live = false; listeners.delete(read); };
  }, [slug]);
  return list;
}

// null is a number that has not arrived: never drawn as 0
const num = (n: number) => (n == null ? '\u2026' : Number(n)).toLocaleString('en-ZA').replace(/\u00a0/g, ' ');

export const PortalKit = {
  Glyph, Section, LinkButton, Row, Tog, Splash, Choice, Chips, Field, Pull, PullPicture, Plate, Sure, Menu, DisplayGroup, RowTitles, useDialog, useDisplay, Doors,
  Drafts: { use: useDrafts, save: saveDraft, remove: removeDraft }, num,
};
window.PortalKit = PortalKit;
