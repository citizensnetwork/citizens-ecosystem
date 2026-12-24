// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the Contributor portal (founder, 2026-12-23): where a Contributor looks after their listing.
//  ------------------------------------------------------------------
//  It looks like the Contributor's own full profile: the same hero (page-hero.jsx) over the same kind of backdrop, and the same
//  pill switch. Five sections, each with its own atmosphere, whose picture is always one of the Contributor's own:
//    Today     where we are now, what waits for an answer, start something, the calendar, this week
//    Page      how others see you, events, places, your story
//    Social    an update on an event, a Moment, a post or an announcement; posts; connected accounts
//    People    messages, people who want to help, what you are open to, who you host with, the team
//    Numbers   what the database counted, by kind and by period, how each is counted, and a file to take along
//  Every item, in every section, opens its own menu (portal-kit.jsx Menu), always in the same order: the item as visitors see it, the
//  everyday things, what can be changed, telling people, the people, how it is going, and last what takes it away. An entry is there only
//  when it does something for this person now. Changing anything people see happens on the page itself (studio.jsx). A part of the
//  Contributor's own story opens as a card that shows it as it stands, with one button to edit it.
//
//  ADDRESSES. /dashboard/<tab> stays the portal's address; CCPortal.DESTINATIONS says where each leads, and every tab name of
//  the dashboard before this one still works. A pull-up opened by an address adds no history entry of its own (an entry is only
//  ever pushed after a tap, store.jsx); one opened by a tap closes on Back.
//
//  ROLES. The owner sees everything. An editor changes the page but sees no messages, applications or team. A viewer looks.
//  The server and the database decide; this file only leaves out what they would refuse.
//
//  Rules: portal-lib.jsx. Pieces: portal-kit.jsx. Forms: dashboard.jsx (PortalTools) and the files it always used. Words: MapV2Strings.portal.
//  Styles: assets/map-v2.css, "Contributor portal". Public surface: window.DashboardPage.
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const { useState, useEffect, useMemo, useRef, useCallback } = React;
  const P = window.CCPortal;
  const S = () => window.MapV2Strings.portal;
  const { Glyph, Section, LinkButton, Row, Tog, Splash, Choice, Field, Pull, PullPicture, Plate, Menu, DisplayGroup, useDisplay, Drafts, num } = window.PortalKit;

  // ── data ──────────────────────────────────────────────────────────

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

  const when = (e) => (window.MapV2Time && e.startsAt ? window.MapV2Time.dateLine(e.startsAt) : '');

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
      media: picture, menu: true, title: ev.title, tag: state === 'upcoming' ? '' : S().event.state[state], onClick: () => onOpen(ev),
      sub: [when(ev), counted && known ? num(known.connected) + ' ' + S().event.connected.toLocaleLowerCase('en') : ''].filter(Boolean).join(', '),
      hook: { 'data-manage-card': ev.id, 'data-status': ev.status || 'published' },
    });
  }
  function PlaceRow({ place, onOpen }) {
    const off = place.status === 'cancelled';
    return h(Row, {
      media: h(window.UI.Avatar, { src: place.coverPhoto, name: place.name, size: 44, rounded: 'xl' }), menu: true, title: place.name, tag: off ? S().place.off : '',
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

  /** onHow(metric, name): opens what a number counts. */
  function NumberRows({ rows, label, onHow }) {
    const N = S().numbers;
    const most = Math.max(1, ...rows.map((r) => r.value || 0));
    return h('ul', { 'data-mv2': 'portal-numbers', role: 'list' }, rows.map((r) => {
      const metric = r.platform ? 'social' : r.metric;
      return h('li', { key: r.id, 'data-metric': r.id },
        h('span', null, label(r)), r.value === null ? h('small', null, N.notYet) : h('b', null, num(r.value)),
        onHow && N.counted[metric] ? h('button', { type: 'button', 'data-mv2': 'portal-how', 'aria-label': N.how(label(r)), onClick: () => onHow(metric, label(r)) }, Glyph({ name: 'Info', size: 16 })) : h('span', null),
        r.value === null ? null : h('u', { 'aria-hidden': 'true' }, h('i', { style: { width: (r.value / most) * 100 + '%' } })));
    }));
  }

  /** The listing as the map shows it, by the component the map uses: what this menu is about, not a way out of it. */
  const AsSeen = ({ type, item }) => h('div', { 'data-mv2': 'studio-card', 'data-preview': '', inert: '' }, window.MapV2Explore.cardFor({
    m: { id: item.id, type, title: item.title || item.name, category: item.category, kind: window.MapV2Strings.pin.type[type] }, rec: item, idPrefix: 'menu-' + item.id, onOpen: () => {},
  }));

  function EventMenu({ ev, ctx }) {
    const { app, canEdit, isOwner, announce, open } = ctx;
    const E = S().event;
    const known = window.DATA.eventCounts(ev);
    const state = P.eventState(ev, Date.now());
    const cancelled = state === 'cancelled';
    const ahead = state === 'upcoming' || state === 'live';
    const edit = (part) => app.openCreate('event', ev, { part });
    const photos = window.CCStudio.photosOf(ev).length;
    const update = isOwner && !cancelled ? { icon: 'Megaphone', title: state === 'past' ? E.thank : E.update, sub: state === 'past' ? E.thankWhy : E.updateWhy, onClick: () => open('update', ev.id) } : null;
    const calendar = ((window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || (window.CC_ROUTES ? window.CC_ROUTES.appUrl('') : '')) + '/api/events/' + encodeURIComponent(ev.id) + '/ical';
    const dates = 1 + window.CCStudio.otherDates(ev, ctx.events, 0).length;
    return h(Menu, {
      hook: { 'data-manage-event': ev.id, 'data-status': ev.status || 'published' },
      show: h('div', { 'data-mv2': 'portal-group' }, h(AsSeen, { type: 'event', item: ev }),
        h('p', { 'data-mv2': 'cp-meta' }, h('span', null, when(ev) || E.noDay), dates > 1 ? h('span', null, E.repeats(dates)) : null, h(StateTag, { ev }))),
      tiles: [
        canEdit ? { icon: 'Pencil', label: E.edit, primary: true, onClick: () => edit() } : null,
        cancelled ? null : { icon: 'Share2', label: E.share, onClick: () => app.shareLink({ page: 'event', params: { id: ev.id } }) },
        canEdit ? { icon: 'Copy', label: E.copy, onClick: () => app.openCreate('event', null, { copy: ev }) } : null,
        cancelled ? null : { icon: 'CalendarPlus', label: S().calendar.add, onClick: () => { window.location.href = calendar; } },
      ],
      groups: [
        state === 'past' ? { title: E.after, rows: [update, canEdit ? { icon: 'Image', title: E.photosAfter, sub: E.photosAdded(photos), onClick: () => edit('photos') } : null] } : null,
        canEdit && ahead ? { title: E.change, rows: [
          { icon: 'Clock', title: E.when, sub: when(ev) || E.noDay, onClick: () => edit('when') },
          { icon: 'MapPin', title: E.where, sub: ev.location, onClick: () => edit('where') },
          { icon: 'Image', title: E.photos, sub: E.photosAdded(photos), onClick: () => edit('photos') }] } : null,
        ahead ? { title: E.tell, rows: [update, isOwner ? { icon: 'Radio', title: E.announce, sub: E.announceWhy, onClick: () => announce(ev.id) } : null] } : null,
        ahead ? { title: E.people, rows: [
          canEdit ? { icon: 'Users', title: E.guests, sub: known ? E.guestsNow(num(known.connected), num(known.considering)) : '', onClick: () => edit('guests') } : null,
          isOwner ? { icon: 'Handshake', title: E.cohosts, sub: E.cohostsWhy, onClick: () => edit('cohosts') } : null] } : null,
        { title: state === 'past' ? E.numbersPast : E.numbers, rows: [{ icon: 'ChartNoAxesColumn', title: E.numbersFor, sub: known && isOwner ? E.guestsNow(num(known.connected), num(known.considering)) : '', onClick: () => open('counts', 'event:' + ev.id) }] },
      ],
      main: canEdit && cancelled ? { icon: 'RotateCcw', label: E.restore, onClick: () => app.setEventStatus(ev.id, 'published') } : null,
      end: canEdit && !cancelled ? { label: E.cancel, ask: E.cancelSure, yes: E.cancelYes, no: E.keep, onYes: () => app.setEventStatus(ev.id, 'cancelled') } : null,
    });
  }

  function PlaceMenu({ place, ctx }) {
    const { app, canEdit, isOwner, open, visitorPosts } = ctx;
    const T = S().place;
    const E = S().event;
    const off = place.status === 'cancelled';
    const edit = (part) => app.openCreate('place', place, { part });
    const waiting = visitorPosts.waiting.filter((p) => p.placeId === place.id).length;
    const reach = [place.phone, place.website].filter(Boolean).join(', ');
    return h(Menu, {
      hook: { 'data-manage-place': place.id, 'data-status': place.status || 'published' },
      show: h('div', { 'data-mv2': 'portal-group' }, h(AsSeen, { type: 'place', item: place }),
        h('p', { 'data-mv2': 'cp-meta' }, h('span', null, place.address), off ? h('span', { 'data-mv2': 'portal-tag', 'data-state': 'cancelled' }, T.off) : null)),
      tiles: [
        canEdit ? { icon: 'Pencil', label: T.edit, primary: true, onClick: () => edit() } : null,
        off ? null : { icon: 'Share2', label: E.share, onClick: () => app.shareLink({ page: 'place', params: { id: place.id } }) },
        canEdit && !off ? { icon: 'CalendarPlus', label: T.eventHere, onClick: () => app.openCreate('event', null, { placeId: place.id }) } : null,
      ],
      groups: [
        canEdit ? { title: E.change, rows: [
          { icon: 'Clock', title: T.hours, sub: place.openHours || T.hoursNone, onClick: () => edit('hours') },
          { icon: 'Phone', title: T.reach, sub: reach || S().page.nothingYet, onClick: () => edit('reach') },
          { icon: 'Image', title: E.photos, sub: E.photosAdded(window.CCStudio.photosOf(place).length), onClick: () => edit('photos') },
          window.AboutSections ? { icon: 'BookOpen', title: T.about, sub: S().page.aboutWhy, onClick: () => edit('about') } : null] } : null,
        { title: E.people, rows: [
          canEdit ? { icon: 'HandHeart', title: T.helpers, sub: place.volunteeringEnabled ? T.helpersOn : T.helpersOff, onClick: () => edit('guests') } : null,
          isOwner ? { icon: 'Image', title: T.visitors, sub: waiting ? T.visitorsWaiting(waiting) : T.visitorsNone, onClick: () => open('suggestions') } : null] },
        { title: E.numbers, rows: [{ icon: 'ChartNoAxesColumn', title: T.numbersFor, onClick: () => open('counts', 'place:' + place.id) }] },
      ],
      main: canEdit && off ? { icon: 'RotateCcw', label: T.restore, onClick: () => app.setPlaceStatus(place.id, 'published') } : null,
      end: canEdit && !off ? { label: T.hide, ask: T.hideSure, yes: T.hideYes, no: E.keep, onYes: () => app.setPlaceStatus(place.id, 'cancelled') } : null,
    });
  }

  /** The numbers of one listing over the last year. of: 'event:<id>' or 'place:<id>'. */
  function Counts({ of, ctx }) {
    const [type, id] = of.split(':');
    const entity = useMemo(() => ({ type, id }), [type, id]);
    const data = useNumbers(ctx.slug, ctx.contributorId, 365, entity);
    const known = type === 'event' && ctx.isOwner ? window.DATA.eventCounts(ctx.events.find((e) => e.id === id)) : null;
    const E = S().event;
    return h('div', { 'data-mv2': 'portal-stack', 'data-counts': of },
      known ? h('div', { 'data-mv2': 'portal-figs' },
        h('div', null, h('b', null, num(known.connected)), h('small', null, E.connected)), h('div', null, h('b', null, num(known.considering)), h('small', null, E.considering))) : null,
      h('div', { 'data-mv2': 'portal-card' },
        h(NumberRows, { rows: P.rowsFor(type, { daily: data.daily, taps: data.taps, events: [] }).filter((r) => r.metric !== 'considering'), label: (r) => S().numbers.metric[r.metric], onHow: ctx.how })),
      h('small', null, E.lastYear));
  }

  /** An update about one event: on its own page, for whoever looks, and for the people connected to it. Only the owner can post one. */
  function UpdateForm({ ev, ctx }) {
    const E = S().event;
    const [text, setText] = useState('');
    const [posted, setPosted] = useState(0);
    const [busy, setBusy] = useState(false);
    const post = async () => {
      if (busy || !text.trim()) return;
      setBusy(true);
      const r = await window.authedFetch('/api/events/' + encodeURIComponent(ev.id) + '/updates', { method: 'POST', body: JSON.stringify({ body: text.trim() }) }).catch(() => null);
      setBusy(false);
      ctx.app.toast(r && r.ok ? E.updateDone : E.updateFailed, r && r.ok ? 'green' : 'red');
      if (r && r.ok) { setText(''); setPosted((n) => n + 1); }
    };
    return h('div', { 'data-mv2': 'portal-stack', 'data-updates-for': ev.id },
      h(Field, { label: E.updateLabel, area: 3, value: text, maxLength: 1000, placeholder: E.updatePlaceholder, onChange: (e) => setText(e.target.value) }),
      h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-primary': '', disabled: busy || !text.trim(), onClick: post }, E.updateSend),
      h(window.EventUpdates, { eventId: ev.id, canRemove: true, version: posted, toast: ctx.app.toast }));
  }

  function DraftMenu({ draft, ctx }) {
    const D = window.MapV2Strings.studio.draft;
    const item = window.CCStudio.itemOf(draft.type, draft.form, { id: draft.id });
    const go = () => ctx.app.openCreate(draft.type, null, { draft });
    return h(Menu, {
      hook: { 'data-draft': draft.id }, show: h(AsSeen, { type: draft.type, item: Object.assign(item, draft.type === 'event' ? { title: draft.title } : { name: draft.title }) }),
      main: { icon: 'Pencil', label: D.go, onClick: go },
      end: { label: D.remove, ask: D.sure, yes: D.yes, no: S().event.keep, onYes: async () => { const ok = await Drafts.remove(ctx.slug, draft.id); ctx.app.toast(ok ? D.gone : S().people.failed, ok ? 'gold' : 'red'); if (ok) ctx.close(); } },
    });
  }

  // ── your story: each part as it stands, with one button to edit it ──

  const Plain = ({ children }) => h('div', { 'data-mv2': 'portal-asis' }, children);
  /** id → the part as people see it. It is drawn by what the full page draws it with. */
  const STORY = {
    photos: ({ c, ctx }) => h(Plain, null,
      h('div', { 'data-mv2': 'portal-cover' }, h(window.UI.SmartImage, { src: c.coverPhoto, cat: ctx.cat, alt: '', className: 'w-full h-full' }),
        h(window.UI.Avatar, { src: c.profilePhoto, name: c.name, size: 72, rounded: 'xl', fit: window.UI.logoFit(c.kind) })),
      (c.gallery || []).length ? h(window.MapV2Gallery.Album, { images: c.gallery.map((u) => ({ url: window.UI.safeUrl(u) })).filter((p) => p.url) }) : null),
    words: ({ c }) => (c.bio ? h(Plain, null, h('p', { 'data-mv2': 'cp-bio' }, c.bio)) : null),
    where: ({ c }) => (c.noFixedLocation || c.location ? h(Plain, null, h('p', null, c.noFixedLocation ? S().page.onlineOnly : c.location)) : null),
    reach: ({ c }) => {
      const links = window.ContributorProfile.socialLinks(c.socials, null);
      return c.website || c.contactEmail || links.length ? h(Plain, null, links.length ? h(window.ContributorProfile.SocialLogos, { links }) : null, h(window.ContributorProfile.Contact, { c })) : null;
    },
    about: ({ ctx, none }) => h(Plain, null, h(window.AboutSections.View, { contributorId: ctx.contributorId, empty: none })),
  };
  function StoryCard({ id, ctx }) {
    const { contributor: c, app, canEdit } = ctx;
    const none = h('p', { 'data-mv2': 'portal-empty' }, S().page.nothingYet);
    return h('div', { 'data-mv2': 'portal-stack', 'data-story': id }, STORY[id]({ c, ctx, none }) || none,
      canEdit ? h(window.PageHero.Button, { primary: true, icon: 'Pencil', label: S().event.edit, onClick: () => { ctx.close(); app.openCreate('contributor', c, { part: id, view: 'page' }); } }) : null);
  }

  // ── people ────────────────────────────────────────────────────────

  function ChatMenu({ chat, ctx }) {
    const T = S().people;
    const { app } = ctx;
    const theirs = app.contributors.find((c) => c.id === chat.participantId);
    return h(Menu, { show: h('p', { 'data-mv2': 'portal-note' }, chat.lastMessage), groups: [{ title: T.messages, rows: [
      { icon: 'MessageCircle', title: T.open, onClick: () => { ctx.close(); app.openMessagesPanel(chat.id); } },
      theirs ? { icon: 'User', title: T.profile, onClick: () => app.go('profile', { id: theirs.id }) } : null] }] });
  }
  const askedFor = (v, ctx) => {
    const T = S().people;
    const at = v.isTeam ? null : ctx.events.find((e) => e.id === v.eventId) || ctx.places.find((p) => p.id === v.placeId);
    return v.isTeam ? T.wantsTeam : T.servesAt((at && (at.title || at.name)) || ctx.contributor.name);
  };
  function HelperCard({ v, ctx }) {
    const T = S().people;
    const answer = (how) => { ctx.close(); ctx.app.reviewVolunteer(v.id, how); };
    return h('div', { 'data-mv2': 'portal-stack', 'data-application': v.id },
      h('div', { 'data-mv2': 'portal-lead' }, h(window.UI.Avatar, { src: v.photo, name: v.name, size: 44, rounded: 'full' }), h('span', null, h('b', null, v.name), h('small', null, askedFor(v, ctx)))),
      v.message ? h('p', { 'data-mv2': 'portal-note' }, v.message) : null,
      h('div', { 'data-mv2': 'cp-actions' },
        h(window.PageHero.Button, { primary: true, label: T.accept, onClick: () => answer('approved') }),
        h(window.PageHero.Button, { label: T.decline, onClick: () => answer('declined') })));
  }
  /** Everyone this Contributor hosts an event with that is still to come: [{ key, event, host }]. */
  const hostsOf = (ctx) => ctx.split.upcoming.reduce((out, event) => out.concat((event.coHostIds || []).concat(event.organizerId)
    .filter((id, i, all) => id && id !== ctx.contributorId && all.indexOf(id) === i)
    .map((id) => ctx.app.contributors.find((c) => c.id === id)).filter(Boolean).map((host) => ({ key: event.id + ':' + host.id, event, host }))), []);
  function HostMenu({ pair, ctx }) {
    const T = S().people;
    const { app } = ctx;
    const { event, host } = pair;
    const ours = event.organizerId === ctx.contributorId;
    const end = async () => {
      const r = await window.CCCohosts.remove(window.CC_SUPABASE, event.id, ours ? host.id : ctx.contributorId);
      app.toast(r.ok ? T.hostGone : r.message, r.ok ? 'gold' : 'red');
      if (r.ok) ctx.close();
    };
    return h(Menu, {
      groups: [{ title: S().event.people, rows: [
        { icon: 'User', title: T.profile, onClick: () => app.go('profile', { id: host.id }) },
        { icon: 'MessageCircle', title: window.MapV2Strings.sheet.message, onClick: () => app.startConversationWith(host.name, host.profilePhoto, true, host.id) },
        ours ? { icon: 'CalendarDays', title: event.title, sub: when(event), onClick: () => ctx.openEvent(event) } : null] }],
      end: ours ? { label: T.hostRemove, ask: T.hostSure, yes: T.hostYes, no: S().event.keep, onYes: end } : null,
    });
  }

  // ── the five sections ─────────────────────────────────────────────

  const ChatRow = ({ chat: t, ctx }) => h(Row, {
    title: t.participantName, sub: t.lastMessage, count: t.unread, menu: true, hook: { 'data-waiting': t.unread ? 'messages' : undefined }, onClick: () => ctx.open('chat', t.id),
    media: h(window.UI.Avatar, { src: t.participantPhoto, name: t.participantName, size: 40, rounded: 'full' }),
  });
  const HelperRow = ({ v, ctx }) => h(Row, {
    title: v.name, sub: askedFor(v, ctx), menu: true, hook: { 'data-waiting': 'helpers' }, onClick: () => ctx.open('helper', v.id),
    media: h(window.UI.Avatar, { src: v.photo, name: v.name, size: 40, rounded: 'full' }),
  });
  const DraftRow = ({ draft: d, ctx }) => h(Row, {
    title: d.title, sub: d.form.date ? window.MapV2Time.dateLine(new Date(d.form.date + 'T' + (d.form.time || '00:00')).toISOString()) : '', tag: window.MapV2Strings.studio.draft.tag, menu: true, onClick: () => ctx.open('draft', d.id),
    icon: d.type === 'event' ? 'CalendarDays' : 'MapPin', hook: { 'data-draft-row': d.id },
  });
  const PostRow = ({ post, ctx }) => {
    const src = window.UI.safeUrl(post.image || ((post.media || [])[0] || {}).url);
    return h(Row, {
      title: post.title, sub: post.date ? new Date(post.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '', menu: ctx.canEdit, hook: { 'data-post': post.id }, onClick: () => ctx.open('postMenu', post.id),
      media: src ? h('span', { 'data-mv2': 'portal-pic' }, h(window.UI.SmartImage, { src, alt: '', className: 'w-full h-full' })) : null, icon: 'PenSquare',
    });
  };
  function PostMenu({ post, ctx }) {
    const T = S().social;
    return h(Menu, {
      hook: { 'data-post-menu': post.id }, show: h('p', { 'data-mv2': 'portal-note', className: 'whitespace-pre-line' }, post.body),
      groups: ctx.canEdit ? [{ title: S().event.change, rows: [{ icon: 'Pencil', title: T.editPost, onClick: () => ctx.open('post', post.id) }] }] : [],
      end: ctx.canEdit ? { label: T.removePost, ask: T.removeSure, yes: T.removeYes, no: S().event.keep, onYes: () => { ctx.close(); ctx.app.deleteNewsPost(post.id); } } : null,
    });
  }

  function Today({ ctx }) {
    const { app, open, pops, canEdit, isOwner, picture, cat, waiting, events, numbersWeek, visitorPosts } = ctx;
    const T = S().today;
    const rows = (isOwner ? (app.conversations || []).filter((t) => t.unread).slice(0, 5).map((t) => h(ChatRow, { key: 'm' + t.id, chat: t, ctx })) : [])
      .concat(isOwner ? waiting.helpers.slice(0, 5).map((v) => h(HelperRow, { key: 'h' + v.id, v, ctx })) : [])
      .concat(visitorPosts.waiting.slice(0, 5).map((v) => h(Row, { key: 'v' + v.id, icon: 'Image', title: T.visitorPost(v.placeName), sub: v.body || T.visitorPostWhy, menu: true, hook: { 'data-waiting': 'posts' }, onClick: () => open('suggestions') })))
      .concat(waiting.updates ? [h(Row, { key: 'found', icon: 'Sparkles', title: T.found, sub: T.foundWhy, count: waiting.updates, menu: true, hook: { 'data-waiting': 'updates' }, onClick: () => open('suggestions') })] : []);
    const starts = [
      ['CalendarPlus', T.event, () => app.openCreate('event')], ['MapPin', T.place, () => app.openCreate('place')],
      isOwner && events.length ? ['Megaphone', T.update, () => ctx.compose('update')] : null, isOwner ? ['Sparkles', T.moment, () => ctx.compose('moment')] : null, ['PenSquare', T.post, () => ctx.compose('post')],
    ].filter(Boolean);
    const week = numbersWeek.daily;
    // null while a read is on its way or failed, so a week nobody counted never reads as a quiet one
    const total = (metric, ...kinds) => (kinds.every((k) => week[k] && week[k].totals) ? kinds.reduce((n, k) => n + (Number(week[k].totals[metric]) || 0), 0) : null);
    const activity = ((app.contributorDash && app.contributorDash.recentActivity) || []).slice(0, 5).map(window.PortalTools.activityRow);
    return [
      h(Splash, { key: 'pop', src: picture, cat }, h(window.PopUps.Switch, { mine: pops, canRun: canEdit, toast: app.toast, onOpen: () => open('popup'), onSeen: ctx.showOnMap })),
      h(Section, { key: 'wait', id: 'waiting', title: T.waiting }, rows.length
        ? h('div', { 'data-mv2': 'portal-list' }, rows)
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

  /** The events, in the three heaps they fall in: coming up, drafts, past (and cancelled ones among all events). */
  function EventHeaps({ ctx }) {
    const T = S().page;
    const { split, drafts, isOwner } = ctx;
    const [heap, setHeap] = useState('upcoming');
    const mine = drafts.filter((d) => d.type === 'event');
    const heaps = { upcoming: split.upcoming, drafts: mine, past: split.past };
    const ids = ['upcoming'].concat(mine.length ? ['drafts'] : [], split.past.length ? ['past'] : []);
    const at = ids.indexOf(heap) === -1 ? ids[0] : heap;
    const list = heaps[at];
    return h(React.Fragment, null,
      ids.length > 1 ? h(Choice, { label: T.which, value: at, onPick: setHeap, options: ids.map((id) => ({ id, label: T[id] + ' (' + heaps[id].length + ')' })) }) : null,
      !list.length ? h('p', { 'data-mv2': 'portal-empty' }, ctx.events.length ? T.nothingUpcoming : T.noEvents)
        : at === 'drafts' ? h('div', { 'data-mv2': 'portal-list' }, h('small', null, T.draftsWhy), list.map((d) => h(DraftRow, { key: d.id, draft: d, ctx })))
          : h('div', { 'data-mv2': 'portal-strip' }, list.slice(0, 6).map((ev) => h(EventTile, { key: ev.id, ev, onOpen: ctx.openEvent, counted: isOwner }))));
  }

  function PageSection({ ctx }) {
    const { app, open, canEdit, isOwner, contributor: c, picture, cat, places, drafts } = ctx;
    const T = S().page;
    const reach = [c.contactEmail, c.website].filter(Boolean).join(', ');
    const story = (id, icon, title, sub) => h(Row, { key: id, icon, title, sub, hook: { 'data-story-row': id }, onClick: () => open(id) });
    return [
      h(Section, { key: 'look', id: 'look', title: T.look }, h(Splash, { src: picture, cat }, h(Row, { icon: 'Eye', title: T.lookTitle, sub: T.lookWhy, onClick: ctx.seePage }))),
      h(Section, { key: 'ev', id: 'events', title: T.events, link: canEdit ? h(LinkButton, { label: T.newEvent, onClick: () => app.openCreate('event') }) : null },
        h(EventHeaps, { ctx }),
        ctx.events.length ? h(Row, { icon: 'CalendarDays', title: T.allEvents, count: ctx.events.length, onClick: () => open('events') }) : null),
      h(Section, { key: 'pl', id: 'places', title: T.places, link: canEdit ? h(LinkButton, { label: T.newPlace, onClick: () => app.openCreate('place') }) : null },
        places.length ? null : h('p', { 'data-mv2': 'portal-empty' }, T.noPlaces),
        h('div', { 'data-mv2': 'portal-list' }, places.map((p) => h(PlaceRow, { key: p.id, place: p, onOpen: ctx.openPlace })),
          drafts.filter((d) => d.type === 'place').map((d) => h(DraftRow, { key: d.id, draft: d, ctx })))),
      h(Section, { key: 'read', id: 'read', title: T.read }, h('div', { 'data-mv2': 'portal-list' },
        story('photos', 'Image', T.photos, T.photosCount((c.coverPhotos || []).length, (c.gallery || []).length)),
        story('words', 'PenSquare', T.words, c.bio || T.nothingYet),
        story('where', 'MapPin', T.where, c.noFixedLocation ? T.onlineOnly : c.location || T.nothingYet),
        story('reach', 'Phone', T.reach, reach || T.nothingYet),
        window.AboutSections ? story('about', 'BookOpen', T.about, T.aboutWhy) : null,
        window.CCServices && isOwner ? h(Row, { icon: 'HandHeart', title: T.services, sub: T.servicesWhy, onClick: () => open('services') }) : null)),
    ];
  }

  /** An update, from the Social section: which event it is about, then the same form the event's own menu opens. */
  function UpdateBox({ ctx }) {
    const T = S().social;
    const list = ctx.split.upcoming.concat(ctx.split.past);
    const [id, setId] = useState((list[0] && list[0].id) || '');
    const ev = list.find((e) => e.id === id) || list[0];
    if (!ev) return h('p', { 'data-mv2': 'portal-empty' }, T.updateNone);
    return h('div', { 'data-mv2': 'portal-stack' },
      h('label', { 'data-mv2': 'portal-field' }, h('span', null, T.updateFor),
        h('select', { value: ev.id, onChange: (e) => setId(e.target.value) }, list.map((e) => h('option', { key: e.id, value: e.id }, [e.title, when(e)].filter(Boolean).join(', '))))),
      h(UpdateForm, { key: ev.id, ev, ctx }));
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
    const box = kind === 'update' ? h(UpdateBox, { ctx }) : kind === 'moment'
      ? (own && window.MomentsBox ? h(Plate, null, h(window.MomentsBox, { sb: window.CC_SUPABASE, me: app.realUser.id, toast: app.toast, onChanged: forget })) : h('p', { 'data-mv2': 'portal-empty' }, T.ownerMoment))
      : kind === 'announce' ? (isOwner ? h(Announce, { ctx }) : h('p', { 'data-mv2': 'portal-empty' }, T.ownerAnnounce))
        : canEdit ? h(window.PageHero.Button, { primary: true, icon: 'PenSquare', label: T.write, onClick: () => open('post') }) : h('p', { 'data-mv2': 'portal-empty' }, S().viewOnly);
    return [
      h(Splash, { key: 'say', src: picture, cat }, h('h2', { 'data-mv2': 'portal-name' }, T.say),
        h(Choice, { label: T.kindLabel, value: kind, onPick: ctx.setKind, options: (isOwner ? ['update', 'moment', 'post', 'announce'] : ['moment', 'post', 'announce']).map((id) => ({ id, label: T.kinds[id] })) }),
        h('p', null, T[kind + 'Why']), box),
      h(Section, { key: 'posts', id: 'posts', title: T.posts }, posts.length
        ? h('div', { 'data-mv2': 'portal-list' }, posts.map((post) => h(PostRow, { key: post.id, post, ctx })))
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
      h('div', { 'data-mv2': 'portal-list' }, members.map((m) => h(Row, {
        key: m.id, title: person(m).full_name, sub: T.role[m.role] || m.role, tag: m.status === 'pending' ? T.waiting : '',
        media: h(window.UI.Avatar, { src: person(m).avatar_url, name: person(m).full_name, size: 40, rounded: 'full' }),
        // the owner is the listing itself: nobody can take them off it
        disabled: m.role === 'owner', menu: true, onClick: () => ctx.open('member', { id: m.id, role: m.role, name: person(m).full_name }),
      }))));
  }
  function MemberMenu({ m, ctx }) {
    const T = S().people;
    const [role, setRole] = useState(m.role);
    const call = async (body, done) => {
      const r = await window.authedFetch('/api/contributor/' + encodeURIComponent(ctx.slug) + '/team', { method: 'PATCH', body: JSON.stringify(Object.assign({ membership_id: m.id }, body)) }).catch(() => null);
      const ok = !!(r && r.ok);
      ctx.app.toast(ok ? done : T.failed, ok ? 'green' : 'red');
      if (ok) ctx.teamChanged();
      return ok;
    };
    const change = async (next) => { const was = role; setRole(next); if (!await call({ action: 'change_role', role: next }, T.roleSaved)) setRole(was); };
    return h('div', { 'data-mv2': 'portal-stack', 'data-member': m.id },
      h('div', { 'data-mv2': 'portal-group' }, h('h3', { 'data-mv2': 'cp-h' }, T.canDo),
        h(Choice, { label: T.canDo, value: role, onPick: change, options: ['viewer', 'editor'].map((id) => ({ id, label: T.role[id].split(',')[0] })) }), h('small', null, T.role[role])),
      h(window.PortalKit.Sure, { label: T.memberRemove, ask: T.memberSure, yes: T.memberYes, no: S().event.keep, onYes: async () => { if (await call({ action: 'remove' }, T.memberGone)) ctx.close(); } }));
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
    const locked = !canEdit || display.status !== 'ok';
    const hosting = hostsOf(ctx);
    return [
      isOwner ? null : h('p', { key: 'no', 'data-mv2': 'portal-empty' }, T.ownerOnly),
      isOwner ? h(Section, { key: 'msg', id: 'messages', title: T.messages, link: h(LinkButton, { label: T.allMessages, onClick: () => app.go('messages') }) }, h('div', { 'data-mv2': 'portal-list' },
        talks.length ? talks.map((t) => h(ChatRow, { key: t.id, chat: t, ctx }))
          : h('p', { 'data-mv2': 'portal-empty' }, T.noMessages),
        h(Row, { icon: 'Inbox', title: T.inbox, sub: T.notes, onClick: () => open('inbox') }))) : null,
      isOwner ? h(Section, { key: 'help', id: 'helpers', title: T.helpers, link: h(LinkButton, { label: T.manageHelpers, onClick: () => open('volunteers') }) }, waiting.helpers.length
        ? h('div', { 'data-mv2': 'portal-list' }, waiting.helpers.slice(0, 4).map((v) => h(HelperRow, { key: v.id, v, ctx })))
        : h('p', { 'data-mv2': 'portal-empty' }, T.noHelpers)) : null,
      h(Section, { key: 'open', id: 'open-to', title: T.openTo }, h('div', { 'data-mv2': 'portal-card' },
        h(Tog, { label: T.volunteers, why: T.volunteersWhy, on: shows('volunteer'), disabled: locked, onChange: () => ctx.setButton('volunteer') }),
        h(Tog, { label: T.team, why: T.teamWhy, on: shows('apply'), disabled: locked, onChange: () => ctx.setButton('apply') }),
        h(Tog, { label: T.together, why: T.togetherWhy, on: !!c.openToCollaborate, disabled: !canEdit, onChange: (v) => app.updateContributorProfile(Object.assign(window.CCStudio.formOf('contributor', c), { openToCollaborate: v })) })),
      display.status === 'missing' ? h('small', null, S().look.soon) : null),
      hosting.length ? h(Section, { key: 'host', id: 'hosting', title: T.hosting }, h('div', { 'data-mv2': 'portal-list' }, hosting.map((p) => h(Row, {
        key: p.key, title: p.host.name, sub: T.hostsWith(p.event.title), menu: true, onClick: () => open('host', p.key), hook: { 'data-host': p.host.id },
        media: h(window.UI.Avatar, { src: p.host.profilePhoto, name: p.host.name, size: 40, rounded: 'full', fit: window.UI.logoFit(p.host.kind) }),
      })))) : null,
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
          ? (social === null ? h('p', { 'data-mv2': 'portal-empty' }, N.notYet) : social.length ? h(NumberRows, { rows: social, onHow: ctx.how, label: (r) => N.platform(window.DATA.getSocialPlatform(r.platform).label) }) : h('p', { 'data-mv2': 'portal-empty' }, N.socialNone))
          : h(NumberRows, { rows: P.rowsFor(split, { daily: data.daily, taps: data.taps, events }), onHow: ctx.how, label: (r) => N.metric[r.metric] })),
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
    const block = (surface, part, note) => h(DisplayGroup, {
      key: surface + part, display, surface, part, note, locked, onSave: ctx.saveDisplay, toast: app.toast, title: L.titles[surface === 'profile' || surface === 'pull_up' ? surface : 'kind'][part],
    });
    const kinds = Array.from(new Set(display.groups.map((g) => g.surface))).filter((k) => L.kinds[k]);
    const at = kinds.indexOf(kind) !== -1 ? kind : kinds[0];
    return h('div', { 'data-mv2': 'portal-stack' },
      display.status === 'missing' ? h('p', { role: 'status', 'data-mv2': 'portal-note' }, L.soon) : null,
      kinds.length ? h('div', { 'data-mv2': 'portal-stack' },
        h('h3', { 'data-mv2': 'portal-name' }, L.pullUp), h('p', null, L.pullUpWhy),
        h(Choice, { label: L.kindLabel, value: at, onPick: setKind, options: ['contributor', 'place', 'event'].filter((k) => kinds.indexOf(k) !== -1).map((id) => ({ id, label: L.kinds[id] })) }),
        block(at, 'section'), h(window.PortalKit.RowTitles, { key: at + 'titles', display, surface: at, locked, onSave: ctx.saveTitle }), block(at, 'button', L.rest), block('pull_up', 'social', L.shared)) : null,
      display.groups.length ? h('h3', { 'data-mv2': 'portal-name' }, L.page) : null,
      block('profile', 'button', L.always), block('profile', 'social'),
      h('p', { 'data-mv2': 'portal-note' }, pops.popUp && !pops.popUp.hidden ? L.onMapNow : L.onMap),
      h('div', { 'data-mv2': 'cp-actions' },
        h(window.PageHero.Button, { icon: 'Eye', label: S().seeProfile, onClick: ctx.seePage }),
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
    const { app, contributor: c, canEdit, auto } = ctx;
    const T = S();
    const forget = () => { if (window.MapV2Sheet && window.MapV2Sheet.forgetDetail) window.MapV2Sheet.forgetDetail(c.slug); };
    const of = (list) => list.find((x) => x.id === pull.of);
    const M = window.MapV2Strings;
    switch (pull.id) {
      case 'event': { const ev = of(ctx.events); return ev ? { title: ev.title, picture: ev.coverPhoto, body: h(EventMenu, { ev, ctx }) } : null; }
      case 'place': { const place = of(ctx.places); return place ? { title: place.name, picture: place.coverPhoto, body: h(PlaceMenu, { place, ctx }) } : null; }
      case 'draft': { const draft = of(ctx.drafts); return draft ? { title: draft.title, why: T.page.draftsWhy, body: h(DraftMenu, { draft, ctx }) } : null; }
      case 'update': { const ev = of(ctx.events); return ev ? { title: T.event.update, why: ev.title + '. ' + T.event.updateWhy, picture: ev.coverPhoto, body: h(UpdateForm, { ev, ctx }) } : null; }
      case 'counts': { const item = ctx.events.concat(ctx.places).find((x) => pull.of.endsWith(':' + x.id)); return item ? { title: item.title || item.name, why: item.startsAt && P.eventState(item, Date.now()) === 'past' ? T.event.numbersPast : T.event.numbers, body: h(Counts, { of: pull.of, ctx }) } : null; }
      case 'how': return { title: T.numbers.howTitle, why: pull.of.name, body: h('div', { 'data-mv2': 'portal-stack' }, h('p', null, T.numbers.counted[pull.of.metric]), h('small', null, ['open', 'directions', 'website', 'email', 'social', 'considering'].indexOf(pull.of.metric) === -1 ? T.numbers.daily : T.numbers.live)) };
      case 'photos': case 'words': case 'where': case 'reach': return { title: T.page[pull.id], why: T.page[pull.id + 'Why'], body: h(StoryCard, { id: pull.id, ctx }) };
      case 'about': return { title: T.page.about, why: T.page.aboutCardWhy, body: h(StoryCard, { id: 'about', ctx }) };
      case 'chat': { const chat = of(app.conversations || []); return chat ? { title: chat.participantName, body: h(ChatMenu, { chat, ctx }) } : null; }
      case 'helper': { const v = of(ctx.waiting.helpers); return v ? { title: T.people.helpers, body: h(HelperCard, { v, ctx }) } : null; }
      case 'host': { const pair = hostsOf(ctx).find((x) => x.key === pull.of); return pair ? { title: pair.host.name, why: T.people.hostsWith(pair.event.title), picture: pair.host.coverPhoto, body: h(HostMenu, { pair, ctx }) } : null; }
      case 'member': return { title: pull.of.name, body: h(MemberMenu, { m: pull.of, ctx }) };
      case 'postMenu': { const post = of(ctx.posts); return post ? { title: post.title, picture: post.image, body: h(PostMenu, { post, ctx }) } : null; }
      case 'events': return { title: T.page.allEvents, body: h(EventsPull, { ctx }) };
      case 'popup': return { title: M.popUp.name, body: h(window.PopUps.Form, { mine: ctx.pops, contributor: c, toast: app.toast, onDone: ctx.close }) };
      case 'suggestions': return { title: T.today.waiting, body: h(Plate, null, h(window.CCPlacePosts.Approvals, { posts: ctx.visitorPosts, canEdit }), h(window.SuggestionsTab, { auto, onOpenSettings: () => ctx.open('automatic'), onViewEvent: (id) => app.go('event', { id }) })) };
      case 'services': return { title: T.page.services, why: T.page.servicesWhy, body: h(Plate, null, h(window.CCServices.MyServices, { app })) };
      case 'look': return { title: T.look.title, why: T.look.pullUpWhy, body: h(Look, { ctx }) };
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
  const OWNER_ONLY = ['inbox', 'volunteers', 'team', 'services', 'update', 'draft', 'chat', 'helper', 'member'];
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
    const drafts = Drafts.use(isOwner && app.realUser ? slug : '');
    const numbersWeek = useNumbers(slug, contributorId, 7);
    const [picked, setKind] = useState('');
    const kind = picked || (isOwner && events.length ? 'update' : 'moment');     // an update on an event first, when there is one
    const [announceFor, setAnnounceFor] = useState('');
    const [teamVersion, setTeamVersion] = useState(0);

    const split = useMemo(() => P.splitEvents(events, Date.now()), [events]);
    const posts = useMemo(() => (app.newsPosts || []).filter((n) => n.contributorId === contributorId).sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))), [app.newsPosts, contributorId]);
    const cat = window.DATA.getItemCategory({ type: 'contributor', category: c.category });
    const layers = useMemo(() => P.backdrops({ contributor: c, events, places, posts }).map((l) => Object.assign(l, { cat })), [c, events, places, posts, cat]);
    const told = (ok) => { toast(ok ? T.look.saved : T.look.failed, ok ? 'green' : 'red'); if (ok && window.MapV2Sheet && window.MapV2Sheet.forgetDetail && slug) window.MapV2Sheet.forgetDetail(slug); };
    const saveDisplay = async (surface, part, keys) => told(await display.save(surface, part, keys));
    const saveTitle = async (surface, key, words) => told(await display.saveTitle(surface, key, words));

    const waiting = {
      messages: (app.conversations || []).reduce((n, t) => n + (t.unread || 0), 0),
      helpers: (app.volunteerApps || []).filter((v) => v.status === 'pending'),
      posts: visitorPosts.waiting.length,
      updates: auto.pending.length,
    };
    const ctx = {
      app, contributor: c, contributorId, slug, role, canEdit, isOwner, events, places, posts, split, cat, waiting, auto, visitorPosts, pops, display, numbersWeek, drafts,
      picture: (layers.find((l) => l.id === to.section) || {}).src, open, close, section, saveDisplay, saveTitle, kind, setKind, announceFor, teamVersion,
      usualDisplay: async () => told(await display.usual()),
      setButton: (b) => saveDisplay('profile', 'button', P.toggled(display.value.profile.button.show, b)),
      teamChanged: () => setTeamVersion((n) => n + 1),
      openEvent: (ev) => open('event', ev.id), openPlace: (p) => open('place', p.id),
      compose: (what) => { setKind(what); if (what === 'post') open('post'); else section('social'); },
      announce: (id) => { setAnnounceFor(id); setKind('announce'); section('social'); setStack([]); },
      how: (metric, name) => open('how', { metric, name }),
      // whoever can change the page sees it where they can; a viewer sees the page itself
      seePage: () => (canEdit ? app.openCreate('contributor', c, { view: 'page' }) : go('profile', { id: contributorId })),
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
              h(Hero.Button, { part: 'cp-follow', primary: true, icon: 'Eye', label: canEdit ? T.seeProfile : T.seeOnly, onClick: ctx.seePage }),
              h(Hero.Button, { part: 'cp-share', round: true, icon: 'Share2', label: T.share, onClick: () => app.shareLink({ page: 'profile', params: { id: contributorId } }) }),
              h(Hero.Button, { part: 'cp-share', round: true, icon: 'Settings', label: T.settings, onClick: () => open('gear') }),
            ],
          }),
          h(Hero.Switch, { items: P.SECTIONS.map((id) => ({ id, label: T.sections[id], count: counts[id] })), active: to.section, onPick: section, label: T.label, idPrefix: 'portal', panelId: 'portal-panel', sticky: true }),
          role === 'viewer' ? h('p', { 'data-mv2': 'portal-view-only' }, T.viewOnly) : null,
          h('div', { 'data-mv2': 'cp-panel', id: 'portal-panel', key: to.section, role: 'tabpanel', 'aria-labelledby': 'portal-tab-' + to.section, 'data-tab': to.section }, h(Body, { ctx })))),
      stack.map((pull, i) => {
        const what = pullFor(pull, ctx);
        return what ? h(Pull, { key: i + pull.id + (typeof pull.of === 'string' ? pull.of : ''), title: what.title, why: what.why, onClose: close, backdrop: h(PullPicture, { src: what.picture || ctx.picture, cat }), guarded: !pull.byAddress, covered: i < stack.length - 1 || creating }, what.body) : null;
      }));
  }

  window.DashboardPage = PortalPage;
})();
