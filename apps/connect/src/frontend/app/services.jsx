// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Offer services (migration 222)
//  ------------------------------------------------------------------
//  window.CCServices.MyServices    Me: the "Offer services" switch and the list of what this person offers
//  window.CCServices.Finder        one finder (a sheet): category, then niche, then the people who offer it, nearest first
//  window.CCServices.PlanningCard  Explore: "Planning an event?", which opens the finder
//  window.CCServices.HelpForEvent  event creation: "Need help with this event?", the finder around the event's pin
//  window.CCServices.SearchHint    search: "People on Connect offer PA hire", when the words name a service
//  window.CCServices.AdminReview   Admin overview: Kids & care services that wait for a check
//
//  A provider stays a citizen: offering a service never makes anyone a Contributor (founder, 2026-12-22). People reach a
//  provider by Message only. The data rules live in services-lib.jsx and in the database (RLS); this file only paints.
//  Before migration 222 is applied the tables are missing: the finder says nothing is listed yet and Me says so.
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const { useState, useEffect, useCallback } = React;
  const L = () => window.CCServicesLib;

  const STR = {
    offer: 'Offer services',
    offerHint: 'List what you offer for events, like sound, food or transport. Organisers can then find you and send you a message.',
    stayCitizen: 'You stay a citizen. You become a Contributor only when you add a place or an event.',
    preview: 'A preview: you can fill in the form, but it saves only once Offer services goes live.',
    previewSave: 'Not saved: Offer services is not live yet.',
    loadError: 'Your services could not be loaded.',
    add: 'Add a service',
    category: 'Category',
    niche: 'What exactly',
    pick: 'Choose…',
    headline: 'One line about it',
    headlineHint: 'For example: PA for up to 300 people, with a sound engineer.',
    details: 'More details (optional)',
    area: 'Where you work (optional)',
    areaNone: 'Anywhere',
    save: 'Save service',
    saving: 'Saving…',
    cancel: 'Cancel',
    edit: 'Edit',
    remove: 'Remove',
    removeAsk: 'Remove this service?',
    live: 'Live',
    paused: 'Off',
    review: 'Waiting for a check',
    reviewHint: 'Kids & care services are checked by the Connect team before they show, because they work with children.',
    saved: 'Your service is saved.',
    removed: 'The service is removed.',
    off: 'Your services are hidden until you turn them on again.',
    on: 'Your services show again.',
    failed: 'That did not work. Try again.',
    signIn: 'Sign in to offer your services.',
    max: 'You can list up to 20 services.',
    findTitle: 'Find help for your event',
    findLead: 'People on Connect who offer services for events, nearest first.',
    allOf: (name) => 'All of ' + name,
    back: 'Back',
    close: 'Close',
    loading: 'Loading…',
    none: 'Nobody offers this here yet.',
    noneHint: 'Offer it yourself? Turn on Offer services in Me.',
    message: 'Message',
    ownService: 'This is you',
    signInToMessage: 'Sign in to send a message.',
    away: (km) => (km < 1 ? 'under 1 km away' : Math.round(km) + ' km away'),
    planTitle: 'Planning an event?',
    planLead: 'Find sound, food, venues, transport and more, from people on Connect.',
    planOpen: 'Find help',
    helpTitle: 'Need help with this event?',
    helpLead: 'See who on Connect offers sound, food, transport and more near your venue. Nothing is booked.',
    helpOpen: 'Find help near the venue',
    hintLead: (name) => 'People on Connect offer ' + name + '.',
    hintOpen: 'See who',
    adminTitle: 'Services to check',
    adminLead: 'Kids & care services wait here until you approve them.',
    approve: 'Approve',
    approved: 'Approved. It shows now.',
    nothingToCheck: 'Nothing waits for a check.',
  };

  const Icon = (props) => (window.Icon ? h(window.Icon, props) : null);
  const toast = (app, text, tone) => { if (app && app.toast) app.toast(text, tone || 'gold'); };
  const blank = () => ({ categoryId: '', nicheId: '', headline: '', details: '', areaId: '' });

  // ── the finder ────────────────────────────────────────────────────

  function ProviderRow({ s, app }) {
    const n = L().niche(s.nicheId);
    const me = app && app.realUser && app.realUser.id === s.providerId;
    const where = [s.areaName, Number.isFinite(s.metres) ? STR.away(s.metres / 1000) : ''].filter(Boolean).join(' \u00b7 ');
    const message = () => {
      if (!app || !app.realUser) { if (app && app.showSignIn) app.showSignIn(); else toast(app, STR.signInToMessage); return; }
      if (app.startConversationWith) app.startConversationWith(s.name, s.photo, false, s.providerId);
    };
    return h('li', { className: 'flex items-start gap-3 p-3 rounded-2xl bg-white/70 border border-border', 'data-svc': 'provider' },
      window.UI && window.UI.Avatar ? h(window.UI.Avatar, { src: s.photo, name: s.name, size: 40 }) : null,
      h('div', { className: 'flex-1 min-w-0' },
        h('p', { className: 'text-sm font-bold text-foreground leading-tight' }, s.name || (n ? n.name : '')),
        h('p', { className: 'text-sm text-foreground/80 mt-0.5' }, s.headline),
        s.details ? h('p', { className: 'text-xs text-muted-foreground mt-1 whitespace-pre-line' }, s.details) : null,
        h('p', { className: 'text-[11px] text-muted-foreground mt-1' }, [n ? n.name : '', where].filter(Boolean).join(' \u00b7 '))),
      me ? h('span', { className: 'text-[11px] text-muted-foreground shrink-0' }, STR.ownService)
        : h('button', { type: 'button', className: 'shrink-0 px-3 py-1.5 rounded-full bg-foreground text-background text-xs font-semibold', onClick: message, 'aria-label': STR.message + ' ' + (s.name || '') }, STR.message));
  }

  /**
   * The finder. `start` opens it at a niche (an id) or a category (an id); `near` ({ lat, lng }) orders the people by how
   * far they work from there.
   */
  function Finder({ onClose, near, start }) {
    const app = window.useApp ? window.useApp() : null;
    const Lib = L();
    const startCat = Lib.category(start) ? start : (Lib.categoryOfNiche(start) || {}).id || '';
    const [cat, setCat] = useState(startCat);
    const [nicheIds, setNicheIds] = useState(() => (Lib.niche(start) ? [start] : []));
    const [state, setState] = useState({ busy: false, list: [], missing: false, error: false });

    useEffect(() => {
      let live = true;
      if (!nicheIds.length) return undefined;
      setState({ busy: true, list: [], missing: false, error: false });
      Lib.listLive(window.CC_SUPABASE, nicheIds)
        .then((r) => { if (live) setState({ busy: false, list: Lib.rank(r.list, near), missing: r.missing, error: false }); })
        .catch(() => { if (live) setState({ busy: false, list: [], missing: false, error: true }); });
      return () => { live = false; };
    }, [nicheIds.join('|')]);   // eslint-disable-line react-hooks/exhaustive-deps

    const category = Lib.category(cat);
    const backTo = () => { if (nicheIds.length) setNicheIds([]); else setCat(''); };
    const tile = (key, icon, label, onClick) => h('button', {
      key, type: 'button', onClick, 'data-svc': 'tile',
      className: 'flex items-center gap-2.5 px-3 py-3 rounded-2xl bg-white/70 border border-border text-left hover:bg-white',
    }, h('span', { className: 'w-8 h-8 rounded-xl flex items-center justify-center shrink-0 bg-accent text-gold-dark' }, h(Icon, { name: icon || 'Sparkles', size: 16 })),
    h('span', { className: 'text-sm font-semibold text-foreground' }, label));

    let body;
    if (!category) {
      body = h('div', { className: 'grid grid-cols-1 sm:grid-cols-2 gap-2' }, Lib.CATEGORIES.map((c) => tile(c.id, c.icon, c.name, () => setCat(c.id))));
    } else if (!nicheIds.length) {
      body = h('div', { className: 'grid grid-cols-1 sm:grid-cols-2 gap-2' },
        [tile('all', category.icon, STR.allOf(category.name), () => setNicheIds(category.niches.map((n) => n.id)))]
          .concat(category.niches.map((n) => tile(n.id, category.icon, n.name, () => setNicheIds([n.id])))));
    } else if (state.busy) {
      body = h('p', { className: 'text-sm text-muted-foreground', role: 'status' }, STR.loading);
    } else if (state.error) {
      body = h('p', { className: 'text-sm text-muted-foreground', role: 'status' }, STR.failed);
    } else if (!state.list.length) {
      body = h('div', { className: 'space-y-1', role: 'status', 'data-svc': 'none' },
        h('p', { className: 'text-sm font-semibold text-foreground' }, STR.none),
        h('p', { className: 'text-xs text-muted-foreground' }, STR.noneHint));
    } else {
      body = h('ul', { className: 'space-y-2', role: 'list', 'data-svc': 'providers' }, state.list.map((s) => h(ProviderRow, { key: s.id, s, app })));
    }

    const heading = !category ? STR.findTitle : nicheIds.length === 1 ? (Lib.niche(nicheIds[0]) || {}).name : category.name;
    const O = window.UI.Overlay;
    return h(O, { variant: 'sheet', onClose },
      h('div', { className: 'flex flex-col max-h-[88vh]', 'data-svc': 'finder', role: 'dialog', 'aria-label': heading },
        h('div', { className: 'px-5 pt-4 pb-3 border-b border-border shrink-0 flex items-center gap-2' },
          category ? h('button', { type: 'button', onClick: backTo, 'aria-label': STR.back, className: 'w-8 h-8 rounded-lg hover:bg-accent/60 flex items-center justify-center text-muted-foreground' }, h(Icon, { name: 'ChevronLeft', size: 18 })) : null,
          h('div', { className: 'flex-1 min-w-0' },
            h('h3', { className: 'text-foreground text-lg leading-tight' }, heading),
            !category ? h('p', { className: 'text-xs text-muted-foreground mt-0.5' }, STR.findLead) : null),
          h('button', { type: 'button', onClick: onClose, 'aria-label': STR.close, className: 'w-8 h-8 rounded-lg hover:bg-accent/60 flex items-center justify-center text-muted-foreground' }, h(Icon, { name: 'X', size: 16 }))),
        h('div', { className: 'flex-1 overflow-y-auto px-5 py-4' }, body)));
  }

  /** A card that opens the finder: one heading, one line, one button. */
  function OpenCard({ title, lead, label, near, start, cc }) {
    const [open, setOpen] = useState(false);
    return h('section', { className: 'p-4 rounded-2xl bg-white/70 border border-border space-y-2', 'data-svc': cc },
      h('div', { className: 'flex items-start gap-2.5' },
        h('span', { className: 'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-accent text-gold-dark' }, h(Icon, { name: 'CalendarHeart', size: 17 })),
        h('div', null,
          h('h3', { className: 'text-sm font-bold text-foreground leading-tight' }, title),
          h('p', { className: 'text-xs text-muted-foreground mt-0.5 leading-relaxed' }, lead))),
      h('button', { type: 'button', className: 'px-4 py-2 rounded-full bg-foreground text-background text-sm font-semibold', onClick: () => setOpen(true) }, label),
      open ? h(Finder, { onClose: () => setOpen(false), near, start }) : null);
  }

  function PlanningCard({ near }) {
    return h(OpenCard, { title: STR.planTitle, lead: STR.planLead, label: STR.planOpen, near, cc: 'planning' });
  }
  function HelpForEvent({ near }) {
    return h(OpenCard, { title: STR.helpTitle, lead: STR.helpLead, label: STR.helpOpen, near, cc: 'event-help' });
  }
  /** Only when the words of a search name a service: one line and a button into the finder at that service. */
  function SearchHint({ query, near }) {
    const ids = L().matchQuery(query);
    if (!ids.length) return null;
    const first = L().niche(ids[0]);
    const cat = L().categoryOfNiche(ids[0]);
    const sameCat = ids.filter((id) => L().categoryOfNiche(id) === cat).length > 1;
    const start = sameCat ? cat.id : ids[0];
    const name = sameCat ? cat.name : first.name;
    return h(OpenCard, { title: STR.hintLead(name), lead: STR.planLead, label: STR.hintOpen, near, start, cc: 'search-hint' });
  }

  // ── Me: what I offer ──────────────────────────────────────────────

  function ServiceForm({ initial, areas, busy, onSave, onCancel }) {
    const Lib = L();
    const [f, setF] = useState(() => Object.assign(blank(), initial || {}));
    const up = (k, v) => setF((s) => Object.assign({}, s, { [k]: v }, k === 'categoryId' ? { nicheId: '' } : null));
    const category = Lib.category(f.categoryId);
    const sel = 'w-full px-3.5 py-2.5 bg-white/70 border border-border rounded-xl text-sm text-foreground';
    const label = (text, child) => h('label', { className: 'block space-y-1.5' }, h('span', { className: 'text-xs font-bold text-foreground' }, text), child);
    // Province, then its cities and towns, then each town's suburbs, as one grouped list
    const areaGroups = areas.filter((a) => a.level === 'province').map((p) => {
      const opts = [h('option', { key: p.id, value: p.id }, p.name)];
      areas.filter((a) => a.parent_id === p.id).forEach((town) => {
        opts.push(h('option', { key: town.id, value: town.id }, town.name));
        areas.filter((sub) => sub.parent_id === town.id).forEach((sub) => {
          opts.push(h('option', { key: sub.id, value: sub.id }, town.name + ' \u00b7 ' + sub.name));
        });
      });
      return h('optgroup', { key: p.id, label: p.name }, opts);
    });
    return h('form', {
      className: 'space-y-3', 'data-svc': 'form',
      onSubmit: (e) => { e.preventDefault(); if (Lib.formReady(f) && !busy) onSave(f); },
    },
      label(STR.category, h('select', { className: sel, value: f.categoryId, onChange: (e) => up('categoryId', e.target.value), 'aria-label': STR.category },
        [h('option', { key: '', value: '' }, STR.pick)].concat(Lib.CATEGORIES.map((c) => h('option', { key: c.id, value: c.id }, c.name))))),
      category ? label(STR.niche, h('select', { className: sel, value: f.nicheId, onChange: (e) => up('nicheId', e.target.value), 'aria-label': STR.niche },
        [h('option', { key: '', value: '' }, STR.pick)].concat(category.niches.map((n) => h('option', { key: n.id, value: n.id }, n.name))))) : null,
      category && category.review ? h('p', { className: 'text-xs text-muted-foreground' }, STR.reviewHint) : null,
      label(STR.headline, h('input', {
        className: sel, value: f.headline, maxLength: Lib.HEADLINE_MAX, placeholder: STR.headlineHint, 'aria-label': STR.headline,
        onChange: (e) => up('headline', e.target.value),
      })),
      label(STR.details, h('textarea', {
        className: sel, rows: 3, value: f.details, maxLength: Lib.DETAILS_MAX, 'aria-label': STR.details,
        onChange: (e) => up('details', e.target.value),
      })),
      areas.length ? label(STR.area, h('select', { className: sel, value: f.areaId, onChange: (e) => up('areaId', e.target.value), 'aria-label': STR.area },
        [h('option', { key: '', value: '' }, STR.areaNone)].concat(areaGroups))) : null,
      h('div', { className: 'flex gap-2' },
        h('button', { type: 'submit', disabled: busy || !Lib.formReady(f), className: 'flex-1 px-4 py-2.5 rounded-xl bg-foreground text-background text-sm font-semibold disabled:opacity-50' }, busy ? STR.saving : STR.save),
        h('button', { type: 'button', onClick: onCancel, className: 'px-4 py-2.5 rounded-xl border border-border text-sm font-semibold' }, STR.cancel)));
  }

  function MyServices({ app }) {
    const Lib = L();
    const sb = window.CC_SUPABASE;
    const uid = app && app.realUser ? app.realUser.id : '';
    const [list, setList] = useState([]);
    const [state, setState] = useState('loading');
    const [open, setOpen] = useState(false);       // the switch, before anything is saved
    const [editing, setEditing] = useState(null);  // null | 'new' | a service
    const [busy, setBusy] = useState(false);
    const [areas, setAreas] = useState([]);

    // 'guest' (signed out: the card shows, its switch asks to sign in), 'preview' (the table is not live yet: the form
    // shows but does not save), 'ready', or 'error' (founder, 2026-12-22: Offer services is visible to everyone in Me)
    const load = useCallback(async () => {
      if (!uid) { setState('guest'); return; }
      if (!sb) { setState('preview'); return; }
      try {
        const r = await Lib.listMine(sb, uid);
        setList(r.list);
        setState(r.missing ? 'preview' : 'ready');
      } catch (e) { setState('error'); }
    }, [uid]);   // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { load(); }, [load]);
    useEffect(() => {
      if (!editing || areas.length || !sb) return undefined;
      let live = true;
      Lib.listAreas(sb).then((a) => { if (live) setAreas(a); });
      return () => { live = false; };
    }, [editing]);   // eslint-disable-line react-hooks/exhaustive-deps

    const anyOn = list.some((s) => s.status !== 'paused');
    const on = open || anyOn;
    const usable = state === 'ready' || state === 'preview';

    const flip = async () => {
      if (state === 'guest') { if (app && app.showSignIn) app.showSignIn(); else toast(app, STR.signIn); return; }
      if (!list.length) { setOpen(!open); if (!open) setEditing('new'); else setEditing(null); return; }
      setBusy(true);
      try {
        await Lib.setStatus(sb, list.map((s) => s.id), anyOn ? 'paused' : 'live');
        toast(app, anyOn ? STR.off : STR.on);
        await load();
      } catch (e) { toast(app, STR.failed, 'error'); }
      setBusy(false);
    };
    const saveOne = async (form) => {
      if (state === 'preview') { toast(app, STR.previewSave); return; }
      setBusy(true);
      try {
        await Lib.save(sb, uid, form, editing && editing !== 'new' ? editing : null);
        toast(app, STR.saved);
        setEditing(null);
        await load();
      } catch (e) { toast(app, STR.failed, 'error'); }
      setBusy(false);
    };
    const removeOne = async (s) => {
      if (typeof window.confirm === 'function' && !window.confirm(STR.removeAsk)) return;
      setBusy(true);
      try { await Lib.remove(sb, s.id); toast(app, STR.removed); await load(); } catch (e) { toast(app, STR.failed, 'error'); }
      setBusy(false);
    };
    const statusWord = (s) => (s.status === 'review' ? STR.review : s.status === 'paused' ? STR.paused : STR.live);

    return h('section', { className: 'me-services cn-glass p-4 rounded-2xl space-y-3', 'data-me': 'services' },
      h('div', { className: 'flex items-start gap-3' },
        h('div', { className: 'flex-1' },
          h('h2', { className: 'text-base font-bold text-foreground' }, STR.offer),
          h('p', { className: 'text-xs text-muted-foreground mt-0.5 leading-relaxed' }, STR.offerHint)),
        state === 'ready' || state === 'preview' || state === 'guest' ? h('button', {
          type: 'button', role: 'switch', 'aria-checked': on ? 'true' : 'false', 'aria-label': STR.offer, disabled: busy, onClick: flip,
          className: 'shrink-0 w-11 h-6 rounded-full relative transition-colors ' + (on ? 'bg-foreground' : 'bg-border'),
        }, h('span', { className: 'absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ' + (on ? 'left-[22px]' : 'left-0.5') })) : null),
      state === 'guest' ? h('p', { className: 'text-xs text-muted-foreground' }, STR.signIn) : null,
      state === 'preview' ? h('p', { className: 'text-xs text-muted-foreground', 'data-svc': 'preview' }, STR.preview) : null,
      state === 'error' ? h('p', { className: 'text-xs text-muted-foreground' }, STR.loadError) : null,
      usable && on ? h('p', { className: 'text-[11px] text-muted-foreground' }, STR.stayCitizen) : null,
      state === 'ready' && list.length ? h('ul', { className: 'space-y-2', role: 'list' }, list.map((s) => {
        const n = Lib.niche(s.nicheId);
        if (editing && editing !== 'new' && editing.id === s.id) {
          return h('li', { key: s.id }, h(ServiceForm, {
            initial: { categoryId: (Lib.categoryOfNiche(s.nicheId) || {}).id || '', nicheId: s.nicheId, headline: s.headline, details: s.details, areaId: s.areaId },
            areas, busy, onSave: saveOne, onCancel: () => setEditing(null),
          }));
        }
        return h('li', { key: s.id, className: 'p-3 rounded-xl bg-white/70 border border-border', 'data-svc': 'mine' },
          h('div', { className: 'flex items-start gap-2' },
            h('div', { className: 'flex-1 min-w-0' },
              h('p', { className: 'text-sm font-semibold text-foreground' }, s.headline),
              h('p', { className: 'text-[11px] text-muted-foreground mt-0.5' }, [n ? n.name : '', s.areaName, statusWord(s)].filter(Boolean).join(' \u00b7 '))),
            h('button', { type: 'button', className: 'text-xs font-semibold text-foreground/70', onClick: () => setEditing(s) }, STR.edit),
            h('button', { type: 'button', className: 'text-xs font-semibold text-foreground/70', onClick: () => removeOne(s) }, STR.remove)));
      })) : null,
      usable && on && editing === 'new' ? h(ServiceForm, { areas, busy, onSave: saveOne, onCancel: () => { setEditing(null); if (!list.length) setOpen(false); } }) : null,
      usable && on && !editing ? (list.length >= Lib.MAX_SERVICES
        ? h('p', { className: 'text-xs text-muted-foreground' }, STR.max)
        : h('button', { type: 'button', className: 'px-4 py-2 rounded-full border border-border text-sm font-semibold', onClick: () => setEditing('new') }, '+ ' + STR.add)) : null);
  }

  // ── Admin: Kids & care services that wait for a check ─────────────

  function AdminReview() {
    const app = window.useApp ? window.useApp() : null;
    const Lib = L();
    const sb = window.CC_SUPABASE;
    const [list, setList] = useState(null);
    const load = useCallback(async () => {
      try { const r = await Lib.listReview(sb); setList(r.missing ? null : r.list); } catch (e) { setList(null); }
    }, []);   // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { load(); }, [load]);
    if (!list) return null;
    const act = async (fn, s, ok) => {
      try { await fn(sb, s.id); toast(app, ok); await load(); } catch (e) { toast(app, STR.failed, 'error'); }
    };
    return h('section', { className: 'px-4 sm:px-5 py-4 space-y-3', 'data-svc': 'admin-review' },
      h('div', null,
        h('h3', { className: 'text-foreground text-base' }, STR.adminTitle),
        h('p', { className: 'text-xs text-muted-foreground' }, STR.adminLead)),
      list.length ? h('ul', { className: 'space-y-2', role: 'list' }, list.map((s) => {
        const n = Lib.niche(s.nicheId);
        return h('li', { key: s.id, className: 'p-3 rounded-xl bg-white/70 border border-border' },
          h('p', { className: 'text-sm font-semibold text-foreground' }, s.name + ': ' + s.headline),
          h('p', { className: 'text-[11px] text-muted-foreground' }, [n ? n.name : '', s.areaName].filter(Boolean).join(' \u00b7 ')),
          s.details ? h('p', { className: 'text-xs text-muted-foreground mt-1 whitespace-pre-line' }, s.details) : null,
          h('div', { className: 'flex gap-2 mt-2' },
            h('button', { type: 'button', className: 'px-3 py-1.5 rounded-full bg-foreground text-background text-xs font-semibold', onClick: () => act(Lib.approve, s, STR.approved) }, STR.approve),
            h('button', { type: 'button', className: 'px-3 py-1.5 rounded-full border border-border text-xs font-semibold', onClick: () => { if (typeof window.confirm !== 'function' || window.confirm(STR.removeAsk)) act(Lib.remove, s, STR.removed); } }, STR.remove)));
      })) : h('p', { className: 'text-xs text-muted-foreground' }, STR.nothingToCheck));
  }

  window.CCServices = { STR, Finder, PlanningCard, HelpForEvent, SearchHint, MyServices, AdminReview };
})();
