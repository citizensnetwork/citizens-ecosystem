// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the Contributor portal (founder, 2026-12-23): where a Contributor looks after their listing.
//  ------------------------------------------------------------------
//  It looks like the Contributor's own full profile: the same hero (page-hero.jsx) over the same kind of backdrop, and the same
//  pill switch. Five sections, each with its own atmosphere, whose picture is always one of the Contributor's own:
//    Today     where we are now, what waits for an answer, start something, the calendar, this week
//    Page      how others see you, events, places, what people read
//    Social    a Moment, a post or an announcement; posts; connected accounts
//    People    messages, people who want to help, what you are open to, the team
//    Numbers   what the database counted, by kind and by period, and a file to take along
//  Everything deeper is a pull-up over the section it belongs to. Every event, past ones too, opens its own pull-up with its
//  numbers, Edit, updates, co-hosts and Cancel or Restore.
//
//  ADDRESSES. /dashboard/<tab> stays the portal's address; CCPortal.DESTINATIONS says where each leads, and every tab name of
//  the dashboard before this one still works. A pull-up opened by an address adds no history entry of its own (an entry is only
//  ever pushed after a tap, store.jsx); one opened by a tap closes on Back.
//
//  ROLES. The owner sees everything. An editor changes the page but sees no messages, applications or team. A viewer looks.
//  The server and the database decide; this file only leaves out what they would refuse.
//
//  Rules: portal-lib.jsx. Forms: dashboard.jsx (PortalTools) and the files it always used. Words: MapV2Strings.portal.
//  Styles: assets/map-v2.css, "Contributor portal". Public surface: window.DashboardPage.
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const { useState, useEffect, useMemo, useRef, useCallback } = React;
  const P = window.CCPortal;
  const S = () => window.MapV2Strings.portal;
  const Glyph = (props) => (window.Icon ? h(window.Icon, props) : null);
  const useBackGuard = window.useBackGuard || function () {};
  const TABBABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]';

  // ── small pieces ──────────────────────────────────────────────────

  function Section({ title, link, children, id }) {
    return h('section', { 'data-mv2': 'cp-section', 'data-section': id, 'aria-label': title },
      h('div', { 'data-mv2': 'portal-h' }, h('h2', { 'data-mv2': 'cp-h' }, title), link || null), children);
  }
  const LinkButton = ({ label, onClick }) => h('button', { type: 'button', 'data-mv2': 'portal-link', onClick }, label);

  /** One line that opens something: an icon or a picture, a title, a line under it, a count or a tag. */
  function Row({ icon, media, title, sub, count, tag, onClick, disabled, hook }) {
    return h('button', Object.assign({ type: 'button', 'data-mv2': 'portal-row', onClick, disabled: disabled || undefined }, hook),
      media || h('span', { 'data-mv2': 'portal-ico' }, Glyph({ name: icon, size: 18 })),
      h('span', { 'data-mv2': 'portal-row-text' }, h('b', null, title), sub ? h('small', null, sub) : null),
      count ? h('span', { 'data-mv2': 'portal-count' }, count) : null,
      tag ? h('span', { 'data-mv2': 'portal-tag' }, tag) : null,
      disabled ? null : Glyph({ name: 'ChevronRight', size: 16, 'aria-hidden': true }));
  }
  function Tog({ on, onChange, label, why, disabled }) {
    const id = React.useId();
    return h('button', {
      type: 'button', role: 'switch', 'data-mv2': 'portal-toggle', 'aria-checked': on ? 'true' : 'false', 'aria-labelledby': id + 'l',
      'aria-describedby': why ? id + 'w' : undefined, 'aria-disabled': disabled ? 'true' : undefined, onClick: () => { if (!disabled) onChange(!on); },
    }, h('span', null, h('b', { id: id + 'l' }, label), why ? h('small', { id: id + 'w' }, why) : null), h('i', { 'aria-hidden': 'true' }));
  }
  /** A card with the section's colours soaking through: the picture, blurred, behind the glass. */
  function Splash({ src, cat, children }) {
    return h('div', { 'data-mv2': 'portal-splash' },
      h('div', { 'data-mv2': 'portal-splash-bg', 'aria-hidden': 'true' }, h(window.UI.SmartImage, { src, cat, alt: '', className: 'w-full h-full' })), children);
  }
  /** A choice of a few, as pressed buttons (not tabs: they change what is on this card, not the page). */
  function Choice({ options, value, onPick, label }) {
    return h('div', { 'data-mv2': 'portal-choice', role: 'group', 'aria-label': label }, options.map((o) => h('button', {
      key: o.id, type: 'button', 'data-choice': o.id, 'aria-pressed': value === o.id ? 'true' : 'false', onClick: () => onPick(o.id),
    }, o.label)));
  }

  /** The pull-up every deeper thing opens in: a real dialog (focus moves in, stays in and goes back; Escape, Back and a tap outside close it). */
  function Pull({ title, onClose, children, backdrop, guarded, covered }) {
    const card = useRef(null);
    const heading = useRef(null);
    const close = useRef(onClose);
    close.current = onClose;
    const isCovered = useRef(covered);
    isCovered.current = covered;
    const id = React.useId();
    useBackGuard(guarded !== false, onClose);
    const opener = useRef(document.activeElement);
    // the page behind is out of reach while this is on top; a form opened over it (the event form lives in the page) takes its place back
    useEffect(() => {
      const root = document.getElementById('root');
      if (!root || covered) return undefined;
      const before = !!root.inert;
      root.inert = true;
      return () => { root.inert = before; };
    }, [covered]);
    // declared after the one above on purpose: on closing, the page is in reach again before focus goes back into it
    useEffect(() => {
      const from = opener.current;
      if (heading.current) heading.current.focus({ preventScroll: true });
      const before = document.documentElement.style.overflow;
      document.documentElement.style.overflow = 'hidden';
      return () => {
        document.documentElement.style.overflow = before;
        if (from && from.isConnected && from.focus) from.focus({ preventScroll: true });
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
        const all = Array.from(card.current.querySelectorAll(TABBABLE)).filter((n) => n.getClientRects().length);
        if (!all.length) return;
        const i = all.indexOf(document.activeElement);
        if (e.shiftKey ? i <= 0 : i === all.length - 1 || i === -1) { e.preventDefault(); all[e.shiftKey ? all.length - 1 : 0].focus(); }
      };
      document.addEventListener('keydown', onEscape);
      document.addEventListener('keydown', onTab, true);
      return () => { document.removeEventListener('keydown', onEscape); document.removeEventListener('keydown', onTab, true); };
    }, []);
    return ReactDOM.createPortal(h('div', {
      'data-mv2': 'portal-scrim', 'data-covered': covered ? '' : undefined, onClick: (e) => { if (e.target === e.currentTarget) close.current(); },
    },
      h('div', { ref: card, 'data-mv2': 'portal-pull', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id },
        backdrop || null,
        h('div', { 'data-mv2': 'portal-pull-bar' },
          h('h2', { id, ref: heading, tabIndex: -1 }, title),
          h('button', { type: 'button', 'data-mv2': 'portal-close', 'aria-label': S().close, onClick: () => close.current() }, Glyph({ name: 'X', size: 18 }))),
        h('div', { 'data-mv2': 'portal-pull-body' }, children))), document.body);
  }
  /** The forms from before the dark look keep their own light plate, so their words stay readable on it. */
  const Plate = ({ children }) => h('div', { 'data-mv2': 'portal-plate' }, children);

  // ── data ──────────────────────────────────────────────────────────

  /**
   * What the Contributor shows: { status: 'loading' | 'ok' | 'missing', groups, value, save(surface, part, keys), usual() }.
   * groups: CCPortal.displayGroups; value: the same in the shape every page reads. usual() goes back to the defaults.
   */
  function useDisplay(contributorId) {
    const [st, setSt] = useState({ status: 'loading', groups: [] });
    const [again, setAgain] = useState(0);
    useEffect(() => {
      const sb = window.CC_SUPABASE;
      if (!sb || !contributorId) { setSt({ status: 'missing', groups: [] }); return undefined; }
      let live = true;
      Promise.all([
        sb.from('display_groups').select('surface,part,most'), sb.from('display_options').select('surface,part,key,sort,is_default'),
        sb.from('contributor_display').select('surface,part,keys').eq('contributor_id', contributorId),
      ]).then((r) => { if (live) setSt(r.some((x) => x.error) ? { status: 'missing', groups: [] } : { status: 'ok', groups: P.displayGroups(r[0].data, r[1].data, r[2].data) }); })
        .catch(() => { if (live) setSt({ status: 'missing', groups: [] }); });
      return () => { live = false; };
    }, [contributorId, again]);
    const value = useMemo(() => (st.status === 'ok' ? P.displayOf(st.groups) : null), [st]);
    const save = async (surface, part, keys) => {
      const was = st;
      setSt({ status: 'ok', groups: st.groups.map((g) => (g.surface === surface && g.part === part ? Object.assign({}, g, { show: keys, chosen: true }) : g)) });
      const { error } = await window.CC_SUPABASE.from('contributor_display')
        .upsert({ contributor_id: contributorId, surface, part, keys }, { onConflict: 'contributor_id,surface,part' });
      if (error) setSt(was);
      return !error;
    };
    const usual = async () => {
      const { error } = await window.CC_SUPABASE.from('contributor_display').delete().eq('contributor_id', contributorId);
      setAgain((n) => n + 1);
      return !error;
    };
    return { status: st.status, groups: st.groups, value, save, usual };
  }

  /** The numbers of a period: { status, daily, taps, reload }. `entity` ({ type, id }) narrows them to one listing. */
  function useNumbers(slug, contributorId, period, entity) {
    const [st, setSt] = useState({ status: 'loading', daily: {}, taps: null });
    const [again, setAgain] = useState(0);
    const type = entity ? entity.type : '';
    const id = entity ? entity.id : '';
    useEffect(() => {
      if (!slug || !contributorId) { setSt({ status: 'ok', daily: {}, taps: null }); return undefined; }
      let live = true;
      setSt((was) => ({ status: 'loading', daily: was.daily, taps: was.taps }));
      const kinds = type ? [type] : ['event', 'place', 'contributor'];
      const one = (kind) => window.authedFetch('/api/contributor/' + encodeURIComponent(slug) + '/analytics?period=' + period + '&entity_type=' + kind + (id ? '&entity_id=' + encodeURIComponent(id) : ''))
        .then((r) => (r.ok ? r.json() : null)).catch(() => null);
      Promise.all([Promise.all(kinds.map(one)), P.readTaps(window.CC_SUPABASE, contributorId, P.sinceDay(period, Date.now()), id || undefined).catch(() => null)])
        .then(([rows, taps]) => {
          if (!live) return;
          const daily = {};
          kinds.forEach((k, i) => { if (rows[i]) daily[k] = rows[i]; });
          setSt({ status: rows.some(Boolean) ? 'ok' : 'error', daily, taps });
        });
      return () => { live = false; };
    }, [slug, contributorId, period, type, id, again]);
    return Object.assign({ reload: () => setAgain((n) => n + 1) }, st);
  }

  /** The profile form's fields as they stand, so a switch can save one without touching the others. */
  const fieldsOf = (c) => ({
    profilePhoto: c.profilePhoto || '', bio: c.bio || '', website: c.website || '', contactEmail: c.contactEmail || '', location: c.location || '',
    noFixedLocation: !!c.noFixedLocation, openToCollaborate: !!c.openToCollaborate, socials: c.socials || {}, gallery: c.gallery || [], category: c.category || '',
  });
  const when = (e) => (window.MapV2Time && e.startsAt ? window.MapV2Time.dateLine(e.startsAt) : '');
  // null is a number that has not arrived: never drawn as 0
  const num = (n) => (n == null ? '\u2026' : Number(n)).toLocaleString('en-ZA').replace(/\u00a0/g, ' ');

  // ── events and places ─────────────────────────────────────────────

  function StateTag({ ev }) {
    const state = P.eventState(ev, Date.now());
    return state === 'upcoming' ? null : h('span', { 'data-mv2': 'portal-tag', 'data-state': state }, S().event.state[state]);
  }
  function EventTile({ ev, onOpen, counted }) {
    const known = window.DATA.eventCounts(ev);
    return h('button', { type: 'button', 'data-mv2': 'cp-tile', 'data-kind': 'event', 'data-manage-card': ev.id, 'data-status': ev.status || 'published', onClick: () => onOpen(ev) },
      h('span', { 'data-mv2': 'cp-tile-media' }, h(window.UI.SmartImage, { src: ev.coverPhoto, cat: window.DATA.getEventCategory(ev.category), alt: '', className: 'w-full h-full' })),
      h('span', { 'data-mv2': 'cp-tile-body' }, h('b', null, ev.title), h('small', null, when(ev)),
        counted && known ? h('small', null, num(known.connected) + ' ' + S().event.connected.toLocaleLowerCase('en')) : null, h(StateTag, { ev })));
  }
  function EventRow({ ev, onOpen, counted }) {
    const known = window.DATA.eventCounts(ev);
    const picture = h('span', { 'data-mv2': 'portal-pic' }, h(window.UI.SmartImage, { src: ev.coverPhoto, cat: window.DATA.getEventCategory(ev.category), alt: '', className: 'w-full h-full' }));
    const state = P.eventState(ev, Date.now());
    return h(Row, {
      media: picture, title: ev.title, tag: state === 'upcoming' ? '' : S().event.state[state], onClick: () => onOpen(ev),
      sub: [when(ev), counted && known ? num(known.connected) + ' ' + S().event.connected.toLocaleLowerCase('en') : ''].filter(Boolean).join(', '),
      hook: { 'data-manage-card': ev.id, 'data-status': ev.status || 'published' },
    });
  }
  function PlaceRow({ place, onOpen }) {
    const off = place.status === 'cancelled';
    return h(Row, {
      media: h(window.UI.Avatar, { src: place.coverPhoto, name: place.name, size: 44, rounded: 'xl' }), title: place.name, tag: off ? S().place.off : '',
      sub: place.address || '', onClick: () => onOpen(place),
      hook: { 'data-manage-card': place.id, 'data-status': place.status || 'published' },
    });
  }

  /** One month at a time, past and to come. A day with events lists them under the month; an empty day offers to add one. */
  function Calendar({ events, onOpen, onAdd }) {
    const Me = window.ConnectMe;
    const C = S().calendar;
    const byDay = useMemo(() => Me.eventDays(events), [events]);
    const today = Me.dayKey(Date.now());
    const [month, setMonth] = useState(P.monthKey(today));
    const [picked, setPicked] = useState(today);
    const noon = (key) => new Date(key + 'T10:00:00Z');
    const move = (by) => { const next = P.shiftMonth(month, by); setMonth(next); setPicked(next === P.monthKey(today) ? today : ''); };
    const list = picked ? byDay.get(picked) || [] : [];
    const title = Me.say(noon(month + '-01'), { month: 'long', year: 'numeric' });
    const count = P.eventsInMonth(byDay, month);
    return h('div', { 'data-mv2': 'portal-cal' },
      h('div', { 'data-mv2': 'portal-cal-bar' },
        h('button', { type: 'button', 'data-mv2': 'portal-round', 'aria-label': C.previous, onClick: () => move(-1) }, Glyph({ name: 'ChevronLeft', size: 18 })),
        h('div', { 'aria-live': 'polite' }, h('h3', null, title), h('small', null, C.month(count))),
        h('button', { type: 'button', 'data-mv2': 'portal-round', 'aria-label': C.next, onClick: () => move(1) }, Glyph({ name: 'ChevronRight', size: 18 }))),
      h('div', { 'data-mv2': 'portal-cal-grid', role: 'group', 'aria-label': title },
        C.weekdays.map((d) => h('span', { key: d, 'data-mv2': 'portal-cal-wd', 'aria-hidden': 'true' }, d)),
        P.monthCells(month).map((cell, i) => {
          if (!cell.key) return h('span', { key: 'b' + i, 'aria-hidden': 'true' });
          const n = (byDay.get(cell.key) || []).length;
          return h('button', {
            key: cell.key, type: 'button', 'data-day': cell.key, 'data-has': n ? '' : undefined, 'data-past': cell.key < today ? '' : undefined,
            'aria-current': cell.key === today ? 'date' : undefined, 'aria-pressed': picked === cell.key ? 'true' : 'false',
            'aria-label': C.day(Me.say(noon(cell.key), { weekday: 'long', day: 'numeric', month: 'long' }), n), onClick: () => setPicked(cell.key),
          }, h('b', null, cell.day), n ? h('i', { 'aria-hidden': 'true' }) : null);
        })),
      month !== P.monthKey(today) ? h(LinkButton, { label: C.today, onClick: () => { setMonth(P.monthKey(today)); setPicked(today); } }) : null,
      picked ? h('div', { 'data-mv2': 'portal-list', role: 'status' },
        list.length ? list.map((ev) => h(EventRow, { key: ev.id, ev, onOpen, counted: true })) : h('p', { 'data-mv2': 'portal-empty' }, C.dayNone),
        onAdd && picked >= today ? h(LinkButton, { label: C.addHere, onClick: () => onAdd(picked) }) : null) : null);
  }

  function NumberRows({ rows, label }) {
    const most = Math.max(1, ...rows.map((r) => r.value || 0));
    return h('ul', { 'data-mv2': 'portal-numbers', role: 'list' }, rows.map((r) => h('li', { key: r.id, 'data-metric': r.id },
      h('span', null, label(r)), r.value === null ? h('small', null, S().numbers.notYet) : h('b', null, num(r.value)),
      r.value === null ? null : h('u', { 'aria-hidden': 'true' }, h('i', { style: { width: (r.value / most) * 100 + '%' } })))));
  }

  /** Two presses for what takes a listing off the map: the second one says what happens. */
  function Sure({ label, ask, yes, no, onYes }) {
    const [open, setOpen] = useState(false);
    if (!open) return h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-tone': 'stop', onClick: () => setOpen(true) }, label);
    return h('div', { 'data-mv2': 'portal-ask', role: 'alert' }, h('b', null, ask),
      h('div', { 'data-mv2': 'cp-actions' },
        h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-tone': 'stop', onClick: () => { setOpen(false); onYes(); } }, yes),
        h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: () => setOpen(false) }, no)));
  }

  function EventPull({ ev, ctx }) {
    const { app, slug, contributorId, canEdit, isOwner, announce } = ctx;
    const E = S().event;
    const known = window.DATA.eventCounts(ev);
    const state = P.eventState(ev, Date.now());
    const cancelled = state === 'cancelled';
    const numbers = useNumbers(slug, contributorId, 365, useMemo(() => ({ type: 'event', id: ev.id }), [ev.id]));
    const rows = P.rowsFor('event', { daily: numbers.daily, taps: numbers.taps, events: [] }).filter((r) => r.metric !== 'considering');
    const [text, setText] = useState('');
    const [posted, setPosted] = useState(0);
    const [busy, setBusy] = useState(false);
    const [hosts, setHosts] = useState(false);
    const post = async () => {
      if (busy || !text.trim()) return;
      setBusy(true);
      const r = await window.authedFetch('/api/events/' + encodeURIComponent(ev.id) + '/updates', { method: 'POST', body: JSON.stringify({ body: text.trim() }) }).catch(() => null);
      setBusy(false);
      app.toast(r && r.ok ? E.updateDone : E.updateFailed, r && r.ok ? 'green' : 'red');
      if (r && r.ok) { setText(''); setPosted((n) => n + 1); }
    };
    const calendarHref = ((window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || (window.CC_ROUTES ? window.CC_ROUTES.appUrl('') : '')) + '/api/events/' + encodeURIComponent(ev.id) + '/ical';
    const Button = window.PageHero.Button;
    return h('div', { 'data-mv2': 'portal-stack', 'data-manage-event': ev.id, 'data-status': ev.status || 'published' },
      h('div', { 'data-mv2': 'portal-cover' }, h(window.UI.SmartImage, { src: ev.coverPhoto, cat: window.DATA.getEventCategory(ev.category), alt: '', className: 'w-full h-full' }), h(StateTag, { ev })),
      h('div', null, h('h3', { 'data-mv2': 'portal-name' }, ev.title), h('p', { 'data-mv2': 'cp-meta' }, h('span', null, when(ev)), ev.location ? h('span', null, ev.location) : null)),
      h('div', { 'data-mv2': 'cp-actions' },
        canEdit ? h(Button, { primary: true, icon: 'Pencil', label: state === 'past' ? E.editPast : E.edit, onClick: () => app.openCreate('event', ev) }) : null,
        h(Button, { icon: 'Eye', label: E.view, onClick: () => app.go('event', { id: ev.id }) }),
        isOwner && (state === 'upcoming' || state === 'live') ? h(Button, { icon: 'Radio', label: E.announce, onClick: () => announce(ev.id) }) : null,
        isOwner && !cancelled ? h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-cohosts-toggle': ev.id, 'aria-expanded': hosts ? 'true' : 'false', onClick: () => setHosts(!hosts) }, Glyph({ name: 'Users', size: 16 }), E.cohosts) : null,
        cancelled ? null : h(Button, { icon: 'CalendarPlus', label: S().calendar.add, href: calendarHref })),
      isOwner && !cancelled && hosts ? h(Plate, null, h(window.CohostPanel, { sb: window.CC_SUPABASE, event: ev, contributors: app.contributors, selfId: app.user.id, toast: app.toast })) : null,
      h('section', { 'data-mv2': 'portal-card', 'aria-label': state === 'past' ? E.numbersPast : E.numbers },
        h('h3', { 'data-mv2': 'cp-h' }, state === 'past' ? E.numbersPast : E.numbers),
        isOwner && known ? h('div', { 'data-mv2': 'portal-figs' },
          h('div', null, h('b', null, num(known.connected)), h('small', null, E.connected)),
          h('div', null, h('b', null, num(known.considering)), h('small', null, E.considering))) : null,
        h(NumberRows, { rows, label: (r) => S().numbers.metric[r.metric] }), h('small', null, E.lastYear)),
      canEdit && !cancelled ? h('div', { 'data-mv2': 'portal-group' },
        h('label', { 'data-mv2': 'portal-field' }, h('span', null, E.update),
          h('textarea', { rows: 2, value: text, maxLength: 1000, placeholder: E.updatePlaceholder, onChange: (e) => setText(e.target.value) })),
        h('small', null, E.updateWhy),
        h('button', { type: 'button', 'data-mv2': 'cp-action', disabled: busy || !text.trim(), onClick: post }, E.updateSend)) : null,
      h(window.EventUpdates, { eventId: ev.id, canRemove: canEdit, version: posted, toast: app.toast }),
      !canEdit ? null : cancelled
        ? h(Button, { icon: 'RotateCcw', label: E.restore, onClick: () => app.setEventStatus(ev.id, 'published') })
        : h(Sure, { label: E.cancel, ask: E.cancelSure, yes: E.cancelYes, no: E.keep, onYes: () => app.setEventStatus(ev.id, 'cancelled') }));
  }

  function PlacePull({ place, ctx }) {
    const { app, slug, contributorId, canEdit } = ctx;
    const T = S().place;
    const off = place.status === 'cancelled';
    const numbers = useNumbers(slug, contributorId, 365, useMemo(() => ({ type: 'place', id: place.id }), [place.id]));
    const Button = window.PageHero.Button;
    return h('div', { 'data-mv2': 'portal-stack', 'data-manage-place': place.id, 'data-status': place.status || 'published' },
      h('div', { 'data-mv2': 'portal-cover' }, h(window.UI.SmartImage, { src: place.coverPhoto, cat: window.DATA.getItemCategory({ type: 'place', category: place.category }), alt: '', className: 'w-full h-full' }),
        off ? h('span', { 'data-mv2': 'portal-tag', 'data-state': 'cancelled' }, T.off) : null),
      h('div', null, h('h3', { 'data-mv2': 'portal-name' }, place.name), h('p', { 'data-mv2': 'cp-meta' }, h('span', null, place.address))),
      h('div', { 'data-mv2': 'cp-actions' },
        canEdit ? h(Button, { primary: true, icon: 'Pencil', label: T.edit, onClick: () => app.openCreate('place', place) }) : null,
        h(Button, { icon: 'Eye', label: T.view, onClick: () => app.go('place', { id: place.id }) })),
      h('section', { 'data-mv2': 'portal-card', 'aria-label': S().event.numbers },
        h('h3', { 'data-mv2': 'cp-h' }, S().event.numbers),
        h(NumberRows, { rows: P.rowsFor('place', { daily: numbers.daily, taps: numbers.taps, events: [] }), label: (r) => S().numbers.metric[r.metric] }),
        h('small', null, S().event.lastYear)),
      !canEdit ? null : off
        ? h(Button, { icon: 'RotateCcw', label: T.restore, onClick: () => app.setPlaceStatus(place.id, 'published') })
        : h(Sure, { label: T.hide, ask: T.hideSure, yes: T.hideYes, no: S().event.keep, onYes: () => app.setPlaceStatus(place.id, 'cancelled') }));
  }

  // ── the five sections ─────────────────────────────────────────────

  function Today({ ctx }) {
    const { app, open, pops, canEdit, isOwner, picture, cat, waiting, events, numbersWeek } = ctx;
    const T = S().today;
    const rows = [
      isOwner && waiting.messages ? { id: 'messages', icon: 'MessageCircle', title: T.messages, sub: T.messagesWhy, count: waiting.messages, to: 'inbox' } : null,
      isOwner && waiting.helpers.length ? { id: 'helpers', icon: 'HandHeart', title: T.helpers, sub: waiting.helpers.slice(0, 2).map((v) => v.name).join(', '), count: waiting.helpers.length, to: 'volunteers' } : null,
      waiting.posts ? { id: 'posts', icon: 'Image', title: T.visitorPosts, sub: T.visitorPostsWhy, count: waiting.posts, to: 'suggestions' } : null,
      waiting.updates ? { id: 'updates', icon: 'Sparkles', title: T.updates, sub: T.updatesWhy, count: waiting.updates, to: 'suggestions' } : null,
    ].filter(Boolean);
    const starts = [
      ['CalendarPlus', T.event, () => app.openCreate('event')], ['MapPin', T.place, () => app.openCreate('place')],
      isOwner ? ['Sparkles', T.moment, () => ctx.compose('moment')] : null, ['PenSquare', T.post, () => ctx.compose('post')],
    ].filter(Boolean);
    const week = numbersWeek.daily;
    // null while a read is on its way or failed, so a week nobody counted never reads as a quiet one
    const total = (metric, ...kinds) => (kinds.every((k) => week[k] && week[k].totals) ? kinds.reduce((n, k) => n + (Number(week[k].totals[metric]) || 0), 0) : null);
    const activity = ((app.contributorDash && app.contributorDash.recentActivity) || []).slice(0, 5).map(window.PortalTools.activityRow);
    return [
      h(Splash, { key: 'pop', src: picture, cat }, h(window.PopUps.Switch, { mine: pops, canRun: canEdit, toast: app.toast, onOpen: () => open('popup'), onSeen: ctx.showOnMap })),
      h(Section, { key: 'wait', id: 'waiting', title: T.waiting }, rows.length
        ? h('div', { 'data-mv2': 'portal-list' }, rows.map((r) => h(Row, { key: r.id, hook: { 'data-waiting': r.id }, icon: r.icon, title: r.title, sub: r.sub, count: r.count, onClick: () => open(r.to) })))
        : h('p', { 'data-mv2': 'portal-empty' }, T.nothing)),
      canEdit ? h(Section, { key: 'start', id: 'start', title: T.start }, h('div', { 'data-mv2': 'portal-tiles' }, starts.map(([icon, label, onClick]) => h('button', { key: label, type: 'button', 'data-mv2': 'portal-tile', onClick }, Glyph({ name: icon, size: 22 }), label)))) : null,
      h(Section, { key: 'cal', id: 'calendar', title: T.calendar }, h(Calendar, { events, onOpen: ctx.openEvent, onAdd: canEdit ? (day) => app.openCreate('event', null, { date: day }) : null })),
      h(Section, { key: 'week', id: 'week', title: T.week, link: h(LinkButton, { label: T.allNumbers, onClick: () => ctx.section('numbers') }) },
        numbersWeek.status === 'error' ? h('p', { 'data-mv2': 'portal-empty' }, S().numbers.error) : h('div', { 'data-mv2': 'portal-card' }, h('div', { 'data-mv2': 'portal-figs' },
          [[total('rsvps', 'event'), S().numbers.metric.rsvps], [total('follows', 'contributor', 'place'), S().numbers.metric.follows], [total('shares', 'event', 'place', 'contributor'), S().numbers.metric.shares]]
            .map(([n, label]) => h('div', { key: label }, h('b', null, num(n)), h('small', null, label)))))),
      h(Section, { key: 'act', id: 'activity', title: T.activity }, activity.length
        ? h('ul', { 'data-mv2': 'portal-activity', role: 'list' }, activity.map((a, i) => h('li', { key: i }, Glyph({ name: a.icon, size: 16 }), h('span', null, a.text), h('small', null, a.time))))
        : h('p', { 'data-mv2': 'portal-empty' }, T.noActivity)),
    ];
  }

  function PageSection({ ctx }) {
    const { app, open, canEdit, isOwner, contributor: c, picture, cat, split, places } = ctx;
    const T = S().page;
    const some = split.upcoming.concat(split.past).slice(0, 6);
    const contact = [c.noFixedLocation ? T.onlineOnly : c.location, c.contactEmail, c.website].filter(Boolean).join(', ');
    return [
      h(Section, { key: 'look', id: 'look', title: T.look }, h(Splash, { src: picture, cat }, h(Row, { icon: 'Eye', title: T.lookTitle, sub: T.lookWhy, onClick: () => open('look') }))),
      h(Section, { key: 'ev', id: 'events', title: T.events, link: canEdit ? h(LinkButton, { label: T.newEvent, onClick: () => app.openCreate('event') }) : null },
        some.length ? h('div', { 'data-mv2': 'portal-strip' }, some.map((ev) => h(EventTile, { key: ev.id, ev, onOpen: ctx.openEvent, counted: isOwner }))) : h('p', { 'data-mv2': 'portal-empty' }, T.noEvents),
        ctx.events.length ? h(Row, { icon: 'CalendarDays', title: T.allEvents, sub: T.past, count: ctx.events.length, onClick: () => open('events') }) : null),
      h(Section, { key: 'pl', id: 'places', title: T.places, link: canEdit ? h(LinkButton, { label: T.newPlace, onClick: () => app.openCreate('place') }) : null },
        places.length ? h('div', { 'data-mv2': 'portal-list' }, places.map((p) => h(PlaceRow, { key: p.id, place: p, onOpen: ctx.openPlace }))) : h('p', { 'data-mv2': 'portal-empty' }, T.noPlaces)),
      h(Section, { key: 'read', id: 'read', title: T.read }, h('div', { 'data-mv2': 'portal-list' },
        h(Row, { icon: 'Image', title: T.basics, sub: T.photos((c.coverPhotos || []).length, (c.gallery || []).length), onClick: () => open('basics') }),
        h(Row, { icon: 'MapPin', title: T.contact, sub: contact || T.contactNone, onClick: () => open('contact') }),
        window.AboutSections ? h(Row, { icon: 'BookOpen', title: T.about, sub: T.aboutWhy, onClick: () => open('about') }) : null,
        window.CCServices && isOwner ? h(Row, { icon: 'HandHeart', title: T.services, sub: T.servicesWhy, onClick: () => open('services') }) : null)),
    ];
  }

  function Announce({ ctx }) {
    const { app, split } = ctx;
    const T = S().social;
    const list = split.upcoming;
    const [event, setEvent] = useState(ctx.announceFor || (list[0] && list[0].id) || '');
    const [text, setText] = useState('');
    useEffect(() => { if (ctx.announceFor) setEvent(ctx.announceFor); }, [ctx.announceFor]);
    if (!list.length) return h('p', { 'data-mv2': 'portal-empty' }, T.announceNone);
    return h('div', { 'data-mv2': 'portal-stack' },
      h('label', { 'data-mv2': 'portal-field' }, h('span', null, T.whichEvent),
        h('select', { value: event, onChange: (e) => setEvent(e.target.value) }, list.map((e) => h('option', { key: e.id, value: e.id }, e.title)))),
      h('label', { 'data-mv2': 'portal-field' }, h('span', null, T.announceText), h('textarea', { rows: 3, maxLength: 500, value: text, onChange: (e) => setText(e.target.value) })),
      h('small', null, T.announceTold),
      h(window.PageHero.Button, { primary: true, icon: 'Radio', label: T.announceSend, onClick: () => { if (!text.trim() || !event) return; app.sendBroadcast('event', event, text.trim()); setText(''); } }));
  }

  function Social({ ctx }) {
    const { app, open, canEdit, isOwner, picture, cat, posts, contributor: c, contributorId } = ctx;
    const T = S().social;
    const kind = ctx.kind;
    const forget = () => { if (window.MapV2Sheet && window.MapV2Sheet.forgetDetail && c.slug) window.MapV2Sheet.forgetDetail(c.slug); };
    // A Moment is always posted as the person who is signed in, so only the Contributor themselves gets the box.
    const own = !!(app.realUser && app.realUser.id === contributorId);
    const box = kind === 'moment'
      ? (own && window.MomentsBox ? h(Plate, null, h(window.MomentsBox, { sb: window.CC_SUPABASE, me: app.realUser.id, toast: app.toast, onChanged: forget })) : h('p', { 'data-mv2': 'portal-empty' }, T.ownerMoment))
      : kind === 'announce' ? (isOwner ? h(Announce, { ctx }) : h('p', { 'data-mv2': 'portal-empty' }, T.ownerAnnounce))
        : canEdit ? h(window.PageHero.Button, { primary: true, icon: 'PenSquare', label: T.write, onClick: () => open('post') }) : h('p', { 'data-mv2': 'portal-empty' }, S().viewOnly);
    return [
      h(Splash, { key: 'say', src: picture, cat }, h('h2', { 'data-mv2': 'portal-name' }, T.say),
        h(Choice, { label: T.kindLabel, value: kind, onPick: ctx.setKind, options: ['moment', 'post', 'announce'].map((id) => ({ id, label: T.kinds[id] })) }),
        h('p', null, T[kind + 'Why']), box),
      h(Section, { key: 'posts', id: 'posts', title: T.posts }, posts.length
        ? h('div', { 'data-mv2': 'portal-list' }, posts.map((post) => h(Plate, { key: post.id }, h(window.PortalTools.NewsPostRow, { post, canEdit, onEdit: () => open('post', post.id), onDelete: () => app.deleteNewsPost(post.id) }))))
        : h('p', { 'data-mv2': 'portal-empty' }, T.noPosts)),
      h(Section, { key: 'acc', id: 'accounts', title: T.accounts }, h('div', { 'data-mv2': 'portal-list' },
        c.slug ? h(Row, { icon: 'Link', title: T.accounts, sub: window.DATA.SOCIAL_PLATFORMS.slice(0, 4).map((p) => p.label).join(', '), onClick: () => open('accounts') }) : h('p', { 'data-mv2': 'portal-empty' }, T.accountsNone),
        h(Row, { icon: 'Eye', title: T.shownOn, sub: S().look.titles.pull_up.social, onClick: () => open('look') }))),
      h(Section, { key: 'vibe', id: 'vibe', title: T.vibe }, h(Row, { icon: 'Sparkles', title: T.vibeTitle, sub: T.vibeWhy, tag: S().coming, disabled: true })),
    ];
  }

  function Team({ ctx }) {
    const T = S().people;
    const [members, setMembers] = useState([]);
    const load = useCallback(() => window.authedFetch('/api/contributor/' + encodeURIComponent(ctx.slug) + '/team')
      .then((r) => (r.ok ? r.json() : null)).then((j) => setMembers((j && Array.isArray(j.members) && j.members) || [])).catch(() => {}), [ctx.slug]);
    useEffect(() => { if (ctx.slug) load(); }, [load, ctx.slug, ctx.teamVersion]);
    const person = (m) => { const p = Array.isArray(m.member) ? m.member[0] : m.member; return p || {}; };
    return h(Section, { id: 'team', title: T.teamTitle, link: h(LinkButton, { label: T.invite, onClick: () => ctx.open('team') }) },
      h('ul', { 'data-mv2': 'portal-list', role: 'list' }, members.map((m) => h('li', { key: m.id, 'data-mv2': 'portal-row' },
        h(window.UI.Avatar, { src: person(m).avatar_url, name: person(m).full_name, size: 40, rounded: 'full' }),
        h('span', { 'data-mv2': 'portal-row-text' }, h('b', null, person(m).full_name), h('small', null, T.role[m.role] || m.role)),
        m.status === 'pending' ? h('span', { 'data-mv2': 'portal-tag' }, T.waiting) : null))));
  }

  function InvitePull({ ctx }) {
    const T = S().people;
    const [name, setName] = useState('');
    const [role, setRole] = useState('viewer');
    const [found, setFound] = useState(null);
    const [busy, setBusy] = useState(false);
    const call = async (body) => {
      setBusy(true);
      const r = await window.authedFetch('/api/contributor/' + encodeURIComponent(ctx.slug) + '/team', { method: 'POST', body: JSON.stringify(body) }).catch(() => null);
      const j = r ? await r.json().catch(() => ({})) : {};
      setBusy(false);
      return { ok: !!(r && r.ok), j };
    };
    const search = async (e) => { e.preventDefault(); const r = await call({ action: 'search', name: name.trim() }); setFound(r.ok ? r.j.results || [] : []); };
    const invite = async (p) => {
      const r = await call({ action: 'invite', member_id: p.id, role });
      ctx.app.toast(r.ok ? T.invited : r.j.error || S().event.updateFailed, r.ok ? 'green' : 'red');
      if (r.ok) { ctx.teamChanged(); ctx.close(); }
    };
    return h('div', { 'data-mv2': 'portal-stack' },
      h('form', { onSubmit: search, 'data-mv2': 'portal-stack' },
        h('label', { 'data-mv2': 'portal-field' }, h('span', null, T.find), h('input', { type: 'search', value: name, onChange: (e) => setName(e.target.value) })),
        h('button', { type: 'submit', 'data-mv2': 'cp-action', disabled: busy || name.trim().length < 2 }, T.search)),
      h('div', { 'data-mv2': 'portal-group' }, h('h3', { 'data-mv2': 'cp-h' }, T.inviteAs),
        h(Choice, { label: T.inviteAs, value: role, onPick: setRole, options: ['viewer', 'editor'].map((id) => ({ id, label: T.role[id].split(',')[0] })) })),
      found && !found.length ? h('p', { role: 'status', 'data-mv2': 'portal-empty' }, T.noOne) : null,
      (found || []).map((p) => h('div', { key: p.id, 'data-mv2': 'portal-row' }, h(window.UI.Avatar, { src: p.avatar_url, name: p.full_name, size: 40, rounded: 'full' }),
        h('span', { 'data-mv2': 'portal-row-text' }, h('b', null, p.full_name)), h('button', { type: 'button', 'data-mv2': 'cp-action', disabled: busy, onClick: () => invite(p) }, T.invite))));
  }

  function People({ ctx }) {
    const { app, open, isOwner, canEdit, waiting, display, contributor: c } = ctx;
    const T = S().people;
    const shows = (b) => P.showsButton(display.value, b);
    const talks = (app.conversations || []).slice(0, 3);
    const nameOf = (v) => { const at = v.isTeam ? null : ctx.events.find((e) => e.id === v.eventId) || ctx.places.find((p) => p.id === v.placeId); return v.isTeam ? T.wantsTeam : T.servesAt((at && (at.title || at.name)) || c.name); };
    const locked = !canEdit || display.status !== 'ok';
    return [
      isOwner ? null : h('p', { key: 'no', 'data-mv2': 'portal-empty' }, T.ownerOnly),
      isOwner ? h(Section, { key: 'msg', id: 'messages', title: T.messages, link: h(LinkButton, { label: T.allMessages, onClick: () => app.go('messages') }) }, h('div', { 'data-mv2': 'portal-list' },
        talks.length ? talks.map((t) => h(Row, { key: t.id, media: h(window.UI.Avatar, { src: t.participantPhoto, name: t.participantName, size: 40, rounded: 'full' }), title: t.participantName, sub: t.lastMessage, count: t.unread, onClick: () => app.openMessagesPanel(t.id) }))
          : h('p', { 'data-mv2': 'portal-empty' }, T.noMessages),
        h(Row, { icon: 'Inbox', title: T.inbox, sub: T.notes, onClick: () => open('inbox') }))) : null,
      isOwner ? h(Section, { key: 'help', id: 'helpers', title: T.helpers, link: h(LinkButton, { label: T.manageHelpers, onClick: () => open('volunteers') }) }, waiting.helpers.length
        ? h('div', { 'data-mv2': 'portal-list' }, waiting.helpers.slice(0, 4).map((v) => h('div', { key: v.id, 'data-mv2': 'portal-card', 'data-application': v.id },
          h('div', { 'data-mv2': 'portal-lead' }, h(window.UI.Avatar, { src: v.photo, name: v.name, size: 44, rounded: 'full' }), h('span', null, h('b', null, v.name), h('small', null, nameOf(v)))),
          v.message ? h('p', { 'data-mv2': 'portal-note' }, v.message) : null,
          h('div', { 'data-mv2': 'cp-actions' },
            h(window.PageHero.Button, { primary: true, label: T.accept, onClick: () => app.reviewVolunteer(v.id, 'approved') }),
            h(window.PageHero.Button, { label: T.decline, onClick: () => app.reviewVolunteer(v.id, 'declined') })))))
        : h('p', { 'data-mv2': 'portal-empty' }, T.noHelpers)) : null,
      h(Section, { key: 'open', id: 'open-to', title: T.open }, h('div', { 'data-mv2': 'portal-card' },
        h(Tog, { label: T.volunteers, why: T.volunteersWhy, on: shows('volunteer'), disabled: locked, onChange: () => ctx.setButton('volunteer') }),
        h(Tog, { label: T.team, why: T.teamWhy, on: shows('apply'), disabled: locked, onChange: () => ctx.setButton('apply') }),
        h(Tog, { label: T.together, why: T.togetherWhy, on: !!c.openToCollaborate, disabled: !canEdit, onChange: (v) => app.updateContributorProfile(Object.assign(fieldsOf(c), { openToCollaborate: v })) })),
      display.status === 'missing' ? h('small', null, S().look.soon) : null),
      isOwner && ctx.slug ? h(Team, { key: 'team', ctx }) : null,
    ];
  }

  function Numbers({ ctx }) {
    const { app, slug, contributorId, picture, cat, events } = ctx;
    const N = S().numbers;
    const [period, setPeriod] = useState(P.PERIODS[1]);
    const [split, setSplit] = useState('all');
    const [making, setMaking] = useState('');
    const data = useNumbers(slug, contributorId, period);
    const counted = !!(data.daily.event && data.daily.event.totals);
    const connects = counted ? Number(data.daily.event.totals.rsvps) || 0 : null;
    const bars = P.bars(data.daily.event && data.daily.event.series && data.daily.event.series.rsvps, period, Date.now(), 7);
    const most = Math.max(1, ...bars.map((b) => b.value));
    const social = P.socialRows(data.taps);
    const reach = app.cityReach || [];
    const file = async (id, path, name) => {
      if (making) return;
      setMaking(id);
      try {
        const res = await window.authedFetch('/api/contributor/' + encodeURIComponent(slug) + path);
        if (!res.ok) throw new Error(String(res.status));
        const url = URL.createObjectURL(await res.blob());
        const a = document.createElement('a');
        a.href = url; a.download = name; a.click();
        URL.revokeObjectURL(url);
      } catch (e) { app.toast(N.failed, 'red'); }
      setMaking('');
    };
    const kind = split === 'event' || split === 'place' ? split : 'contributor';
    const table = (format) => file(format, '/analytics/export?format=' + format + '&period=' + period + '&entity_type=' + (split === 'all' ? 'event' : kind), slug + '-' + (split === 'all' ? 'event' : kind) + '.' + format);
    if (data.status === 'error') return [h('div', { key: 'e', role: 'alert', 'data-mv2': 'portal-ask' }, h('b', null, N.error), h(window.PageHero.Button, { label: N.retry, onClick: data.reload }))];
    return [
      h(Choice, { key: 'p', label: N.period, value: period, onPick: setPeriod, options: P.PERIODS.map((d) => ({ id: d, label: N.days(d) })) }),
      h(Splash, { key: 'top', src: picture, cat },
        h('p', { 'data-mv2': 'portal-big' }, num(connects)), h('p', null, N.headline(period)),
        !counted ? null : h('div', { 'data-mv2': 'portal-bars', role: 'img', 'aria-label': N.chart(bars[0].from, bars[bars.length - 1].to) + ': ' + bars.map((b) => b.value).join(', ') },
          bars.map((b, i) => h('span', { key: b.from }, h('b', null, b.value), h('i', { style: { height: (b.value / most) * 100 + '%' } }), h('small', null, i === 0 ? N.earlier : i === bars.length - 1 ? N.latest : '\u00a0'))))),
      h(Section, { key: 'close', id: 'closer', title: N.closer },
        h('div', { 'data-mv2': 'portal-chips' }, P.SPLITS.map((id) => h('button', { key: id, type: 'button', 'data-mv2': 'portal-chip', 'aria-pressed': split === id ? 'true' : 'false', onClick: () => setSplit(id) }, N.split[id]))),
        h('div', { 'data-mv2': 'portal-card' }, split === 'social'
          ? (social === null ? h('p', { 'data-mv2': 'portal-empty' }, N.notYet) : social.length ? h(NumberRows, { rows: social, label: (r) => N.platform(window.DATA.getSocialPlatform(r.platform).label) }) : h('p', { 'data-mv2': 'portal-empty' }, N.socialNone))
          : h(NumberRows, { rows: P.rowsFor(split, { daily: data.daily, taps: data.taps, events }), label: (r) => N.metric[r.metric] })),
        h('small', null, N.updated)),
      h(Section, { key: 'from', id: 'from', title: N.from }, h('div', { 'data-mv2': 'portal-card' }, reach.length
        ? h(NumberRows, { rows: reach.slice(0, 8).map((r) => ({ id: r.area, area: r.area, value: r.count })), label: (r) => r.area }) : h('p', { 'data-mv2': 'portal-empty' }, N.fromNone))),
      slug ? h(Section, { key: 'take', id: 'take', title: N.take }, h('div', { 'data-mv2': 'portal-list' },
        h(Row, { icon: 'FileDown', title: N.report, sub: making === 'pdf' ? N.making : N.reportWhy, onClick: () => file('pdf', '/funder-report', slug + '-funder-report.pdf') }),
        h(Row, { icon: 'FileDown', title: N.csv, sub: making === 'csv' ? N.making : N.sheetWhy, onClick: () => table('csv') }),
        h(Row, { icon: 'FileDown', title: N.xlsx, sub: making === 'xlsx' ? N.making : N.sheetWhy, onClick: () => table('xlsx') }))) : null,
    ];
  }

  // ── pull-ups that need no more than what is above ─────────────────

  /**
   * Preferences: what the full page shows, and what the map pull-up of the Contributor, of each place and of each event shows.
   * Every group, choice, default and limit is a row in the database; a choice this app has no word for yet is left out.
   */
  function Look({ ctx }) {
    const { display, canEdit, app, pops } = ctx;
    const L = S().look;
    const [kind, setKind] = useState(ctx.lookAt || 'place');
    const locked = !canEdit || display.status !== 'ok';
    const word = (part, key) => (part === 'social' ? window.DATA.getSocialPlatform(key).label : L[part][key] || '');
    const flip = (g, key) => {
      const next = P.toggled(g.show, key, g.most);
      if (next === g.show) { app.toast(L.upTo(g.most), 'gold'); return; }
      ctx.saveDisplay(g.surface, g.part, next);
    };
    const block = (surface, part, note) => {
      const g = display.groups.find((x) => x.surface === surface && x.part === part);
      if (!g) return null;
      const title = L.titles[surface === 'profile' || surface === 'pull_up' ? surface : 'kind'][part];
      return h('div', { key: surface + part, 'data-mv2': 'portal-group', 'data-group': surface + '.' + part },
        h('h3', { 'data-mv2': 'cp-h' }, title),
        h('div', { 'data-mv2': 'portal-card' }, g.options.filter((k) => word(part, k)).map((k) => h(Tog, { key: k, label: word(part, k), on: g.show.indexOf(k) !== -1, disabled: locked, onChange: () => flip(g, k) }))),
        note || g.most ? h('small', null, [g.most ? L.upTo(g.most) : '', note].filter(Boolean).join(' ')) : null);
    };
    const kinds = Array.from(new Set(display.groups.map((g) => g.surface))).filter((k) => L.kinds[k]);
    const at = kinds.indexOf(kind) !== -1 ? kind : kinds[0];
    return h('div', { 'data-mv2': 'portal-stack' },
      display.status === 'missing' ? h('p', { role: 'status', 'data-mv2': 'portal-note' }, L.soon) : null,
      kinds.length ? h('div', { 'data-mv2': 'portal-stack' },
        h('h3', { 'data-mv2': 'portal-name' }, L.pullUp), h('p', null, L.pullUpWhy),
        h(Choice, { label: L.kindLabel, value: at, onPick: setKind, options: ['contributor', 'place', 'event'].filter((k) => kinds.indexOf(k) !== -1).map((id) => ({ id, label: L.kinds[id] })) }),
        block(at, 'section'), block(at, 'button', L.rest), block('pull_up', 'social', L.shared)) : null,
      display.groups.length ? h('h3', { 'data-mv2': 'portal-name' }, L.page) : null,
      block('profile', 'button', L.always), block('profile', 'social'),
      h('p', { 'data-mv2': 'portal-note' }, pops.popUp && !pops.popUp.hidden ? L.onMapNow : L.onMap),
      h('div', { 'data-mv2': 'cp-actions' },
        h(window.PageHero.Button, { icon: 'Eye', label: S().seeProfile, onClick: ctx.seeProfile }),
        !locked && display.groups.some((g) => g.chosen) ? h(window.PageHero.Button, { icon: 'RotateCcw', label: L.usual, onClick: ctx.usualDisplay }) : null));
  }

  function EventsPull({ ctx }) {
    const T = S().page;
    const block = (title, list) => (list.length ? h('div', { key: title, 'data-mv2': 'portal-group' }, h('h3', { 'data-mv2': 'cp-h' }, title), h('div', { 'data-mv2': 'portal-list' }, list.map((ev) => h(EventRow, { key: ev.id, ev, onOpen: ctx.openEvent, counted: ctx.isOwner })))) : null);
    return h('div', { 'data-mv2': 'portal-stack' },
      ctx.canEdit ? h('div', { 'data-mv2': 'cp-actions' },
        h(window.PageHero.Button, { primary: true, icon: 'CalendarPlus', label: T.newEvent, onClick: () => ctx.app.openCreate('event') }),
        h(window.PageHero.Button, { icon: 'MapPin', label: T.newPlace, onClick: () => ctx.app.openCreate('place') })) : null,
      ctx.events.length ? null : h('p', { 'data-mv2': 'portal-empty' }, T.noEvents),
      block(T.upcoming, ctx.split.upcoming), block(T.past, ctx.split.past), block(T.cancelled, ctx.split.cancelled),
      ctx.places.length ? h('div', { 'data-mv2': 'portal-group' }, h('h3', { 'data-mv2': 'cp-h' }, T.places), h('div', { 'data-mv2': 'portal-list' }, ctx.places.map((p) => h(PlaceRow, { key: p.id, place: p, onOpen: ctx.openPlace })))) : null);
  }

  function PostPull({ ctx, id }) {
    const { app } = ctx;
    const post = id ? ctx.posts.find((p) => p.id === id) || null : null;
    const done = (cb) => (ok) => {
      cb(ok);
      if (!ok) return;
      if (window.MapV2Sheet && window.MapV2Sheet.forgetDetail && ctx.slug) window.MapV2Sheet.forgetDetail(ctx.slug);
      ctx.close();
    };
    return h(Plate, null, h(window.PortalTools.NewsPostForm, {
      initial: post, editing: !!post, onCancel: ctx.close,
      listings: { places: ctx.places.map((p) => ({ id: p.id, name: p.name })), events: ctx.events.filter((e) => e.status !== 'cancelled').map((e) => ({ id: e.id, title: e.title })) },
      onSave: (form, cb) => { if (post) app.updateNewsPost(post.id, form, done(cb)); else app.createNewsPost(form, done(cb)); },
    }));
  }

  function Gear({ ctx }) {
    const G = S().gear;
    const legal = window.ConnectedAccountsCard && window.ConnectedAccountsCard.legalHref;
    const page = (path) => { window.open(legal(path), '_blank', 'noopener,noreferrer'); };
    return h('div', { 'data-mv2': 'portal-list' },
      h(Row, { icon: 'SlidersHorizontal', title: S().look.title, sub: S().look.pullUpWhy, onClick: () => ctx.open('look') }),
      h(Row, { icon: 'Settings', title: G.account, sub: G.accountWhy, onClick: () => ctx.app.go('settings') }),
      ctx.canEdit && window.AutomaticUpdatesCard ? h(Row, { icon: 'RefreshCw', title: G.automatic, sub: G.automaticWhy, onClick: () => ctx.open('automatic') }) : null,
      legal ? h(Row, { icon: 'ShieldCheck', title: G.privacy, sub: G.privacyWhy, onClick: () => page('/legal/privacy.html') }) : null,
      legal ? h(Row, { icon: 'FileText', title: G.terms, sub: G.termsWhy, onClick: () => page('/legal/terms.html') }) : null);
  }

  /** id → { title, body }: every pull-up in one place. */
  function pullFor(pull, ctx) {
    const { app, contributor: c, contributorId, role, canEdit, auto } = ctx;
    const T = S();
    const form = (part) => h(Plate, null, h(window.PortalTools.ProfileForm, { key: contributorId + (part || ''), contributor: c, mode: role, part, onSave: (fields, cb) => app.updateContributorProfile(fields, cb) }));
    const forget = () => { if (window.MapV2Sheet && window.MapV2Sheet.forgetDetail) window.MapV2Sheet.forgetDetail(c.slug); };
    switch (pull.id) {
      case 'event': { const ev = ctx.events.find((e) => e.id === pull.of); return ev ? { title: T.event.title, body: h(EventPull, { ev, ctx }) } : null; }
      case 'place': { const place = ctx.places.find((p) => p.id === pull.of); return place ? { title: T.place.title, body: h(PlacePull, { place, ctx }) } : null; }
      case 'events': return { title: T.page.allEvents, body: h(EventsPull, { ctx }) };
      case 'popup': return { title: window.MapV2Strings.popUp.name, body: h(window.PopUps.Form, { mine: ctx.pops, contributor: c, toast: app.toast, onDone: ctx.close }) };
      case 'suggestions': return { title: T.today.waiting, body: h(Plate, null, h(window.CCPlacePosts.Approvals, { posts: ctx.visitorPosts, canEdit }), h(window.SuggestionsTab, { auto, onOpenSettings: () => ctx.open('automatic'), onViewEvent: (id) => app.go('event', { id }) })) };
      case 'profile': return { title: T.page.everything, body: form() };
      case 'basics': return { title: T.page.basics, body: form('basics') };
      case 'contact': return { title: T.page.contact, body: form('contact') };
      case 'about': return { title: T.page.about, body: h(Plate, null, h(window.AboutSections.Card, { contributorId, places: ctx.places, canEdit })) };
      case 'services': return { title: T.page.services, body: h(Plate, null, h(window.CCServices.MyServices, { app })) };
      case 'look': return { title: T.look.title, body: h(Look, { ctx }) };
      case 'accounts': return { title: T.social.accounts, body: h(Plate, null, c.slug ? h(window.ConnectedAccountsCard, { slug: c.slug, auto, onChanged: forget }) : T.social.accountsNone) };
      case 'post': return { title: pull.of ? T.social.editPost : T.social.write, body: h(PostPull, { ctx, id: pull.of }) };
      case 'inbox': return { title: T.people.inbox, body: h(Plate, null, h(window.InboxTab, { auto, onOpenSuggestions: () => ctx.open('suggestions'), onOpenVolunteers: () => ctx.open('volunteers') })) };
      case 'volunteers': return { title: T.people.manageHelpers, body: h(Plate, null, h(window.VolunteerManager, null)) };
      case 'team': return { title: T.people.inviteTitle, body: h(InvitePull, { ctx }) };
      case 'automatic': return { title: T.gear.automatic, body: h(Plate, null, h(window.AutomaticUpdatesCard, { auto })) };
      case 'gear': return { title: T.settings, body: h(Gear, { ctx }) };
      default: return null;
    }
  }
  const OWNER_ONLY = ['inbox', 'volunteers', 'team', 'services'];
  const EDITORS = ['automatic', 'popup', 'post'];   // a viewer looks: these would have nothing to show them

  // ── the page ──────────────────────────────────────────────────────

  function PortalPage() {
    const app = window.useApp();
    const { activeContributor: c, activeContributorId: contributorId, ownEvents: events, ownPlaces: places, go, toast } = app;
    const T = S();
    const role = app.listingRole || 'owner';
    const canEdit = role === 'owner' || role === 'editor';
    const isOwner = role === 'owner';
    const slug = c.slug || '';
    const tab = app.nav.params.tab || P.SECTIONS[0];
    const to = P.resolve(tab);

    // The return trip of a social sign-in and Me's "Connected accounts" row still arrive at /dashboard/profile (connected-accounts.jsx).
    const first = () => {
      if (tab === 'profile' && window.ConnectedAccountsCard && window.ConnectedAccountsCard.wanted && window.ConnectedAccountsCard.wanted()) return 'accounts';
      return to.pull;
    };
    const allowed = (id) => isOwner || (OWNER_ONLY.indexOf(id) === -1 && (canEdit || EDITORS.indexOf(id) === -1));
    const [stack, setStack] = useState(() => { const id = first(); return id && allowed(id) ? [{ id, byAddress: true }] : []; });
    const seenTab = useRef(tab);
    useEffect(() => {
      if (seenTab.current === tab) return;
      seenTab.current = tab;
      const id = first();
      setStack(id && allowed(id) ? [{ id, byAddress: true }] : []);
    }, [tab]);   // eslint-disable-line react-hooks/exhaustive-deps
    const section = (id) => go('dashboard', id === P.SECTIONS[0] ? {} : { tab: id }, { replace: true, keepScroll: true });
    const open = (id, of) => setStack((s) => s.concat({ id, of }));
    const close = () => {
      const top = stack[stack.length - 1];
      if (top && top.byAddress) section(to.section);
      setStack((s) => s.slice(0, -1));
    };

    const auto = window.useAutomation(app);
    const visitorPosts = window.CCPlacePosts.useWaiting(contributorId);
    const pops = window.PopUps.useMine(contributorId);
    const display = useDisplay(contributorId);
    const numbersWeek = useNumbers(slug, contributorId, 7);
    const [kind, setKind] = useState('moment');
    const [announceFor, setAnnounceFor] = useState('');
    const [teamVersion, setTeamVersion] = useState(0);

    const split = useMemo(() => P.splitEvents(events, Date.now()), [events]);
    const posts = useMemo(() => (app.newsPosts || []).filter((n) => n.contributorId === contributorId).sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))), [app.newsPosts, contributorId]);
    const cat = window.DATA.getItemCategory({ type: 'contributor', category: c.category });
    const layers = useMemo(() => P.backdrops({ contributor: c, events, places, posts }).map((l) => Object.assign(l, { cat })), [c, events, places, posts, cat]);
    const told = (ok) => { toast(ok ? T.look.saved : T.look.failed, ok ? 'green' : 'red'); if (ok && window.MapV2Sheet && window.MapV2Sheet.forgetDetail && slug) window.MapV2Sheet.forgetDetail(slug); };
    const saveDisplay = async (surface, part, keys) => told(await display.save(surface, part, keys));

    const waiting = {
      messages: (app.conversations || []).reduce((n, t) => n + (t.unread || 0), 0),
      helpers: (app.volunteerApps || []).filter((v) => v.status === 'pending'),
      posts: visitorPosts.waiting.length,
      updates: auto.pending.length,
    };
    const ctx = {
      app, contributor: c, contributorId, slug, role, canEdit, isOwner, events, places, posts, split, cat, waiting, auto, visitorPosts, pops, display, numbersWeek,
      picture: (layers.find((l) => l.id === to.section) || {}).src, open, close, section, saveDisplay, kind, setKind, announceFor, teamVersion,
      usualDisplay: async () => told(await display.usual()),
      setButton: (b) => saveDisplay('profile', 'button', P.toggled(display.value.profile.button.show, b)),
      teamChanged: () => setTeamVersion((n) => n + 1),
      openEvent: (ev) => open('event', ev.id), openPlace: (p) => open('place', p.id),
      compose: (what) => { setKind(what); if (what === 'post') open('post'); else section('social'); },
      announce: (id) => { setAnnounceFor(id); setKind('announce'); section('social'); setStack([]); },
      seeProfile: () => go('profile', { id: contributorId }),
      showOnMap: (id) => { try { sessionStorage.setItem('cc_explore_pick', id); } catch (e) { /* private mode: the map still opens */ } go('home'); },
    };

    const Hero = window.PageHero;
    const Body = { today: Today, page: PageSection, social: Social, people: People, numbers: Numbers }[to.section];
    const dash = app.contributorDash;
    const followers = dash && dash.stats ? dash.stats.total_followers : null;
    const counts = { today: (isOwner ? waiting.messages + waiting.helpers.length : 0) + waiting.posts + waiting.updates, people: 0 };
    const Str = window.MapV2Strings.sheet.cp;
    const creating = !!app.createKind;
    const note = h(React.Fragment, null,
      isOwner ? null : h('span', { 'data-mv2': 'portal-tag' }, T.roles[role]),
      (app.teamListings || []).length ? h('select', {
        'aria-label': T.pickListing, 'data-mv2': 'portal-pick', value: isOwner ? '' : contributorId, onChange: (e) => app.pickTeamListing && app.pickTeamListing(e.target.value || null),
      }, app.role === 'contributor' ? h('option', { value: '' }, T.myListing) : null, app.teamListings.map((t) => h('option', { key: t.id, value: t.id }, (t.contributor && t.contributor.name) || T.myListing))) : null);

    return h('div', { className: 'flex-1 flex flex-col min-h-0', 'data-screen': 'dashboard', 'data-mv2': 'cp-screen' },
      h('div', { id: 'main-scroll', className: 'flex-1 overflow-y-auto pb-28 md:pb-8' },
        h('article', { 'data-mv2': 'cp', 'data-portal': '', 'data-atmosphere': to.section, 'aria-label': T.label },
          h(Hero.Backdrop, { layers, active: to.section }),
          h(Hero.Hero, {
            back: { label: T.back, onClick: () => go('home') },
            logo: { src: c.profilePhoto, name: c.name, fit: window.UI.logoFit(c.kind) }, ring: c.hasMoment === true,
            live: pops.popUp && !pops.popUp.hidden ? { icon: 'Store', text: window.MapV2Strings.popUp.hereUntil(window.CCPopUps.clock(pops.popUp.endsAt)) } : null,
            title: c.name, verified: { label: Str.verified, why: Str.verifiedWhy }, note,
            meta: [{ id: 'kind', text: window.MapV2Strings.pin.kind[c.kind] || '' }, { id: 'cat', text: cat ? cat.name : '' }, { id: 'area', text: c.noFixedLocation ? Str.online : window.ContributorProfile.areaOf(c.location) }],
            facts: [{ id: 'f', part: 'followers', text: followers == null ? '' : T.page.followers(followers) }, { id: 'u', text: split.upcoming.length ? T.upcoming(split.upcoming.length) : '' }, { id: 'p', text: places.length ? T.places(places.length) : '' }],
            actions: [
              h(Hero.Button, { part: 'cp-follow', primary: true, icon: 'Eye', label: T.seeProfile, onClick: ctx.seeProfile }),
              h(Hero.Button, { part: 'cp-share', round: true, icon: 'Share2', label: T.share, onClick: () => app.shareLink({ page: 'profile', params: { id: contributorId } }) }),
              h(Hero.Button, { part: 'cp-share', round: true, icon: 'Settings', label: T.settings, onClick: () => open('gear') }),
            ],
          }),
          h(Hero.Switch, { items: P.SECTIONS.map((id) => ({ id, label: T.sections[id], count: counts[id] })), active: to.section, onPick: section, label: T.label, idPrefix: 'portal', panelId: 'portal-panel', sticky: true }),
          role === 'viewer' ? h('p', { 'data-mv2': 'portal-view-only' }, T.viewOnly) : null,
          h('div', { 'data-mv2': 'cp-panel', id: 'portal-panel', key: to.section, role: 'tabpanel', 'aria-labelledby': 'portal-tab-' + to.section, 'data-tab': to.section }, h(Body, { ctx })))),
      stack.map((pull, i) => {
        const what = pullFor(pull, ctx);
        return what ? h(Pull, { key: i + pull.id + (pull.of || ''), title: what.title, onClose: close, backdrop: h('div', { 'data-mv2': 'portal-pull-bg', 'aria-hidden': 'true' }, h(window.UI.SmartImage, { src: ctx.picture, cat, alt: '', className: 'w-full h-full' })), guarded: !pull.byAddress, covered: i < stack.length - 1 || creating }, what.body) : null;
      }));
  }

  window.DashboardPage = PortalPage;
})();
