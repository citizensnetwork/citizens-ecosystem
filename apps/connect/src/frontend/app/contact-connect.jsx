// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Contact choices and the event Connect pop-up (founder, 2026-12-17).
//
//  CONTACT. One button on a Place. Its choices are Call (tel:), Email (mailto:) and WhatsApp (wa.me), each a real link that
//  opens the phone, the mail app or WhatsApp, and last an in-app Message when the listing has an owner to message. A single
//  link opens directly only when it is the ONLY choice (no Message applies); any other time the choices are listed.
//
//  CONNECT (events). Pressing Connect on an event opens a small glass pop-up that asks what to do: attend, be notified, add to
//  the calendar (with a reminder time). OK sits bottom-left. A default can be set in Settings so Connect skips the pop-up or
//  pre-fills it. Signed-in: the default lives on the account (notification_prefs.connect_*, mig 218). Guests: this device
//  (localStorage). Disconnecting is one tap.
//
//  Everything here is pure or self-contained: `ContactConnect.contactChoices`, `buildIcs`, `readPrefs` and `ConnectDialog`.
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const { useState, useEffect, useRef, useCallback } = React;

  const PREF_KEY = 'cc_connect_pref_v1';
  const REMINDERS = ['none', '15m', '1h', '1d'];
  const DEFAULT_PREFS = { ask: true, notify: true, calendar: false, reminder: '1h' };
  const ACCOUNT_KEYS = { ask: 'connect_ask', notify: 'connect_notify', calendar: 'connect_calendar', reminder: 'connect_reminder' };

  const T = () => window.MapV2Strings.sheet.cc;

  // ── Contact ─────────────────────────────────────────────────────

  /**
   * The ways to reach a listing, in order: Call, Email, WhatsApp, then the in-app Message.
   * Inputs are already-safe hrefs ('' when absent). Returns [{ key, kind: 'link' | 'message', icon, label, href?, external? }].
   */
  function contactChoices({ tel, mail, wa, canMessage }, labels) {
    const out = [];
    if (tel) out.push({ key: 'call', kind: 'link', icon: 'Phone', label: labels.call, href: tel });
    if (mail) out.push({ key: 'mail', kind: 'link', icon: 'Mail', label: labels.email, href: mail });
    if (wa) out.push({ key: 'wa', kind: 'link', icon: 'MessageCircle', label: labels.whatsapp, href: wa, external: true });
    if (canMessage) out.push({ key: 'message', kind: 'message', icon: 'MessageSquare', label: labels.messageInApp });
    return out;
  }

  /** 'none' (nothing to offer), 'direct' (exactly one real link and no Message), or 'list'. */
  function contactMode(choices) {
    if (!choices.length) return 'none';
    return choices.length === 1 && choices[0].kind === 'link' ? 'direct' : 'list';
  }

  // ── Preferences (account when signed in; this device for guests) ─

  function normalizePrefs(raw) {
    if (!raw || typeof raw !== 'object') return Object.assign({}, DEFAULT_PREFS);
    return {
      ask: raw.ask !== false,
      notify: raw.notify !== false,
      calendar: raw.calendar === true,
      reminder: REMINDERS.indexOf(raw.reminder) !== -1 ? raw.reminder : DEFAULT_PREFS.reminder,
    };
  }

  function readLocalPrefs() {
    try {
      return normalizePrefs(JSON.parse(window.localStorage.getItem(PREF_KEY) || 'null'));
    } catch (e) { return Object.assign({}, DEFAULT_PREFS); }
  }

  /** Map profiles.notification_prefs.connect_* → the Connect default shape. null when the account has never set one. */
  function prefsFromAccount(np) {
    if (!np || typeof np !== 'object') return null;
    const has = 'connect_ask' in np || 'connect_notify' in np || 'connect_calendar' in np || 'connect_reminder' in np;
    if (!has) return null;
    return normalizePrefs({
      ask: np.connect_ask,
      notify: np.connect_notify,
      calendar: np.connect_calendar,
      reminder: np.connect_reminder,
    });
  }

  /** Effective default: account wins when signed in and set; otherwise this device. */
  function readPrefs(accountNp) {
    return prefsFromAccount(accountNp) || readLocalPrefs();
  }

  const listeners = new Set();

  function writeLocalPrefs(next) {
    try { window.localStorage.setItem(PREF_KEY, JSON.stringify(next)); } catch (e) { /* private mode: the choice lasts until reload */ }
  }

  /**
   * Persist a patch. Always mirrors to localStorage (guest path + signed-in cache). When `app` is a signed-in session,
   * also writes connect_* through saveNotificationPref so the account follows across devices.
   */
  function writePrefs(patch, app) {
    const base = (app && app.realUser)
      ? (prefsFromAccount(app.myProfileMeta && app.myProfileMeta.notificationPrefs) || readLocalPrefs())
      : readLocalPrefs();
    const next = normalizePrefs(Object.assign({}, base, patch));
    writeLocalPrefs(next);
    if (app && app.realUser && app.saveNotificationPref) {
      if ('ask' in patch) app.saveNotificationPref(ACCOUNT_KEYS.ask, next.ask);
      if ('notify' in patch) app.saveNotificationPref(ACCOUNT_KEYS.notify, next.notify);
      if ('calendar' in patch) app.saveNotificationPref(ACCOUNT_KEYS.calendar, next.calendar);
      if ('reminder' in patch) app.saveNotificationPref(ACCOUNT_KEYS.reminder, next.reminder);
    }
    listeners.forEach((fn) => fn(next));
    return next;
  }

  /** Seed the account from this device once, when signed in and the account has never stored a Connect default. */
  function hydrateAccountFromLocal(app) {
    if (!app || !app.realUser || !app.saveNotificationPref) return;
    const np = app.myProfileMeta && app.myProfileMeta.notificationPrefs;
    if (prefsFromAccount(np)) return;
    const local = readLocalPrefs();
    const unchanged = local.ask === DEFAULT_PREFS.ask && local.notify === DEFAULT_PREFS.notify
      && local.calendar === DEFAULT_PREFS.calendar && local.reminder === DEFAULT_PREFS.reminder;
    if (unchanged) return;
    app.saveNotificationPref(ACCOUNT_KEYS.ask, local.ask);
    app.saveNotificationPref(ACCOUNT_KEYS.notify, local.notify);
    app.saveNotificationPref(ACCOUNT_KEYS.calendar, local.calendar);
    app.saveNotificationPref(ACCOUNT_KEYS.reminder, local.reminder);
  }

  /** The Connect default, live: re-renders when Settings or the account prefs change. */
  function usePrefs() {
    const app = window.useApp ? window.useApp() : null;
    const account = prefsFromAccount(app && app.myProfileMeta && app.myProfileMeta.notificationPrefs);
    const [local, setLocal] = useState(readLocalPrefs);
    useEffect(() => { listeners.add(setLocal); return () => { listeners.delete(setLocal); }; }, []);
    useEffect(() => { hydrateAccountFromLocal(app); }, [app && app.realUser, app && app.myProfileMeta]);
    useEffect(() => {
      if (account) writeLocalPrefs(account);
    }, [account && account.ask, account && account.notify, account && account.calendar, account && account.reminder]);
    const prefs = account || local;
    const setPrefs = useCallback((patch) => writePrefs(patch, app), [app]);
    return [prefs, setPrefs];
  }

  // ── Add to calendar (.ics) ──────────────────────────────────────

  const pad = (n) => String(n).padStart(2, '0');
  const utc = (d) => d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + 'T' + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z';
  const dateOnly = (d) => d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
  const escText = (s) => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
  const TRIGGER = { '15m': '-PT15M', '1h': '-PT1H', '1d': '-P1D' };

  /** RFC 5545 lines are folded at 75 octets; fold on characters, which is never longer than octets allow here. */
  function fold(line) {
    const parts = [];
    let rest = line;
    while (rest.length > 73) { parts.push(rest.slice(0, 73)); rest = ' ' + rest.slice(73); }
    parts.push(rest);
    return parts.join('\r\n');
  }

  /**
   * One event as an iCalendar file. A timed event uses its start and end instants (an hour when there is no end); an event with
   * a date only is an all-day entry. `reminder` is 'none' | '15m' | '1h' | '1d'. `origin` makes the link back to the event page.
   * Returns '' when the event has no usable date.
   */
  function buildIcs(ev, opts, now) {
    const o = opts || {};
    const start = ev && ev.startsAt ? new Date(ev.startsAt) : null;
    const timed = !!(start && !isNaN(start.getTime()));
    let dayStart = null;
    if (!timed && ev && ev.date) { dayStart = new Date(String(ev.date).slice(0, 10) + 'T00:00:00'); if (isNaN(dayStart.getTime())) dayStart = null; }
    if (!timed && !dayStart) return '';
    const stamp = new Date(now == null ? Date.now() : now);
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Citizens Connect//Event//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT'];
    lines.push('UID:' + escText(ev.id) + '@connect');
    lines.push('DTSTAMP:' + utc(stamp));
    if (timed) {
      const endRaw = ev.endsAt ? new Date(ev.endsAt) : null;
      const end = endRaw && !isNaN(endRaw.getTime()) && endRaw > start ? endRaw : new Date(start.getTime() + 3600000);
      lines.push('DTSTART:' + utc(start), 'DTEND:' + utc(end));
    } else {
      const next = new Date(dayStart.getFullYear(), dayStart.getMonth(), dayStart.getDate() + 1);
      lines.push('DTSTART;VALUE=DATE:' + dateOnly(dayStart), 'DTEND;VALUE=DATE:' + dateOnly(next));
    }
    lines.push('SUMMARY:' + escText(ev.title || ''));
    const where = [ev.location, ev.address].filter((v, i, a) => v && a.indexOf(v) === i).join(', ');
    if (where) lines.push('LOCATION:' + escText(where));
    const url = o.origin ? String(o.origin).replace(/\/$/, '') + '/e/' + ev.id : '';
    const body = [ev.description, url].filter(Boolean).join('\n\n');
    if (body) lines.push('DESCRIPTION:' + escText(body));
    if (url) lines.push('URL:' + url);
    if (TRIGGER[o.reminder]) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + escText(ev.title || ''), 'TRIGGER:' + TRIGGER[o.reminder], 'END:VALARM');
    }
    lines.push('END:VEVENT', 'END:VCALENDAR');
    return lines.map(fold).join('\r\n') + '\r\n';
  }

  const fileName = (ev) => String((ev && ev.title) || 'event').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'event';

  /** Hands the browser the .ics so the phone's calendar app opens it. Returns false when the event has no date. */
  function downloadIcs(ev, opts) {
    const text = buildIcs(ev, Object.assign({ origin: window.location.origin }, opts));
    if (!text) return false;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = fileName(ev) + '.ics'; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  }

  // ── The Connect pop-up ──────────────────────────────────────────

  function Check({ id, checked, onChange, label, hint }) {
    return h('label', { 'data-cc': 'opt', htmlFor: id },
      h('input', { id, type: 'checkbox', checked, onChange: (e) => onChange(e.target.checked) }),
      h('span', null, h('b', null, label), hint ? h('small', null, hint) : null));
  }

  function ConnectDialog({ ev, initial, onOk, onCancel }) {
    const Str = T();
    const [attend, setAttend] = useState(true);
    const [notify, setNotify] = useState(initial.notify);
    const [calendar, setCalendar] = useState(initial.calendar);
    const [reminder, setReminder] = useState(initial.reminder);
    const [remember, setRemember] = useState(false);
    const card = useRef(null);
    const dated = !!(ev && (ev.startsAt || ev.date));
    useEffect(() => {
      const from = document.activeElement;
      if (card.current) card.current.focus({ preventScroll: true });
      const onKey = (e) => {
        if (e.key === 'Escape') { e.stopPropagation(); onCancel(); return; }
        if (e.key !== 'Tab' || !card.current) return;
        const f = Array.prototype.slice.call(card.current.querySelectorAll('input,select,button')).filter((n) => !n.disabled);
        if (!f.length) return;
        const first = f[0]; const last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === card.current)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      };
      document.addEventListener('keydown', onKey, true);
      return () => {
        document.removeEventListener('keydown', onKey, true);
        if (from && from.isConnected && from.focus) from.focus({ preventScroll: true });
      };
    }, []);
    const ok = () => onOk({ attend, notify, calendar: calendar && dated, reminder }, remember);
    return ReactDOM.createPortal(
      h('div', { 'data-cc': 'veil', onPointerDown: (e) => { if (e.target === e.currentTarget) onCancel(); } },
        h('div', { ref: card, tabIndex: -1, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'cc-connect-title', 'data-cc': 'dialog' },
          h('h2', { id: 'cc-connect-title' }, Str.title),
          h('p', { 'data-cc': 'sub' }, ev && ev.title),
          h('div', { 'data-cc': 'opts' },
            h(Check, { id: 'cc-attend', checked: attend, onChange: setAttend, label: Str.attend, hint: Str.attendHint }),
            h(Check, { id: 'cc-notify', checked: notify, onChange: setNotify, label: Str.notify, hint: Str.notifyHint }),
            dated ? h(Check, { id: 'cc-calendar', checked: calendar, onChange: setCalendar, label: Str.calendar, hint: Str.calendarHint }) : null,
            dated && calendar ? h('label', { 'data-cc': 'reminder', htmlFor: 'cc-reminder' }, h('span', null, Str.reminder),
              h('select', { id: 'cc-reminder', value: reminder, onChange: (e) => setReminder(e.target.value) },
                REMINDERS.map((r) => h('option', { key: r, value: r }, Str.reminders[r])))) : null,
            h(Check, { id: 'cc-remember', checked: remember, onChange: setRemember, label: Str.remember, hint: Str.rememberHint })),
          h('div', { 'data-cc': 'buttons' },
            h('button', { type: 'button', 'data-cc': 'ok', onClick: ok }, Str.ok),
            h('button', { type: 'button', 'data-cc': 'cancel', onClick: onCancel }, Str.cancel)))),
      document.body);
  }

  /**
   * The Connect button's behaviour for an event. Returns { connect(ev), dialog } — render `dialog` anywhere in the surface.
   * Connected already: one tap disconnects. A guest goes straight to the store, which asks them to sign in. Otherwise the
   * pop-up opens (or, with "Ask me each time" off in Settings, the saved choices run at once).
   */
  function useConnect() {
    const app = window.useApp();
    const [pending, setPending] = useState(null);
    const run = useCallback((ev, c) => {
      const said = [];
      if (c.attend && !app.connected.has(ev.id)) { app.toggleConnect(ev.id); said.push(T().didAttend); }
      const prefsOn = app.myProfileMeta && app.myProfileMeta.notificationPrefs;
      if (c.notify && prefsOn && prefsOn.event_reminders === false && app.realUser) { app.saveNotificationPref('event_reminders', true); said.push(T().didNotify); }
      else if (c.notify && c.attend) said.push(T().didNotify);
      if (c.calendar && downloadIcs(ev, { reminder: c.reminder })) said.push(T().didCalendar);
      if (said.length) app.toast(said.join(' \u00b7 '), 'gold');
    }, [app]);
    const connect = useCallback((ev) => {
      if (!ev) return;
      if (app.connected.has(ev.id) || !app.realUser) { app.toggleConnect(ev.id); return; }
      const prefs = readPrefs(app.myProfileMeta && app.myProfileMeta.notificationPrefs);
      if (!prefs.ask) { run(ev, { attend: true, notify: prefs.notify, calendar: prefs.calendar && !!(ev.startsAt || ev.date), reminder: prefs.reminder }); return; }
      setPending(ev);
    }, [app, run]);
    const np = app.myProfileMeta && app.myProfileMeta.notificationPrefs;
    const dialog = pending ? h(ConnectDialog, {
      ev: pending, initial: readPrefs(np),
      onCancel: () => setPending(null),
      onOk: (c, remember) => {
        const ev = pending;
        setPending(null);
        if (remember) writePrefs({ ask: false, notify: c.notify, calendar: c.calendar, reminder: c.reminder }, app);
        run(ev, c);
      },
    }) : null;
    return { connect, dialog };
  }

  /** The one-tap "Add to calendar" for an event page: downloads with the reminder default. */
  function addToCalendar(ev, toast, accountNp) {
    const ok = downloadIcs(ev, { reminder: readPrefs(accountNp).reminder });
    if (toast) toast(ok ? T().didCalendar : T().noDate, ok ? 'gold' : 'red');
    return ok;
  }

  window.ContactConnect = {
    contactChoices, contactMode, readPrefs, readLocalPrefs, prefsFromAccount, writePrefs, usePrefs,
    buildIcs, downloadIcs, addToCalendar, useConnect, ConnectDialog, REMINDERS, DEFAULT_PREFS, ACCOUNT_KEYS,
  };
})();
