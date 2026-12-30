// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the Details list: reading everything it changes, and saving it (founder, 2026-12-29)
//  ------------------------------------------------------------------
//    read(who)               the draft as it stands, and what only the list needs: when each line was last looked at
//    save(who, was, now)     every part that differs, each through the way it always had. What did not save comes back in `failed`, and
//                            the draft it answers with holds only what is really live, so nothing is ever said to be saved that is not
//
//  Row Level Security and the services route are the wall; this only asks. A part that could not be read is null, has no line, and is
//  never saved. Everything from migration 236 is left alone until the database has it.
//  Rules: details-lib.tsx. Drawn by details.tsx. Tests: details.test.tsx. Public surface: window.CCDetailsData.
// ════════════════════════════════════════════════════════════════════
import type { Answer, TimeRow } from './listing-lines';
import type { Book, Draft, Form, Item, Kind, Service } from './details-lib';

type Done = (ok: boolean) => void;
/** Whose list it is, and the ways of the app it saves through (store.tsx). */
export interface Who {
  type: Kind; item: Item; uid: string; slug: string; isOwner: boolean;
  updatePlace: (id: string, form: Form, done: Done) => void; updatePage: (form: Form, done: Done) => void; saveButtons: (keys: string[]) => Promise<boolean>;
}
export interface Stored { draft: Draft; checked: Record<string, string>; ids: Record<string, string> }
interface AboutRow { id: string; [section: string]: string }

const L = window.CCDetailsList;
const sbOf = () => window.CC_SUPABASE;
const column = (type: Kind) => (type === 'place' ? 'place_id' : 'contributor_id');
/** The rows of an answer in the shape that was asked for. */
const rowsOf = <T, >(r: { data: unknown } | null): T[] => ((r && r.data) || []) as T[];
/** The listing's story belongs to an organisation: its own page's, or that of one of its places. */
const storyOf = (w: Who) => window.AboutSections.readRow(sbOf(), w.type === 'place' ? w.item.organizerId : w.item.id, w.type === 'place' ? w.item.id : null);

async function readOffers(w: Who): Promise<{ list: string[]; ids: Record<string, string> } | null> {
  const r = await sbOf().from('specialised_services').select('id,service').eq('place_id', w.item.id).order('created_at', { ascending: true });
  if (r.error) return null;
  const rows = rowsOf<{ id: string; service: string }>(r);
  return { list: rows.map((x) => x.service), ids: Object.fromEntries(rows.map((x) => [x.service, x.id])) };
}
/** Only its owner's: a service belongs to a person, who may show it on their organisation's page. */
async function readServices(w: Who, live: boolean): Promise<Service[] | null> {
  if (!w.isOwner || !w.uid) return null;
  const r = await sbOf().from('offered_services').select('id,category_id,headline,status' + (live ? ',contributor_id' : '')).eq('provider_id', w.uid).order('created_at', { ascending: true });
  if (r.error) return null;
  return rowsOf<{ id: string; category_id: string; headline: string; status: string; contributor_id?: string | null }>(r)
    .map((x) => ({ id: x.id, nicheId: x.category_id, headline: x.headline, status: x.status, page: x.contributor_id === w.item.id }));
}

const quiet = <T, >(p: Promise<T>): Promise<T | null> => p.catch((): null => null);
async function read(w: Who, book: Book): Promise<Stored> {
  const { type, item } = w;
  const place = type === 'place';
  const sb = sbOf();
  const mine = (table: string, cols: string) => sb.from(table).select(cols).eq(column(type), item.id);
  const [details, words, about, offers, services, lines, closed, list] = await Promise.all([
    place ? quiet(window.CCDetails.read('place', item.id)) : null,
    quiet(window.CCTags.readStored(type, item.id)),
    quiet(storyOf(w)),
    place ? quiet(readOffers(w)) : null,
    place ? null : quiet(readServices(w, book.live)),
    book.live ? mine('listing_lines', 'line,words,picks,times') : null,
    book.live && place ? mine('place_closed_days', 'day').gte('day', L.dayOf(Date.now())).order('day') : null,
    book.live ? mine('listing_checklists', 'skipped,checked').maybeSingle() : null,
  ]);
  // a line that can't be read would look empty and be written over, so the whole list is asked for again instead
  if ((lines && lines.error) || (closed && closed.error) || (list && list.error)) throw new Error('details: not read');
  const said: Record<string, Answer> = {};
  rowsOf<{ line: string; words: string; picks: string[]; times: TimeRow[] }>(lines).forEach((r) => { said[r.line] = { words: r.words || '', picks: r.picks || [], times: window.ListingLines.timesOf(r.times) }; });
  const mark = list && (list.data as unknown as { skipped?: string[]; checked?: Record<string, string> } | null);
  const form: Form = window.CCStudio.formOf(type, item);
  if (place) form.details = (details as Form['details']) || null;
  form.words = words;
  return {
    checked: (mark && mark.checked) || {}, ids: (offers && offers.ids) || {},
    draft: {
      form, offers: offers && offers.list, services, buttons: null, lines: said, right: [],
      story: about && !about.error ? window.AboutSections.fromRow(about.data) : null,
      closed: rowsOf<{ day: string }>(closed).map((r) => r.day), skip: (mark && mark.skipped) || [],
    },
  };
}

// ── saving ──────────────────────────────────────────────────────────
const FORM_LINES = ['name', 'kind', 'where', 'hours', 'contact', 'web', 'book', 'know', 'helps', 'collab', 'tags'];
const must = (r: { error: unknown }) => { if (r.error) throw r.error; };

async function saveStory(w: Who, story: Record<string, string>) {
  const r = await storyOf(w);
  must(r);
  const row = r.data as AboutRow | null;
  const patch = window.AboutSections.patchFor(story, row);
  if (!Object.keys(patch).length) return;
  const table = sbOf().from('listing_about');
  must(await (row ? table.update(patch).eq('id', row.id) : table.insert({ contributor_id: w.type === 'place' ? w.item.organizerId : w.item.id, place_id: w.type === 'place' ? w.item.id : null, ...patch })));
}
async function saveOffers(w: Who, was: string[], now: string[], ids: Record<string, string>) {
  const at = '/api/contributor/' + encodeURIComponent(w.slug) + '/places/' + encodeURIComponent(w.item.id) + '/services';
  const ask = async (address: string, init: { method: string; body?: string }) => { const r = await window.authedFetch(address, init); if (!r.ok) throw new Error('details: offers'); };
  // what goes makes room before what comes
  for (const x of was.filter((o) => now.indexOf(o) === -1 && ids[o])) await ask(at + '?id=' + encodeURIComponent(ids[x]), { method: 'DELETE' });
  for (const x of now.filter((o) => was.indexOf(o) === -1)) await ask(at, { method: 'POST', body: JSON.stringify({ service: x }) });
}
async function saveServices(w: Who, was: Service[], now: Service[], live: boolean) {
  const table = () => sbOf().from('offered_services');
  const page = (s: Service) => (live ? { contributor_id: s.page ? w.item.id : null } : {});
  const headline = (s: Service) => window.CCServicesLib.cleanHeadline(s.headline);
  for (const s of was.filter((x) => !now.some((y) => y.id === x.id))) must(await table().delete().eq('id', s.id));
  for (const s of now) {
    const old = was.find((x) => x.id === s.id);
    if (!old) must(await table().insert({ provider_id: w.uid, category_id: s.nicheId, headline: headline(s), status: 'live', ...page(s) }));
    else if (!L.same(old, s)) must(await table().update({ headline: headline(s), ...page(s), ...(old.status === s.status ? {} : { status: s.status }) }).eq('id', s.id));
  }
}

/** `lines`: the ones that changed. now.right: said to be right, though nothing in them changed. */
async function save(w: Who, book: Book, was: Draft, now: Draft, lines: string[], ids: Record<string, string>): Promise<{ draft: Draft; failed: string[]; ids: Record<string, string> }> {
  const { type } = w;
  const live: Draft = { ...was };
  const failed: string[] = [];
  let names = ids;
  const differs = (l: string) => lines.indexOf(l) !== -1 && !L.same(L.valueOf(l, type, was), L.valueOf(l, type, now));
  const part = async (which: string[], go: () => Promise<void>) => { try { await go(); } catch (e) { failed.push(...which); } };

  const ofForm = FORM_LINES.filter((l) => differs(l) && !(l === 'helps' && type === 'contributor'));
  if (ofForm.length) await part(ofForm, async () => {
    const ok = await new Promise<boolean>((done) => (type === 'place' ? w.updatePlace(w.item.id, now.form, done) : w.updatePage(now.form, done)));
    if (!ok) throw new Error('details: form');
    live.form = now.form;
  });
  if (now.story && differs('story')) await part(['story'], async () => { await saveStory(w, now.story as Record<string, string>); live.story = now.story; });
  if (differs('offers')) await part(['offers'], async () => {
    if (type === 'place') {
      // read again whatever happens: some of them may be in when one is refused
      try { await saveOffers(w, was.offers || [], now.offers || [], ids); } finally { const r = await readOffers(w); if (r) { live.offers = r.list; names = r.ids; } }
    } else {
      try { await saveServices(w, was.services || [], now.services || [], book.live); } finally { const r = await readServices(w, book.live); if (r) live.services = r; }
    }
  });
  if (now.buttons && type === 'contributor' && (differs('helps') || differs('team'))) await part(['helps', 'team'].filter(differs), async () => {
    if (!await w.saveButtons(now.buttons as string[])) throw new Error('details: buttons');
    live.buttons = now.buttons;
  });
  if (book.live) {
    const own = lines.filter((l) => L.own(l) && differs(l));
    const days = type === 'place' && !L.same(was.closed.slice().sort(), now.closed.slice().sort());
    const aside = !L.same(was.skip, now.skip);
    const looked = lines.filter((l) => failed.indexOf(l) === -1 && !L.isSwitch(l) && (differs(l) || now.right.indexOf(l) !== -1));
    if (own.length || days || aside || looked.length) await part(own.concat(days ? ['hours'] : []), async () => {
      const said = Object.fromEntries(own.map((l) => { const k = L.kindOf(book, l); return [L.own(l), k ? L.lineToSave(now.lines[k.key], k.how) : null]; }));
      must(await sbOf().rpc('save_listing_lines', {
        _place: type === 'place' ? w.item.id : null, _contributor: type === 'place' ? null : w.item.id,
        _lines: own.length ? said : null, _closed: days ? now.closed : null, _skipped: aside ? now.skip : null, _checked: looked.length ? looked : null,
      }));
      Object.assign(live, { lines: now.lines, closed: now.closed, skip: now.skip, right: [] });
    });
  }
  return { draft: live, failed: failed.filter((l, i) => failed.indexOf(l) === i), ids: names };
}

export const CCDetailsData = { read, save, readServices };
window.CCDetailsData = CCDetailsData;
