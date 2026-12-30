// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — About sections (migration 216)
//  ------------------------------------------------------------------
//  Five optional sections on a Contributor's page and on each of their Places: History, Beliefs, How to get involved,
//  Vision, Schedules. A section that is empty is never drawn.
//
//    window.AboutSections.View   the public sections (collapsible, plain text), read straight from listing_about
//    window.AboutSections.Card   the owner's editor, in the Dashboard's Profile tab
//
//  The database is the wall (Row Level Security): anyone reads a public listing's sections, only the owner or an active
//  editor writes them, and only for places that Contributor owns. This file only asks and paints.
//  Before migration 216 is applied the table is missing: the public sections draw nothing and the editor says so.
//  Text: MapV2Strings.sheet.lp.about. Styles: assets/map-v2.css (tokens only).
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect, useCallback } = React;

const KINDS = ['history', 'beliefs', 'involved', 'vision', 'schedules'];
const MAX = 2000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// eslint-disable-next-line no-control-regex
const BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;

const isUuid = (v) => typeof v === 'string' && UUID_RE.test(v);

// One section as it is saved: no control or direction-override characters, trimmed, at most 2000 characters.
function clean(text) {
  return String(text == null ? '' : text).replace(BAD, '').trim().slice(0, MAX);
}

// A saved row, as the five section texts (anything that is not a non-empty string is empty).
function fromRow(row) {
  const out = {};
  KINDS.forEach((k) => { out[k] = row && typeof row[k] === 'string' ? row[k] : ''; });
  return out;
}

// What a save sends: only the sections that changed, a cleared one as null.
function patchFor(values, existing) {
  const before = fromRow(existing);
  const patch = {};
  KINDS.forEach((k) => {
    const next = clean(values[k]);
    if (next !== before[k]) patch[k] = next === '' ? null : next;
  });
  return patch;
}

const missingTable = (err) => !!err && (err.code === '42P01' || err.code === 'PGRST205' || /listing_about/.test(String(err.message || '')) && /does not exist|schema cache/.test(String(err.message || '')));

async function readRow(sb, contributorId, placeId) {
  let q = sb.from('listing_about').select('id, ' + KINDS.join(', ')).eq('contributor_id', contributorId);
  q = placeId ? q.eq('place_id', placeId) : q.is('place_id', null);
  return q.maybeSingle();
}

function S() { return window.MapV2Strings.sheet.lp.about; }

/** Did they write any? For the page's editor, which only offers to move what is there. */
async function written(sb, contributorId: string): Promise<boolean> {
  if (!sb || !isUuid(contributorId)) return false;
  const { data, error } = await readRow(sb, contributorId, null);
  const v = fromRow(error ? null : data);
  return KINDS.some((k) => !!v[k]);
}

/**
 * empty: what to draw once they are read and there are none (the portal says so; the public page draws nothing).
 * said: the sections as they are being written (details.tsx); then nothing is read.
 */
function View({ contributorId, placeId, Wrap, empty, said }: { contributorId: any; placeId?: any; Wrap?: Fn; empty?: any; said?: Record<string, string> }) {
  const [row, setRow] = useState(null);
  const [read, setRead] = useState(false);
  useEffect(() => {
    let live = true;
    const sb = window.CC_SUPABASE;
    if (said || !sb || !isUuid(contributorId) || (placeId && !isUuid(placeId))) return undefined;
    (async () => {
      try {
        const { data, error } = await readRow(sb, contributorId, placeId || null);
        if (live && !error && data) setRow(data);
      } catch (e) { /* the sections are optional */ }
      if (live) setRead(true);
    })();
    return () => { live = false; };
  }, [contributorId, placeId, !said]);     // eslint-disable-line react-hooks/exhaustive-deps

  const v = fromRow(said || row);
  const shown = KINDS.filter((k) => v[k]);
  if (!shown.length) return (read && empty) || null;
  const T = S();
  const Box = Wrap || (({ children }) => h('section', { 'data-about': 'box' }, children));
  return h(Box, { id: 'about', title: T.title },
    h('div', { 'data-about': 'list' }, shown.map((k) => h('details', { key: k, 'data-about': k },
      h('summary', null, T.kinds[k]),
      h('p', { 'data-about': 'text' }, v[k])))));
}

function Card({ contributorId, places, canEdit, only }: { contributorId: any; places: any; canEdit: boolean; only: any }) {      // only: the one place these are about
  const app = window.useApp ? window.useApp() : {};
  const sb = window.CC_SUPABASE;
  const [scope, setScope] = useState(only || '');
  const [row, setRow] = useState(null);
  // what is typed and not saved yet, page by page: it stays when the card closes (store.tsx)
  const [typed, setTyped] = window.useKept('about:' + contributorId, {});
  const values = Object.assign(fromRow(row), typed[scope]);
  const [state, setState] = useState('loading');
  const [busy, setBusy] = useState(false);
  const live = (places || []).filter((p) => p && p.status !== 'cancelled' && isUuid(p.id));

  const load = useCallback(async () => {
    if (!sb || !isUuid(contributorId)) { setState('off'); return; }
    setState('loading');
    try {
      const { data, error } = await readRow(sb, contributorId, scope || null);
      if (error) throw error;
      setRow(data || null);
      setState('ready');
    } catch (e) {
      setState(missingTable(e) ? 'soon' : 'error');
    }
  }, [contributorId, scope]);
  useEffect(() => { load(); }, [load]);

  const save = async (e) => {
    e.preventDefault();
    const patch = patchFor(values, row);
    if (!Object.keys(patch).length || busy) return;
    setBusy(true);
    try {
      let res;
      if (row && row.id) {
        res = await sb.from('listing_about').update(patch).eq('id', row.id).select('id, ' + KINDS.join(', ')).single();
      } else {
        res = await sb.from('listing_about').insert(Object.assign({ contributor_id: contributorId, place_id: scope || null }, patch)).select('id, ' + KINDS.join(', ')).single();
      }
      if (res.error) throw res.error;
      setRow(res.data);
      setTyped((was) => Object.assign({}, was, { [scope]: Object.fromEntries(Object.entries(was[scope] || {}).filter(([k, words]) => words !== values[k])) }));   // what was typed meanwhile stays
      if (app.toast) app.toast('Your About sections are saved.', 'gold');
      if (window.MapV2Sheet && window.MapV2Sheet.forgetDetail && app.activeContributor && app.activeContributor.slug) window.MapV2Sheet.forgetDetail(app.activeContributor.slug);
    } catch (err) {
      if (app.toast) app.toast('We could not save that. Try again.', 'error');
    }
    setBusy(false);
  };

  const { Button, Textarea } = window.UI;
  const Icon = window.Icon;
  const dirty = Object.keys(patchFor(values, row)).length > 0;
  const T = S();
  const shell = (children) => h('div', { className: 'bg-card rounded-2xl border border-border p-4 space-y-4 fade-in', 'data-card': 'about-sections' },
    h('div', { className: 'flex items-start gap-2.5' },
      h('div', { className: 'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-accent text-gold-dark' }, h(Icon, { name: 'BookOpen', size: 17 })),
      h('div', null,
        h('p', { className: 'text-sm font-bold text-foreground leading-tight' }, 'About sections'),
        h('p', { className: 'text-xs text-muted-foreground mt-0.5 leading-relaxed' },
          'Tell your story on your public page: history, beliefs, how to get involved, vision and schedules. Leave a section empty to hide it.'))),
    children);

  if (state === 'off') return null;
  if (state === 'soon') return shell(h('p', { className: 'text-xs text-muted-foreground' }, 'About sections are not available yet.'));
  if (state === 'error') return shell(h('p', { className: 'text-xs text-muted-foreground' }, 'Your About sections could not be loaded.'));

  return shell(h('form', { className: 'space-y-4', onSubmit: save },
    live.length && !only ? h('label', { className: 'block space-y-1.5' },
      h('span', { className: 'text-xs font-bold text-foreground' }, 'Which page'),
      h('select', {
        'aria-label': 'Which page are these sections for?', value: scope, disabled: busy, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setScope(e.target.value),   // a save lands on the page it was made for
        className: 'w-full px-3.5 py-2.5 bg-card border border-border rounded-xl text-sm text-foreground',
      }, [h('option', { key: 'me', value: '' }, 'My Contributor page')].concat(live.map((p) => h('option', { key: p.id, value: p.id }, p.name || 'Place'))))) : null,
    state === 'loading' ? h('p', { className: 'text-xs text-muted-foreground' }, 'Loading…') : KINDS.map((k) => h('label', { key: k, className: 'block space-y-1.5' },
      h('span', { className: 'flex items-center justify-between text-xs font-bold text-foreground' },
        T.kinds[k], h('span', { className: 'font-normal text-muted-foreground' }, values[k].length + ' / ' + MAX)),
      h(Textarea, {
        rows: 3, maxLength: MAX, value: values[k], disabled: !canEdit,
        'aria-label': T.kinds[k], placeholder: T.hints[k],
        onChange: (e) => { const val = e.target.value; setTyped((was) => Object.assign({}, was, { [scope]: Object.assign({}, was[scope], { [k]: val }) })); },
      }))),
    canEdit && state === 'ready' ? h(Button, { variant: 'primary', type: 'submit', icon: 'Save', disabled: busy || !dirty, className: 'w-full' }, busy ? 'Saving…' : 'Save sections') : null));
}

export const AboutSections = { KINDS, MAX, clean, fromRow, patchFor, isUuid, readRow, written, View, Card };
window.AboutSections = AboutSections;
