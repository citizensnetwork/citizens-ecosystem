// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — a new event or a new place, from the first idea to the map (founder, 2026-12-24)
//  ------------------------------------------------------------------
//    Start        from scratch, from one they have had, or from a Let's idea; for a place: does it stand still at all?
//    Essentials   what it cannot do without: a name, a day and a time, where it is, what kind it is. Nothing else is asked
//    The listing  the page editor (studio.tsx) on the listing as people will see it, with what is still empty offered, never demanded
//    Ready to go  what is still empty, who is told, and one button. The owner can keep it as a draft instead
//    On the map   what to do next
//
//  Back goes one of these at a time, with everything typed still there. Leaving altogether keeps a draft, or asks when there is none to keep.
//
//  An event, a place or the Contributor's own page that is already up opens straight in the editor. The shell draws this from
//  app.openCreate(kind, record, preset) (store.tsx), and it lives in the later script, so nobody waits for it on the way in.
//  Rules: studio-lib.tsx. Pieces: portal-kit.tsx. Words: MapV2Strings.studio. Public surface: window.CreateFlow.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useRef, useEffect } = React;
const useBackGuard = window.useBackGuard || function () {};
const K = window.PortalKit;
const L = window.CCStudio;
const T = () => window.MapV2Strings.studio;
const { Row, Tog, Chips, Field, Pull } = K;
const COPIES = 6;      // listings offered to copy: the latest ones

/** What a new listing starts from: a draft, another listing, a Let's idea, a day of the calendar, one of their places. */
function beginning(kind, preset, places) {
  const p = preset || {};
  const form: Record<string, any> = p.draft ? L.fromDraft(kind, p.draft.form) : p.copy ? L.copyOf(kind, p.copy) : L.formOf(kind, null);
  const starter = kind === 'event' && window.LETS ? window.LETS.starterById(p.letsStarter) : null;
  if (starter) Object.assign(form, { letsStarter: starter.id, title: p.title || starter.label, category: starter.category, every: p.every || '' }, p.near ? { lat: p.near.lat, lng: p.near.lng, needsConfirm: true } : null);
  if (p.date) form.date = p.date;
  if (p.words) form.description = p.words;
  const at = p.placeId ? places.find((x) => x.id === p.placeId) : null;
  if (at) Object.assign(form, { placeId: at.id, location: at.name, address: at.address || '', lat: at.lat, lng: at.lng });
  return form;
}

/** again: what they had begun before they came back here, null when it is nothing yet. */
function Start({ kind, app, manages, asMe, again, onAgain, onForm, onClose }: { kind: any; app: any; manages: boolean; asMe: boolean; again: any; onAgain: Fn; onForm: Fn; onClose: Fn }) {
  const W = T().start;
  const carry = again ? h(Row, { icon: 'Undo2', title: W.again, sub: (kind === 'event' ? again.title : again.name).trim(), hook: { 'data-again': '' }, onClick: onAgain }) : null;
  const leave = (then: Fn) => { if (onClose() !== 'stay') then(); };      // what they had begun is kept or asked about first
  if (kind === 'place') {
    return h(Pull, { title: W.place, why: W.like, onClose, guarded: false }, h('div', { 'data-mv2': 'portal-list' }, carry,
      h(Row, { icon: 'MapPin', title: W.fixed, sub: W.fixedWhy, onClick: () => onForm({}) }),
      manages ? h(Row, { icon: 'Store', title: W.moving, sub: W.movingWhy, onClick: () => leave(() => app.go('dashboard', { tab: 'catch-us-here' })) }) : null,
      manages ? h(Row, { icon: 'Globe', title: W.online, sub: W.onlineWhy, onClick: () => leave(() => app.openCreate('contributor', app.activeContributor, { part: 'where' })) }) : null));
  }
  const had = (asMe ? [] : app.ownEvents || []).slice().sort((a, b) => (Date.parse(b.startsAt) || 0) - (Date.parse(a.startsAt) || 0)).slice(0, COPIES);
  return h(Pull, { title: W.event, onClose, guarded: false }, h('div', { 'data-mv2': 'portal-stack' },
    h('div', { 'data-mv2': 'portal-list' }, carry, h(Row, { icon: 'Plus', title: W.scratch, sub: W.scratchWhy, onClick: () => onForm({}) })),
    had.length ? h('div', { 'data-mv2': 'portal-group' }, h('h3', { 'data-mv2': 'cp-h' }, W.copy),
      h('div', { 'data-mv2': 'portal-list' }, had.map((e) => h(Row, {
        key: e.id, title: e.title, sub: e.startsAt ? window.MapV2Time.dateLine(e.startsAt) : '', onClick: () => onForm({ copy: e }), hook: { 'data-copy': e.id },
        media: h('span', { 'data-mv2': 'portal-pic' }, h(window.UI.SmartImage, { src: e.coverPhoto, cat: window.DATA.getEventCategory(e.category), alt: '', className: 'w-full h-full' })),
      })))) : null,
    window.LETS ? h('div', { 'data-mv2': 'portal-group' }, h('h3', { 'data-mv2': 'cp-h' }, W.idea),
      h(Chips, { label: W.idea, options: window.LETS.STARTERS, onPick: (letsStarter) => onForm({ letsStarter }) }),
      manages ? null : h('small', null, W.ideaWhy)) : null));
}

function Essentials({ kind, form, ctx, onForm, onNext, onClose }: { kind: any; form: any; ctx: any; onForm: Fn; onNext: Fn; onClose: Fn }) {
  const W = T().first;
  const S = window.Studio;
  const [f, setF] = useState(form);
  const [asked, setAsked] = useState(false);
  const [reading, setReading] = useState(0);        // the pin was moved and its address is not in yet
  const set = (patch) => setF((was) => Object.assign({}, was, patch));
  useEffect(() => { onForm(f); }, [f]);     // eslint-disable-line react-hooks/exhaustive-deps
  const gaps = L.missing(kind, f);
  const event = kind === 'event';
  const next = () => { setAsked(true); if (!gaps.length && !f.needsConfirm) onNext(f); };
  const wrong = !asked ? '' : gaps.length ? W.needed(gaps.map((g) => W.needs[g]).join(', ')) : f.needsConfirm ? W.pin : '';
  return h(Pull, {
    title: W.title, onClose: () => onClose(f), guarded: false, foot: h(React.Fragment, null,
      wrong ? h('p', { role: 'alert', 'data-mv2': 'portal-error' }, wrong) : null,
      h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-primary': '', disabled: reading > 0, onClick: next }, W.see[kind])),
  }, h('div', { 'data-mv2': 'portal-stack' },
    h(S.NameEdit, { f, set, type: kind }),
    event ? h('div', { 'data-mv2': 'studio-three' },
      h(Field, { label: T().fields.day, type: 'date', value: f.date, onChange: (e) => set({ date: e.target.value }) }),
      h(Field, { label: T().fields.from, type: 'time', value: f.time, onChange: (e) => set({ time: e.target.value }) }),
      h(Field, { label: T().fields.to, type: 'time', value: f.endTime, onChange: (e) => set({ endTime: e.target.value }) })) : null,
    h(S.WhereEdit, { f, set, type: kind, ctx, onWait: (by: number) => setReading((n) => n + by) }),
    h('div', { 'data-mv2': 'portal-group' }, h('h3', { 'data-mv2': 'cp-h' }, T().parts.kind), h('small', null, T().why.kind), h(S.KindEdit, { f, set, type: kind }))));
}

/** What could still be added, as this kind of listing offers it. */
const EXTRAS = { event: ['photos', 'words', 'cost', 'bring', 'know', 'reach'], place: ['photos', 'words', 'hours', 'know', 'reach'] };
/** cohost: who is invited to host it too, once it is up. A place can be told about on their own page, an event over its pin. */
function Ready({ kind, form, app, manages, isOwner, busy, cohost, onAdd, onPublish, onDraft, onClose }: { kind: any; form: any; app: any; manages: boolean; isOwner: boolean; busy: boolean; cohost?: Cohost | null; onAdd: Fn; onPublish: Fn; onDraft: Fn; onClose: Fn }) {
  const W = T().ready;
  const [announce, setAnnounce] = useState(false);
  const [text, setText] = useState('');
  const gaps = L.missing(kind, form);
  const { live } = window.CCDetails.useChoices(kind);      // cost and good to know wait for migration 227
  const empty = EXTRAS[kind].filter((p) => (live || (p !== 'cost' && p !== 'know')) && !L.filled(p, kind, form));
  const event = kind === 'event';
  const tells = event ? isOwner : manages;
  const stop = gaps.length ? T().first.needed(gaps.map((g) => T().first.needs[g]).join(', ')) : form.needsConfirm ? T().first.pin : '';
  const by = manages ? app.activeContributor && app.activeContributor.name : app.user && app.user.name;
  return h(Pull, { title: W.title, why: by ? W.as(by) : '', over: true, guarded: false, onClose }, h('div', { 'data-mv2': 'portal-stack' },
    empty.length ? h('div', { 'data-mv2': 'portal-group' }, h('h3', { 'data-mv2': 'cp-h' }, W.empty),
      h(Chips, { label: W.empty, onPick: onAdd, options: empty.map((id) => ({ id, label: T().add[id], icon: 'Plus' })) })) : h('p', null, W.full),
    event && manages ? h('p', { 'data-mv2': 'portal-note' }, W.followers) : null,
    cohost ? h('p', { 'data-mv2': 'portal-note' }, W.together(cohost.name)) : null,
    tells ? h('div', { 'data-mv2': 'portal-card' }, h(Tog, { label: event ? W.announce : W.tell, why: event ? W.announceWhy : W.tellWhy, on: announce, onChange: setAnnounce })) : null,
    announce ? h(Field, { label: event ? W.bubble : W.tellWords, area: 2, value: text, maxLength: 500, onChange: (e) => setText(e.target.value) }) : null,
    stop ? h('p', { role: 'alert', 'data-mv2': 'portal-error' }, stop) : null,
    h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-primary': '', disabled: busy || !!stop || (announce && !text.trim()), onClick: () => onPublish(announce ? text.trim() : '') }, busy ? T().saving : W.now),
    onDraft ? h('button', { type: 'button', 'data-mv2': 'cp-action', disabled: busy, onClick: onDraft }, T().draft.keep) : null));
}

function Made({ kind, id, form, app, isOwner, dates, onDone }: { kind: any; id: any; form: any; app: any; isOwner: boolean; dates: number; onDone: Fn }) {
  const W = T().made;
  const item = (kind === 'event' ? app.ownEvents : app.ownPlaces).find((x) => x.id === id) || (kind === 'event' ? app.findEvent(id) : app.findPlace(id)) || L.itemOf(kind, form, { id });
  const pinned = typeof item.lat === 'number';
  return h(Pull, { title: pinned || !app.realUser ? W.title : W.titleNoPin, why: pinned || !app.realUser ? '' : W.noPin, onClose: onDone, guarded: false,
    foot: h(window.PageHero.Button, { primary: true, label: T().done, onClick: onDone }) },
  h('div', { 'data-mv2': 'portal-stack' },
    h('div', { 'data-mv2': 'studio-card', 'data-preview': '', inert: '' }, window.MapV2Explore.cardFor({
      m: { id: item.id, type: kind, title: item.title || item.name, category: item.category, kind: window.MapV2Strings.pin.type[kind] }, rec: item, idPrefix: 'made', onOpen: () => {},
    })),
    dates > 1 ? h('p', null, W.dates(dates)) : null,
    h('div', { 'data-mv2': 'portal-list' },
      h(Row, { icon: 'Pencil', title: W.see, onClick: () => app.openCreate(kind, item) }),
      h(Row, { icon: 'Share2', title: W.share, onClick: () => app.shareLink({ page: kind, params: { id } }) }),
      kind === 'event' && isOwner ? h(Row, { icon: 'Handshake', title: W.cohost, onClick: () => app.openCreate('event', item, { part: 'cohosts' }) }) : null,
      kind === 'place' ? h(Row, { icon: 'CalendarPlus', title: W.plan, onClick: () => app.openCreate('event', null, { placeId: id }) }) : null)));
}

const STEPS = ['start', 'first', 'look', 'ready'];
interface Cohost { id: string; name: string }

function New({ kind }: { kind: any }) {
  const app = window.useApp();
  const { closeCreate, createPreset: preset } = app;
  const asMe = !!(preset && preset.asMe);          // their own, though they also run or help an organisation
  const role = asMe ? '' : app.listingRole || (app.isContributor ? 'owner' : '');
  const manages = role === 'owner' || role === 'editor';
  const isOwner = role === 'owner';
  const places = (asMe ? [] : app.ownPlaces || []).filter((p) => p.status !== 'cancelled');
  const begun = !!(preset && (preset.draft || preset.copy || preset.letsStarter));
  const [form, setForm] = useState<any>(() => beginning(kind, preset, places));
  const [step, setStep] = useState(() => (preset && preset.draft && !L.missing(kind, form).length ? 'look' : begun ? 'first' : 'start'));
  const [ask, setAsk] = useState(null);            // a part to open in the editor: { part }
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState(null);
  const [losing, setLosing] = useState(false);     // the question before something that is no draft is given up
  const begunAs = useRef(form);                    // what it started from: more than that is worth keeping
  const live = useRef(form);                       // as it stands in the step that is open
  const note = (f) => { live.current = f; };
  const draftId = preset && preset.draft ? preset.draft.id : '';
  const slug = app.activeContributor && app.activeContributor.slug;
  const canDraft = isOwner && !!app.realUser && !!slug;

  const keep = async (f) => {
    if (busy) return;
    setLosing(false);
    setBusy(true);
    const ok = await K.Drafts.save(slug, { id: draftId, type: kind, title: (kind === 'event' ? f.title : f.name).trim() || T().newOne[kind], form: f });
    setBusy(false);
    app.toast(ok ? T().draft.kept : T().draft.failed, ok ? 'gold' : 'red');
    if (ok) closeCreate();
  };
  const cohost: Cohost | null = kind === 'event' && isOwner && preset && preset.cohost ? preset.cohost : null;
  // once it is up: the one they plan it with is invited, and their own page tells about a new place
  const after = async (id: string, words: string) => {
    if (cohost) {
      const r = await window.CCCohosts.invite(window.CC_SUPABASE, id, cohost.id).catch(() => null);
      app.toast(r && r.ok ? T().ready.asked(cohost.name) : (r && r.message) || T().ready.notAsked, r && r.ok ? 'gold' : 'red');
    }
    if (kind === 'place' && words) app.createNewsPost({ title: form.name.trim(), body: words });
  };
  const publish = (bubble) => {
    if (busy) return;
    setBusy(true);
    const send = Object.assign({}, form, { launchBroadcast: kind === 'event' ? bubble : '', asMe });
    const done = (ok, row) => {
      setBusy(false);
      if (!ok || !row) return;
      if (draftId) K.Drafts.remove(slug, draftId);
      setMade(row.id);
      setStep('made');
      after(row.id, bubble);
    };
    if (kind === 'event') app.createEvent(send, done); else app.createPlace(send, done);
  };
  // from the portal they come back to it; from anywhere else to where the new pin, or the new gathering, can be seen
  const finish = () => { closeCreate(); if (app.nav.page !== 'dashboard') app.go(form.letsStarter ? 'lets' : 'home'); };

  // Leaving altogether: nothing typed, nothing to keep; the owner's is kept as a draft; anyone else is asked. 'stay': still open (store.tsx).
  const quit = (f) => {
    if (busy) return 'stay';
    if (L.same(f, begunAs.current)) { closeCreate(); return undefined; }
    setForm(f);
    if (canDraft) keep(f); else setLosing(true);
    return 'stay';
  };
  // Each step has its own place in the history, taken when it opens, so Back undoes them one at a time.
  const from = useRef(STEPS.indexOf(step)).current;
  const at = step === 'made' ? from : STEPS.indexOf(step);
  const stepBack = () => {
    if (losing) { setLosing(false); return 'stay'; }
    setForm(live.current);
    setAsk(null);
    setStep(STEPS[at - 1]);
    return undefined;
  };
  useBackGuard(true, () => {
    if (losing) { setLosing(false); return 'stay'; }
    return step === 'made' ? closeCreate() : quit(live.current);
  });
  useBackGuard(at > from, stepBack);
  useBackGuard(at > from + 1, stepBack);
  useBackGuard(at > from + 2, stepBack);

  const W = T().leave;
  const lose = losing ? h(Pull, { title: W.loseTitle, over: true, guarded: false, onClose: () => setLosing(false) }, h('div', { 'data-mv2': 'portal-stack' },
    h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-primary': '', onClick: () => setLosing(false) }, W.stay),
    h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-tone': 'stop', onClick: closeCreate }, W.lose))) : null;

  if (step === 'start') {
    return h(React.Fragment, null, h(Start, {
      kind, app, manages, asMe, again: L.same(form, begunAs.current) ? null : form, onAgain: () => setStep('first'), onClose: () => quit(form),
      onForm: (own) => { const f = beginning(kind, Object.assign({}, preset, own), places); begunAs.current = f; note(f); setForm(f); setStep('first'); },
    }), lose);
  }
  if (step === 'first') {
    return h(React.Fragment, null, h(Essentials, { kind, form, ctx: { places, app, manages }, onForm: note, onNext: (f) => { setForm(f); setStep('look'); }, onClose: quit }), lose);
  }
  if (step === 'made') return h(Made, { kind, id: made, form, app, isOwner, dates: L.datesOf(form).length + 1, onDone: finish });
  return h(React.Fragment, null,
    h(window.Studio.Editor, { type: kind, item: { id: L.NEW_ID }, form, fresh: true, ask, covered: step === 'ready' || losing, onClose: closeCreate, onLeave: quit, onForm: note, onReady: (f) => { setForm(f); setStep('ready'); } }),
    step === 'ready' ? h(Ready, {
      kind, form, app, manages, isOwner, busy, cohost, onClose: () => setStep('look'), onAdd: (part) => { setAsk({ part }); setStep('look'); }, onPublish: publish, onDraft: canDraft ? () => keep(form) : null,
    }) : null, lose);
}

function CreateFlow({ kind, editing }) {
  const app = window.useApp();
  const preset = app.createPreset || {};
  if (editing) return h(window.Studio.Editor, { key: kind + editing.id, type: kind, item: editing, part: preset.part, view: preset.view, onClose: app.closeCreate });
  return h(New, { kind });
}

window.CreateFlow = CreateFlow;
export { CreateFlow };
