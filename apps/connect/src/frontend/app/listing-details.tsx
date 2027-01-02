// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — what a listing says beyond its own columns: what it costs, a page to book on, what is good to know (migration 227).
//  ------------------------------------------------------------------
//  Every choice, its words and its order come from the database (listing_detail_options), so there is no list of them here. That same
//  read says whether migration 227 is live: without it nothing is asked for, drawn or saved, and no empty place is left for it.
//
//    { cost, costWords, booking, know: [keys], sections, buttons, rest, colour, accent, ground }   the shape the app holds; EMPTY says nothing. sections,
//                              buttons and rest are how one event is set out (migration 237), null: as its organisation's events are; the
//                              last three are its own colours (migration 241, look.tsx), '': those around it
//    useChoices(kind)          { live, cost: [{ id, label }], know: [{ id, label }] }
//    useDetails(type, item)    what a listing says, as words ready to draw: { cost, booking, know: [labels], live }
//    useStored(type, id)       the saved ones, for the editor; null until they are known
//    useSetOut(item)           how an event is set out: { own, waiting }
//    save(type, id, details)   true when they are stored
//
//  An item can carry its own `details` (the page editor's preview, studio.tsx); then nothing is read. Tests: listingDetails.test.tsx.
// ════════════════════════════════════════════════════════════════════
const { useState, useEffect } = React;
export interface Details { cost: string; costWords: string; booking: string; know: string[]; sections: string[] | null; buttons: string[] | null; rest: string[] | null; colour: string; accent: string; ground: string }
const COST_MAX = 40;
const EMPTY: Details = { cost: '', costWords: '', booking: '', know: [], sections: null, buttons: null, rest: null, colour: '', accent: '', ground: '' };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MISSING = ['42P01', 'PGRST205'];      // the table is not there: migration 227 is not live
const NO_COLUMN = 'PGRST204';               // nor are the columns of migrations 237 and 241
const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

/** A booking page as saved: https:// in front of a bare address, '' when it is not one that can be opened safely. */
function bookingUrl(v: string) {
  const t = text(v);
  if (!t) return '';
  try {
    const url = new URL(/^https?:\/\//i.test(t) ? t.replace(/^http:/i, 'https:') : 'https://' + t);
    return url.protocol === 'https:' && url.hostname.indexOf('.') > 0 && !url.username ? url.href.slice(0, 500) : '';
  } catch (e) { return ''; }
}
const keys = (v: unknown[]): string[] => v.filter((k, i, all): k is string => typeof k === 'string' && all.indexOf(k) === i);
const keysOrNot = (v: unknown) => (Array.isArray(v) ? keys(v) : null);
const hexOrNot = (v: unknown) => (typeof v === 'string' && window.CCLook.isHex(v) ? v.toLowerCase() : '');
/** The other two only go with a first one. */
const coloursOf = (d: { colour?: unknown; accent?: unknown; ground?: unknown }) => { const colour = hexOrNot(d.colour); return { colour, accent: colour && hexOrNot(d.accent), ground: colour && hexOrNot(d.ground) }; };
/** Any value as details: only the fields there are, each of the kind it should be. */
function clean(v: unknown): Details {
  const d: { [K in keyof Details]?: unknown } = v && typeof v === 'object' ? v : {};
  return {
    cost: text(d.cost), costWords: text(d.costWords).slice(0, COST_MAX), booking: text(d.booking),
    know: Array.isArray(d.know) ? keys(d.know) : [], sections: keysOrNot(d.sections), buttons: keysOrNot(d.buttons), rest: keysOrNot(d.rest), ...coloursOf(d),
  };
}
const isSetOut = (d: Details) => !!(d.sections || d.buttons || d.rest);
const isEmpty = (d: Details | null) => !d || (!d.cost && !d.costWords && !d.booking && !d.know.length && !isSetOut(d) && !d.colour);
const fromRow = (r) => (r ? clean({ cost: r.cost, costWords: r.cost_words, booking: r.booking_url, know: r.know, sections: r.sections, buttons: r.buttons, rest: r.rest, colour: r.colour, accent: r.accent, ground: r.ground }) : EMPTY);
const column = (type: string) => (type === 'event' ? 'event_id' : 'place_id');

let asked = null;
/** The choices of both kinds, read once. [] when migration 227 is not live; a read that failed is tried again by the next page. */
function loadChoices() {
  const sb = window.CC_SUPABASE;
  if (!sb) return Promise.resolve([]);
  if (!asked) {
    asked = Promise.resolve(sb.from('listing_detail_options').select('kind,part,key,label,sort')).then((r) => {
      if (r && !r.error && Array.isArray(r.data)) return r.data.slice().sort((a, b) => a.sort - b.sort);
      if (!r || !r.error || MISSING.indexOf(r.error.code) === -1) asked = null;
      return [];
    }, () => { asked = null; return []; });
  }
  return asked;
}
const choicesOf = (rows, kind) => {
  const of = (part: string) => rows.filter((r) => r.kind === kind && r.part === part).map((r) => ({ id: r.key, label: r.label }));
  return { live: rows.length > 0, cost: of('cost'), know: of('know') };
};
function useChoices(kind: string) {
  const [rows, setRows] = useState([]);
  useEffect(() => {
    let on = true;
    loadChoices().then((r) => { if (on && r.length) setRows(r); });
    return () => { on = false; };
  }, []);
  return choicesOf(rows, kind);
}

const kept = new Map();      // 'event:<id>' → a promise of its details
function load(type: string, id: string) {
  const key = type + ':' + id;
  if (!kept.has(key)) {
    kept.set(key, loadChoices().then((rows) => {
      if (!rows.length || !UUID_RE.test(id)) { kept.delete(key); return rows.length ? EMPTY : null; }
      return window.CC_SUPABASE.from('listing_details').select('*').eq(column(type), id).maybeSingle()
        .then((r) => { if (r.error) { kept.delete(key); return null; } return fromRow(r.data); });
    }).catch(() => { kept.delete(key); return null; }));
  }
  return kept.get(key);
}
/** { of, d }: whose answer it is, and the saved details; d is null when they cannot be read, and before migration 227. */
function useAnswer(type: string, id: string | undefined): { of: string; d: Details | null } {
  const [a, setA] = useState<{ of: string; d: Details | null }>({ of: '', d: null });
  useEffect(() => {
    let on = true;
    if (id && (type === 'event' || type === 'place')) load(type, id).then((d: Details | null) => { if (on) setA({ of: type + ':' + id, d }); });
    return () => { on = false; };
  }, [type, id]);
  return a;
}
/** The saved details of a listing; null while they are being read, when they cannot be, and before migration 227. */
function useStored(type, id) {
  const a = useAnswer(type, id);
  return a.of === type + ':' + id ? a.d : null;
}
/** How an event is set out itself. Any other listing has no such answer to wait for: a place's is in its look. */
function useSetOut(type: string, item?: { id: string; details?: unknown } | null): { own: Details | null; waiting: boolean } {
  const here = item && item.details ? clean(item.details) : null;
  const id = type === 'event' && item && !here ? item.id : '';
  const a = useAnswer('event', id);
  return here ? { own: here, waiting: false } : { own: id && a.of === 'event:' + id ? a.d : null, waiting: !!id && a.of !== 'event:' + id };
}

/** What a page draws. A choice the database no longer offers is left out rather than guessed at. */
function useDetails(type: string, item) {
  const own = item && item.details;
  const stored = useStored(type, own ? '' : item && item.id);
  const choices = useChoices(type);
  const d = own ? clean(own) : stored || EMPTY;
  // what its owner adds in their own words stands beside the choices (tags-lib.tsx, migration 234)
  const more = window.CCTags ? window.CCTags.useWords() : null;
  const theirs = item && window.CCTags ? (item.words ? window.CCTags.clean(item.words) : window.CCTags.wordsOf(more.get(type + ':' + item.id))).know.map((w) => w.slice(1)) : [];
  const label = (list, id) => (list.find((c) => c.id === id) || {}).label || '';
  return {
    live: choices.live, cost: label(choices.cost, d.cost), costWords: d.cost ? d.costWords : '', booking: bookingUrl(d.booking),
    know: choices.know.filter((c) => d.know.indexOf(c.id) !== -1).map((c) => c.label).concat(theirs),
  };
}

/** Store what a listing says. The row is changed where there is one, made where there is none, and taken away when it says nothing. */
async function save(type: string, id, details) {
  const rows = await loadChoices();
  if (!rows.length || !details) return true;      // nothing was asked, so there is nothing to keep
  const d = clean(details);
  const table = () => window.CC_SUPABASE.from('listing_details');
  const row = { cost: d.cost, cost_words: d.cost ? d.costWords : '', booking_url: bookingUrl(d.booking), know: d.know };
  const order = { ...row, sections: d.sections, buttons: d.buttons, rest: d.rest };
  const colours = { colour: d.colour || null, accent: d.accent || null, ground: d.ground || null };
  kept.delete(type + ':' + id);
  if (isEmpty(d)) return !(await table().delete().eq(column(type), id)).error;
  const put = async (fields: object) => {
    const changed = await table().update(fields).eq(column(type), id).select('id');
    if (changed.error || (changed.data || []).length) return changed.error;
    return (await table().insert(Object.assign({ [column(type)]: id }, fields))).error;
  };
  // before migration 241 there were no colours to keep, and before 237 no order
  const tries: object[] = type !== 'event' ? [row] : [{ ...order, ...colours }, ...(d.colour ? [] : isSetOut(d) ? [order] : [order, row])];
  let error: { code?: string } | null = null;
  for (const fields of tries) { error = await put(fields); if (!error || error.code !== NO_COLUMN) break; }
  return !error;
}

export const CCDetails = { COST_MAX, EMPTY, clean, isEmpty, bookingUrl, fromRow, choicesOf, useChoices, useStored, useSetOut, read: load, useDetails, save, forget: () => { asked = null; kept.clear(); } };
window.CCDetails = CCDetails;
