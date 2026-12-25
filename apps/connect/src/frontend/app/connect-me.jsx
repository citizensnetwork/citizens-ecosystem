// Me hub, Messages, Friends, and Settings (pack 03). Role comes from the signed-in session.
// Vibe stays on this device. Daily status is Moments (server, 1-day, max 5 — mig 188/207).
// Intro video (~60s) lives on profiles.profile_video_url (mig 208). Theme writes citizens-theme.
// Profile name and bio save through the existing saveProfile. Notification
// switches use the existing preference keys.
(function () {
  const h = React.createElement;
  const { useState, useEffect, useRef } = React;

  function initials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    return ((parts[0] || 'C')[0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
  }
  function themeNow() {
    const M = window.MapV2;
    if (M && typeof M.themePref === 'function') return M.themePref();
    return 'System';
  }
  function resolved() {
    const M = window.MapV2;
    return M && M.resolvedTheme ? M.resolvedTheme() : 'light';
  }
  function icon(paths) {
    return h('svg', {
      viewBox: '0 0 24 24', width: '100%', fill: 'none', stroke: 'currentColor',
      strokeWidth: '2', strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
    }, paths.map((d, i) => h('path', { key: i, d })));
  }
  const ICONS = {
    messages: ['M8 9h8M8 13h5', 'M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-4 3v-3H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z'],
    friends: ['M16 20v-1a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v1', 'M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M20 20v-1a3 3 0 0 0-2.2-2.9', 'M16 5.1a3 3 0 0 1 0 5.8'],
    settings: ['M4 8h10', 'M18 8h2', 'M4 16h2', 'M10 16h10', 'M14 6v4', 'M8 14v4'],
    shield: ['M12 3 5 6v6c0 4 3 6.5 7 8 4-1.5 7-4 7-8V6z'],
    calendar: ['M7 3v3M17 3v3M4 8h16', 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z'],
    pencil: ['M4 20h4l10-10-4-4L4 16z', 'M13 7l4 4'],
  };
  function Glyph({ name }) {
    return h('span', { className: 'inline-icon' }, icon(ICONS[name] || ICONS.settings));
  }
  function jhb(date, opt) {
    return new Intl.DateTimeFormat('en-GB', Object.assign({ timeZone: 'Africa/Johannesburg' }, opt)).format(date);
  }
  function monthLabel(date) {
    return jhb(date, { month: 'long' });
  }

  function Switch({ on, onClick, label }) {
    return h('button', { type: 'button', className: 'ps-switch' + (on ? ' on' : ''), role: 'switch', 'aria-checked': on, 'aria-label': label, onClick }, h('i'));
  }

  // Click the visible photo → pick a file → upload (avatar | cover).
  function usePhotoTap(scope, onDone, toast) {
    const inputRef = useRef(null);
    const [busy, setBusy] = useState(false);
    const open = () => {
      if (busy || !window.uploadImage) return;
      if (inputRef.current) inputRef.current.click();
    };
    const onFile = async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file || !window.uploadImage) return;
      setBusy(true);
      try {
        const url = await window.uploadImage(file, { scope });
        if (url && onDone) onDone(url);
      } catch (err) {
        if (toast) toast((err && err.message) || 'Could not upload that photo.', 'red');
      } finally {
        setBusy(false);
      }
    };
    const input = h('input', {
      ref: inputRef, type: 'file', accept: 'image/*',
      style: { position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' },
      'aria-hidden': 'true', tabIndex: -1, onChange: onFile,
    });
    return { open, busy, input };
  }

  function RoleSwitch({ sides, side, onSide }) {
    if (sides.length < 2) return null;
    const listing = (sides.find((s) => s[0] === 'contributor') || ['', 'your listing'])[1];
    const note = side === 'admin' ? 'Looking after Connect · Admin'
      : side === 'contributor' ? 'Editing ' + listing + ' · what people see on Connect'
      : 'Your personal Me · friends, messages and settings';
    const chrome = window.ConnectChrome;
    return h('div', { className: 'me-role' },
      h('div', { className: 'me-role-seg cn-glass', role: 'tablist', 'aria-label': 'What you are looking after' },
        sides.map((s) => h('button', {
          key: s[0], type: 'button', role: 'tab', 'aria-selected': side === s[0],
          className: 'me-role-' + s[0] + (side === s[0] ? ' on' : ''),
          onClick: () => onSide(s[0]),
        },
        s[0] === 'me' && chrome ? h('span', { className: 'inline-icon' }, h(chrome.Icon, { kind: 'Me' })) : null,
        s[0] === 'contributor' ? h('span', { className: 'me-role-mark', style: { '--rc': '#7040b5' } }, initials(s[1])) : null,
        s[0] === 'admin' ? h(Glyph, { name: 'shield' }) : null,
        s[0] === 'me' ? 'Me' : s[0] === 'admin' ? 'Admin' : s[1]))),
      h('p', { className: 'me-role-note' }, note));
  }

  function agendaGroups(events) {
    const groups = [];
    (events || []).forEach((e) => {
      const when = e.date || e.startsAt;
      const t = when ? Date.parse(when) : NaN;
      if (Number.isNaN(t)) return;
      const date = new Date(t);
      const label = monthLabel(date);
      let g = groups.find((x) => x.label === label);
      if (!g) { g = { label, items: [], current: label === monthLabel(new Date()) }; groups.push(g); }
      g.items.push({
        day: jhb(date, { day: 'numeric' }),
        title: e.title || 'Gathering',
        meta: [e.time, e.location].filter(Boolean).join(' · '),
      });
    });
    if (!groups.length) groups.push({ label: monthLabel(new Date()), items: [], current: true });
    return groups;
  }

  // ── The phone's month calendar (founder, 2026-11-25) ──
  // Months scroll down from this one, each name large; today wears a soft gold; an event is a bar in each of its days
  // (every day it runs, up to a month). A day with events opens its list under that month. Dates are read in SAST.
  const CAL_MONTHS = 12;
  const CAL_SPAN_MAX = 31;
  const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const DAY_MS = 86400000;
  let sastDay = null;   // one formatter for every cell (en-CA writes YYYY-MM-DD)
  function sastKey(t) {
    if (!sastDay) sastDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' });
    return sastDay.format(new Date(t));
  }
  function eventDays(events) {
    const byDay = new Map();
    const seen = new Set();
    (events || []).forEach((e) => {
      if (!e || (e.id && seen.has(e.id))) return;
      if (e.id) seen.add(e.id);
      const start = Date.parse(e.startsAt || e.date || '');
      if (Number.isNaN(start)) return;
      const endRaw = Date.parse(e.endsAt || '');
      const end = Number.isNaN(endRaw) || endRaw < start ? start : Math.min(endRaw, start + (CAL_SPAN_MAX - 1) * DAY_MS);
      const last = sastKey(end);
      for (let t = start, n = 0; n < CAL_SPAN_MAX; t += DAY_MS, n++) {
        const key = sastKey(t);
        if (!byDay.has(key)) byDay.set(key, []);
        byDay.get(key).push(e);
        if (key === last) break;
      }
    });
    return byDay;
  }
  function MonthCalendar({ events, onOpen }) {
    const [picked, setPicked] = useState('');
    const byDay = React.useMemo(() => eventDays(events), [events]);
    const todayKey = sastKey(Date.now());
    const y0 = Number(todayKey.slice(0, 4));
    const m0 = Number(todayKey.slice(5, 7)) - 1;
    const tint = (e) => (window.ConnectChrome && window.ConnectChrome.groupHex && window.ConnectChrome.groupHex(e.category)) || '';
    const months = [];
    for (let i = 0; i < CAL_MONTHS; i++) {
      const y = y0 + Math.floor((m0 + i) / 12);
      const m = (m0 + i) % 12;
      const first = new Date(Date.UTC(y, m, 1));
      const lead = (first.getUTCDay() + 6) % 7;   // Monday first
      const count = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      const prefix = y + '-' + String(m + 1).padStart(2, '0') + '-';
      const cells = [];
      for (let k = 0; k < lead; k++) cells.push(h('span', { key: 'b' + k, className: 'mc-cal-day blank', 'aria-hidden': 'true' }));
      for (let d = 1; d <= count; d++) {
        const key = prefix + String(d).padStart(2, '0');
        const list = byDay.get(key) || [];
        const label = jhb(new Date(Date.UTC(y, m, d, 10)), { weekday: 'long', day: 'numeric', month: 'long' })
          + (list.length ? ', ' + list.length + (list.length === 1 ? ' event' : ' events') : '');
        cells.push(h('button', {
          key: key, type: 'button', 'data-day': key, 'aria-label': label,
          'aria-pressed': list.length ? picked === key : undefined,
          'aria-current': key === todayKey ? 'date' : undefined,
          disabled: !list.length || undefined,
          className: 'mc-cal-day' + (key === todayKey ? ' today' : '') + (picked === key ? ' picked' : ''),
          onClick: () => setPicked((p) => (p === key ? '' : key)),
        },
        h('b', null, d),
        list.slice(0, 2).map((e, n) => h('i', { key: (e.id || n) + '', style: tint(e) ? { '--bar': tint(e) } : null }, e.title || 'Gathering')),
        list.length > 2 ? h('small', null, '+' + (list.length - 2)) : null));
      }
      const open = picked && picked.indexOf(prefix) === 0 ? (byDay.get(picked) || []) : [];
      months.push(h('section', { key: prefix, className: 'mc-cal-month', 'aria-label': jhb(first, { month: 'long', year: 'numeric' }) },
        h('h3', null, jhb(first, { month: 'long' }), y !== y0 ? h('small', null, String(y)) : null),
        h('div', { className: 'mc-cal-grid', role: 'group' },
          WEEKDAYS.map((w, n) => h('span', { key: 'w' + n, className: 'mc-cal-wd', 'aria-hidden': 'true' }, w)),
          cells),
        open.length ? h('div', { className: 'mc-cal-list' }, open.map((e, n) => h('button', {
          key: (e.id || n) + '', type: 'button', style: tint(e) ? { '--bar': tint(e) } : null,
          onClick: () => { if (e.id && onOpen) onOpen(e.id); },
        }, h('b', null, e.title || 'Gathering'), h('small', null, [e.time, e.location].filter(Boolean).join(' · '))))) : null));
    }
    return h('div', { className: 'mc-cal', 'aria-label': 'Your calendar, month by month' },
      byDay.size ? null : h('p', { className: 'mc-cal-empty' }, 'Nothing on your calendar yet. Events you connect to appear here.'),
      months);
  }

  function Personal({ app, listing, shown, onSpace, onEdit, onStatus, onExplore, onContrib, vibe, setVibe, statusLabel }) {
    // A phone shows Me or the calendar, switched under the name; a wide screen shows both side by side (CSS).
    const [view, setView] = useState('me');
    const fallbackName = (window.WORLD && window.WORLD.term) ? window.WORLD.term('user', 'One') : 'Someone';
    const name = shown.name || fallbackName;
    const handle = (app.myProfileMeta && app.myProfileMeta.handle) || shown.handle || '';
    const seen = shown.seenBy === 'Everyone' ? 'seen by everyone on Connect' : 'seen by friends';
    const unread = app.unreadMsgs || 0;
    const notices = (app.notifications || []).filter((n) => !n.read).slice(0, 4);
    const mine = React.useMemo(() => ((app.connected && app.ownEvents)
      ? app.ownEvents.concat((app.events || []).filter((e) => app.connected.has && app.connected.has(e.id)))
      : (app.ownEvents || [])), [app.ownEvents, app.events, app.connected]);
    const months = agendaGroups(mine);
    const links = [
      ['Instagram', shown.instagram],
      ['Website', shown.website],
      ['WhatsApp', shown.whatsapp],
    ].filter((row) => row[1]);
    const photos = Array.isArray(shown.photos) ? shown.photos.filter(Boolean) : [];
    const suggest = (app.events || []).find((e) => e.coverPhoto) || (app.places || [])[0] || null;
    const areaName = shown.homeArea || shown.location || '';
    const avatarTap = usePhotoTap('avatar', (url) => {
      if (app.updateAvatar) app.updateAvatar(url);
      if (app.toast) app.toast('Profile photo updated', 'green');
    }, app.toast);
    const coverTap = usePhotoTap('cover', (url) => {
      if (app.updateCover) app.updateCover(url);
      if (app.toast) app.toast('Cover photo updated', 'green');
    }, app.toast);
    return h(React.Fragment, null,
      avatarTap.input, coverTap.input,
      h('button', {
        type: 'button',
        className: 'cn-cover' + (coverTap.busy ? ' is-uploading' : ''),
        'aria-label': shown.coverPhoto ? 'Change your cover photo' : 'Add a cover photo',
        'aria-busy': coverTap.busy ? 'true' : undefined,
        disabled: coverTap.busy,
        onClick: coverTap.open,
      },
        shown.coverPhoto ? h('img', { src: shown.coverPhoto, alt: '' }) : h('span', { className: 'photo-fallback', style: { position: 'absolute', inset: 0, '--fallback-color': '#7040b5', '--fallback-paper': '#1c241c', '--fallback-ink': '#f7f6f1' } }),
        h('div', { className: 'cover-shade' }),
        h('span', { className: 'cn-eyebrow' }, 'Your corner of Connect')),
      h('div', { className: 'me-identity' },
        h('button', {
          type: 'button',
          className: 'me-avatar' + (shown.profilePhoto ? ' has-photo' : '') + (avatarTap.busy ? ' is-uploading' : ''),
          'aria-label': 'Change your profile photo',
          disabled: avatarTap.busy,
          onClick: avatarTap.open,
        },
          shown.profilePhoto ? h('img', { src: shown.profilePhoto, alt: '' }) : h('span', null, initials(name)),
          h('span', { className: 'me-avatar-edit', 'aria-hidden': 'true' }, h(Glyph, { name: 'pencil' }))),
        h('div', null,
          h('small', null, (areaName ? areaName + ' · ' : '') + seen),
          h('h1', null, name),
          handle
            ? h('button', {
              type: 'button',
              className: 'me-handle',
              onClick: () => app.go && app.go('profile', { handle }),
            }, '@' + handle)
            : null),
        h('button', { type: 'button', className: 'cn-round', 'aria-label': 'Edit your personal profile', onClick: onEdit }, h(Glyph, { name: 'pencil' }))),
      shown.bio ? h('p', { className: 'me-bio' }, shown.bio) : null,
      links.length ? h('div', { className: 'me-links' }, h('div', { className: 'mc-link-chips' }, links.map((row) => h('span', { key: row[0] }, row[1])))) : null,
      h('div', { className: 'me-view cn-glass', role: 'tablist', 'aria-label': 'Show' },
        [['me', 'Me'], ['calendar', 'Calendar']].map((v) => h('button', {
          key: v[0], type: 'button', role: 'tab', 'aria-selected': view === v[0], className: view === v[0] ? 'on' : '',
          onClick: () => setView(v[0]),
        }, v[0] === 'me' && window.ConnectChrome
          ? h('span', { className: 'inline-icon' }, h(window.ConnectChrome.Icon, { kind: 'Me' }))
          : h(Glyph, { name: 'calendar' }), v[1]))),
      view === 'calendar' ? h(MonthCalendar, { events: mine, onOpen: (id) => app.go('event', { id: id }) }) : null,
      h('div', { className: 'me-columns', 'data-view': view },
        h('div', { className: 'me-left' },
          // A guest browses freely; signing in is one tap from Me (it used to sit in the account menu).
          !app.authed && app.showSignIn ? h('div', { className: 'me-signin cn-glass' },
            h('span', null, h('b', null, 'You are browsing as a guest'), h('small', null, 'Sign in to save, follow and message as yourself.')),
            h('button', { type: 'button', className: 'cn-primary', onClick: () => app.showSignIn() }, 'Sign in')) : null,
          h('div', { className: 'me-space-links', 'aria-label': 'Messages, friends and settings' },
            [['Messages', unread ? unread + ' waiting' : 'Conversations', 'messages'], ['Friends', 'People you walk with', 'friends'], ['Settings', 'Make it yours', 'settings']].map((c) =>
              h('button', { key: c[0], type: 'button', className: 'cn-glass', onClick: () => onSpace(c[0]) },
                h(Glyph, { name: c[2] }),
                h('b', null, c[0], c[0] === 'Messages' && unread ? h('span', { className: 'count-dot' }, String(unread)) : null),
                h('small', null, c[1])))),
          listing
            ? h('button', { type: 'button', className: 'me-contrib cn-glass', onClick: onContrib },
              h('span', { className: 'me-role-mark', style: { '--rc': '#7040b5' } }, initials(listing.name)),
              h('span', null, h('b', null, listing.name + ' · your listing'), h('small', null, 'Edit what people see, from the switch above')),
              h('span', null, '→'))
            : h('div', null,
              h('button', { type: 'button', className: 'me-contrib cn-glass', onClick: () => app.go('apply') },
                h('span', null, h('b', null, 'Become a Contributor'), h('small', null, 'Put your church, ministry or business on the map'))),
              h('button', { type: 'button', className: 'me-contrib-link cn-text', onClick: () => app.go('dashboard') }, 'Already approved? Open your listing home →')),
          // Offer services (migration 222): anyone lists what they offer and stays a citizen; a guest sees it and signs in to use it
          window.CCServices ? h(window.CCServices.MyServices, { app }) : null,
          app.isAdmin ? h('button', { type: 'button', className: 'me-contrib-link cn-text', onClick: () => app.go('admin') }, 'Admin Panel') : null,
          app.realUser && !app.isContributor ? h('button', {
            type: 'button', className: 'me-contrib-link cn-text',
            onClick: () => app.askAboutListing && app.askAboutListing(app.realUser.id, true).then((found) => { if (!found && app.toast) app.toast('No pending listing found for your email.', 'red'); }).catch(() => app.toast && app.toast('Could not check for a listing — please check your connection.', 'red')),
          }, 'Claim a Contributor listing') : null,
          h('button', { type: 'button', className: 'status-entry cn-glass', onClick: onStatus, 'data-me': 'moments' },
            h('span', null, '＋'), h('span', null, statusLabel || 'Share a little of your day')),
          (app.myProfileMeta && app.myProfileMeta.profileVideoUrl && window.UI && window.UI.safeUrl(app.myProfileMeta.profileVideoUrl))
            ? h('section', { className: 'me-intro-video cn-glass', 'data-me': 'intro-video-view' },
              h('h2', null, 'Your intro'),
              h('video', {
                src: window.UI.safeUrl(app.myProfileMeta.profileVideoUrl),
                controls: true, playsInline: true,
                style: { width: '100%', maxHeight: '16rem', borderRadius: '0.75rem', background: '#111' },
              }))
            : null,
          h('section', { className: 'me-photos' },
            h('div', { className: 'cn-row' },
              h('h2', null, 'Your photos', h('small', null, String(photos.length).padStart(2, '0'))),
              h('button', { type: 'button', className: 'cn-text', onClick: onEdit }, 'Edit')),
            h('div', { className: 'mc-gallery sm' },
              photos.map((src, n) => h('span', { key: src + n, className: 'mc-thumb' }, h('img', { src, alt: 'Your photo ' + (n + 1) }))),
              h('button', { type: 'button', className: 'mc-add', 'aria-label': 'Add a photo', onClick: onEdit }, '＋'))),
          h('section', null,
            h('h2', null, 'Notifications', h('small', null, String(notices.length).padStart(2, '0'))),
            notices.length ? notices.map((n) => h('div', { key: n.id, className: 'notice-wrap' },
              h('button', { type: 'button', className: 'notice', onClick: () => { if (n.convId) onSpace('Messages'); else if (app.readNotification) app.readNotification(n.id); } },
                h('b', null, n.title), n.body ? h('small', null, n.body) : null),
              h('button', { type: 'button', className: 'notice-x', 'aria-label': 'Dismiss: ' + (n.title || 'notice'), onClick: () => app.readNotification && app.readNotification(n.id) }, '×')))
              : h('p', { className: 'notice' }, 'You’re all caught up.')),
          h('section', { className: 'vibe-box cn-glass' },
            h('h2', null, 'Vibe Check'),
            h('p', null, 'How are you arriving today?'),
            h('div', { className: 'cn-actions' }, ['Grateful', 'Quiet', 'Hopeful'].map((v) =>
              h('button', { key: v, type: 'button', className: vibe === v ? 'on' : '', onClick: () => setVibe(v) }, v)))),
          h('section', { className: 'for-you' },
            h('h2', null, 'For you'),
            suggest ? h('button', { type: 'button', className: 'me-recommend', onClick: onExplore },
              suggest.coverPhoto ? h('img', { src: suggest.coverPhoto, alt: '' }) : null,
              h('span', null, suggest.title || suggest.name, h('small', null, ((suggest.location || areaName || 'Nearby') + ' →')))) : null,
            h('button', { type: 'button', className: 'cn-text', onClick: onExplore }, 'Communities around ' + (areaName || 'you') + ' →'))),
        h('section', { className: 'me-calendar cn-glass' },
          h(Glyph, { name: 'calendar' }),
          h('h2', null, 'Your calendar'),
          h('small', null, 'Your agenda · SAST'),
          months.map((g) => h('button', {
            key: g.label, type: 'button', className: 'agenda-month' + (g.current ? ' current' : ''),
            onClick: () => onSpace('Calendar'),
          },
          h('span', null, g.label),
          h('div', null, g.items.length ? g.items.map((item) => h('div', { key: g.label + item.day + item.title },
            h('b', null, item.day), h('p', null, item.title), item.meta ? h('small', null, item.meta) : null))
            : h('p', null, 'Nothing on the agenda yet.')))))));
  }

  function Editor({ app, shown, onClose, onSave }) {
    const MediaPicker = window.UI && window.UI.MediaPicker;
    const [name, setName] = useState(shown.name || '');
    const [about, setAbout] = useState(shown.bio || '');
    const [home, setHome] = useState(shown.homeArea || '');
    const [site, setSite] = useState(shown.website || '');
    const [ig, setIg] = useState(shown.instagram || '');
    const [wa, setWa] = useState(shown.whatsapp || '');
    const [photo, setPhoto] = useState(shown.profilePhoto || '');
    const [cover, setCover] = useState(shown.coverPhoto || '');
    const metaHandle = (app.myProfileMeta && app.myProfileMeta.handle) || shown.handle || '';
    const [handle, setHandle] = useState(metaHandle);
    // discoverable defaults false in the DB; do not treat "missing" as public.
    const [seen, setSeen] = useState(shown.seenBy || ((app.myProfileMeta && app.myProfileMeta.discoverable) ? 'Everyone' : 'Friends'));
    const citizenOnly = !app.isAdmin && !app.isContributor;
    const fallbackName = (window.WORLD && window.WORLD.term) ? window.WORLD.term('user', 'One') : 'Someone';
    const onPhoto = (url) => {
      setPhoto(url || '');
      // /api/avatar already persisted avatar_url; mirror it in-session.
      if (url && app.updateAvatar) app.updateAvatar(url);
    };
    const onCover = (url) => {
      setCover(url || '');
      if (url && app.updateCover) app.updateCover(url);
    };
    const avatarTap = usePhotoTap('avatar', onPhoto, app.toast);
    const coverTap = usePhotoTap('cover', onCover, app.toast);
    const handleHint = handle
      ? ('Your public link: /u/' + handle.trim().toLowerCase().replace(/^@/, ''))
      : '3–30 lowercase letters, numbers, or underscores. Optional until you want a public link.';
    return h('div', { className: 'cn-overlay personal-edit', role: 'dialog', 'aria-label': 'Personal profile editing' },
      h('div', { className: 'cn-modal cn-glass' },
        h('div', { className: 'pe' },
          h('div', { className: 'cn-row' }, h('h2', null, 'Your profile'), h('button', { type: 'button', className: 'cn-round', 'aria-label': 'Close', onClick: onClose }, '×')),
          avatarTap.input, coverTap.input,
          h('div', { className: 'pe-hero' },
            h('button', {
              type: 'button',
              className: 'edit-cover-hit' + (coverTap.busy ? ' is-uploading' : ''),
              'aria-label': cover ? 'Change your cover photo' : 'Add a cover photo',
              disabled: coverTap.busy,
              onClick: coverTap.open,
            },
              cover ? h('img', { className: 'edit-cover', src: cover, alt: '' })
                : h('span', { className: 'photo-fallback edit-cover', style: { '--fallback-color': '#7040b5', '--fallback-paper': '#1c241c', '--fallback-ink': '#f7f6f1' } }),
              h('span', { className: 'pe-photo-hint' }, coverTap.busy ? 'Uploading…' : (cover ? 'Change cover' : 'Add cover'))),
            h('button', {
              type: 'button',
              className: 'pe-avatar' + (avatarTap.busy ? ' is-uploading' : ''),
              'aria-label': 'Change your profile photo',
              disabled: avatarTap.busy,
              onClick: avatarTap.open,
            }, photo ? h('img', { src: photo, alt: '' }) : h('span', { className: 'ps-initials' }, initials(name || fallbackName)))),
          MediaPicker
            ? h('div', { className: 'pe-photo-picker' },
              h('p', { className: 'pe-h' }, 'Or pick from the gallery'),
              h(MediaPicker, { value: photo, onChange: onPhoto, aspect: '1/1', label: 'photo', scope: 'avatar' }),
              h(MediaPicker, { value: cover, onChange: onCover, aspect: '16/6', label: 'cover', scope: 'cover' }))
            : null,
          h('p', { className: 'pe-lede' }, 'The personal you: what friends see when they open your profile.' + (citizenOnly ? '' : ' Your listing and admin sides are edited from the switch at the top of Me.')),
          h('p', { className: 'pe-h' }, 'Who can discover you'),
          h('div', { className: 'pe-seg', role: 'radiogroup', 'aria-label': 'Who can discover you' },
            [['Friends', 'Only people you walk with'], ['Everyone', 'Opt in to People attending']].map((s) =>
              h('button', { key: s[0], type: 'button', className: seen === s[0] ? 'on' : '', onClick: () => setSeen(s[0]) }, s[0]))),
          h('p', { className: 'pe-lede' }, seen === 'Friends'
            ? 'You stay private until someone you walk with already knows you.'
            : 'You may appear in opt-in People attending on events you join. Not a map pin.'),
          h('label', null, 'Display name', h('input', { value: name, onChange: (e) => setName(e.target.value) })),
          h('label', null, '@handle',
            h('input', {
              value: handle,
              autoCapitalize: 'none',
              autoCorrect: 'off',
              spellCheck: false,
              placeholder: 'your_name',
              onChange: (e) => setHandle(e.target.value.replace(/\s+/g, '').toLowerCase()),
            }),
            h('small', null, handleHint)),
          h('label', null, 'About you', h('textarea', { maxLength: 160, value: about, onChange: (e) => setAbout(e.target.value) }), h('small', null, about.length + '/160')),
          h('label', null, 'Home area', h('input', { value: home, onChange: (e) => setHome(e.target.value) })),
          h('label', null, 'Instagram', h('input', { value: ig, onChange: (e) => setIg(e.target.value) })),
          h('label', null, 'Website', h('input', { placeholder: 'Your site, if you have one', value: site, onChange: (e) => setSite(e.target.value) })),
          h('label', null, 'WhatsApp', h('input', { value: wa, onChange: (e) => setWa(e.target.value) })),
          h(IntroVideoField, { app, toast: app.toast }),
          h('button', {
            type: 'button', className: 'cn-primary cs-plate', style: { '--acc': '#f2bd22' },
            onClick: () => onSave({
              name: name.trim(), bio: about, handle: handle.trim().replace(/^@/, ''),
              homeArea: home, website: site, instagram: ig, whatsapp: wa, seenBy: seen, profilePhoto: photo,
            }),
          }, 'Save'))));
  }

  function MomentsPanel({ app, onClose, onChanged }) {
    const me = app.realUser && app.realUser.id;
    const toast = app.toast || (() => {});
    return h('div', { className: 'cn-overlay', role: 'dialog', 'aria-label': 'Share a note' },
      h('div', { className: 'cn-modal cn-glass', style: { maxWidth: '28rem' } },
        h('div', { className: 'cn-row' },
          h('h2', null, 'Share a little of your day'),
          h('button', { type: 'button', className: 'cn-round', 'aria-label': 'Close', onClick: onClose }, '×')),
        h('p', { className: 'pe-lede' }, 'A short note on your public profile. It clears itself after a day.'),
        window.MomentsBox
          ? h(window.MomentsBox, {
            sb: window.CC_SUPABASE, me, toast,
            onChanged: () => { if (onChanged) onChanged(); },
          })
          : h('p', null, 'Moments are not available right now.'),
        h('button', { type: 'button', className: 'cn-text', onClick: onClose }, 'Done')));
  }

  function IntroVideoField({ app, toast }) {
    const meta = app.myProfileMeta || {};
    const url = meta.profileVideoUrl || '';
    const inputRef = useRef(null);
    const [busy, setBusy] = useState(false);
    const onPick = async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file || !window.uploadImage) return;
      setBusy(true);
      try {
        const next = await window.uploadImage(file, { scope: 'profile-video' });
        if (app.updateProfileVideo) app.updateProfileVideo(next);
        if (toast) toast('Intro video updated', 'green');
      } catch (err) {
        if (toast) toast((err && err.message) || 'Could not upload that video.', 'red');
      } finally {
        setBusy(false);
      }
    };
    const onClear = async () => {
      if (!app.clearProfileVideo || busy) return;
      setBusy(true);
      try {
        await app.clearProfileVideo();
        if (toast) toast('Intro video removed', 'gold');
      } catch (err) {
        if (toast) toast((err && err.message) || 'Could not remove that video.', 'red');
      } finally {
        setBusy(false);
      }
    };
    return h('div', { className: 'pe-video', 'data-me': 'intro-video' },
      h('p', { className: 'pe-h' }, 'Intro video'),
      h('p', { className: 'pe-lede' }, 'About a minute on Me and your public @handle page. Same people who can see your profile can see it.'),
      url && window.UI && window.UI.safeUrl(url)
        ? h('video', { src: window.UI.safeUrl(url), controls: true, playsInline: true, className: 'pe-video-el', style: { width: '100%', maxHeight: '14rem', borderRadius: '0.75rem', background: '#111' } })
        : h('p', { className: 'pe-lede' }, 'No intro video yet.'),
      h('input', {
        ref: inputRef, type: 'file', accept: 'video/mp4,video/webm,video/quicktime',
        style: { position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' },
        'aria-hidden': 'true', tabIndex: -1, onChange: onPick,
      }),
      h('div', { className: 'cn-actions', style: { marginTop: '0.5rem' } },
        h('button', {
          type: 'button', className: 'cn-primary', disabled: busy,
          onClick: () => inputRef.current && inputRef.current.click(),
        }, busy ? 'Working…' : (url ? 'Replace video' : 'Add video')),
        url ? h('button', { type: 'button', className: 'cn-text', disabled: busy, onClick: onClear }, 'Remove') : null));
  }

  function CalendarPanel({ events, onClose, onExplore }) {
    const now = new Date();
    const label = jhb(now, { month: 'long', year: 'numeric' });
    const months = agendaGroups(events);
    return h('div', { className: 'cn-overlay', role: 'dialog', 'aria-label': 'Calendar' },
      h('div', { className: 'cn-modal cn-glass' },
        h('div', { className: 'cn-row' }, h('h2', null, 'Your calendar'), h('button', { type: 'button', className: 'cn-round', 'aria-label': 'Close', onClick: onClose }, '×')),
        h('p', null, label + ' · SAST'),
        months.map((g) => h('div', { key: g.label, className: 'agenda-month' + (g.current ? ' current' : '') },
          h('span', null, g.label),
          h('div', null, g.items.length ? g.items.map((item) => h('div', { key: item.day + item.title }, h('b', null, item.day), h('p', null, item.title), item.meta ? h('small', null, item.meta) : null)) : h('p', null, 'Nothing on the agenda yet.')))),
        h('button', { type: 'button', className: 'cn-primary', onClick: onExplore }, 'Explore Connect ↗')));
  }

  const NOTIF_ROWS = [
    ['announcements', 'When a conversation is waiting', ''],
    ['friends_activity', 'Friend activity', 'When people you walk with consider an event'],
    ['event_reminders', 'Events near you', 'A gentle note, never a flood'],
    ['contributor_updates', 'Broadcasts & updates', 'New events and news from Contributors you follow, and updates from places & events you follow'],
    ['weekly_digest', 'Weekly guide', 'One summary each Monday'],
  ];

  // One-hand mode (INNOV-02, founder 2026-11-28) lives in map-one-hand.jsx; a test that loads this file alone has no map.
  const OFF_HAND = { on: false, hand: 'right' };
  const useOneHand = (window.MapOneHand && window.MapOneHand.usePref) || (() => OFF_HAND);
  const setOneHand = (p) => { if (window.MapOneHand) window.MapOneHand.setPref(p); };
  // The quiet cards (INNOV-03/04, connect-quiet.jsx): the weekly card ON and "starting soon" OFF by default.
  const QUIET_DEFAULT = { weekly: true, soon: false };
  const useQuiet = (window.ConnectQuiet && window.ConnectQuiet.usePref) || (() => QUIET_DEFAULT);
  const setQuiet = (p) => { if (window.ConnectQuiet) window.ConnectQuiet.setPref(p); };

  // The nearby distance (map-v2-nearby.jsx): what counts as near you on the map's Explore rows. 50 km by default.
  const NEAR = () => window.MapV2Nearby || null;
  const useNearKm = () => (NEAR() && NEAR().useRadiusKm ? NEAR().useRadiusKm() : 50);
  // Where the person is, as the map last found it (map-v2-explore.jsx keeps it for the visit); null until they share it.
  const whereYouAre = () => {
    const x = window.MapV2Explore;
    const v = x && x.lastView ? x.lastView() : null;
    return v && v.user ? v.user : null;
  };

  function Settings({ app, onBack }) {
    const [pref, setPref] = useState(themeNow());
    const oneHand = useOneHand();
    const nearKm = useNearKm();
    const quiet = useQuiet();
    const [connectPref, setConnectPref] = window.ContactConnect.usePrefs();
    const [local, setLocal] = useState({});
    const [detail, setDetail] = useState('');
    const [visibility, setVisibility] = useState(
      (app.myProfileMeta && app.myProfileMeta.discoverable) ? 'Opt in to People attending' : 'Private for now',
    );
    const [who, setWho] = useState('Friends only');
    const meta = app.myProfileMeta;
    useEffect(() => {
      const sync = () => setPref(themeNow());
      window.addEventListener('cc-map-theme', sync);
      return () => window.removeEventListener('cc-map-theme', sync);
    }, []);
    useEffect(() => {
      setVisibility((meta && meta.discoverable) ? 'Opt in to People attending' : 'Private for now');
    }, [meta]);
    const choose = (p) => {
      if (window.MapV2 && window.MapV2.setThemePref) window.MapV2.setThemePref(p);
      setPref(p);
    };
    const on = (key) => {
      if (meta && meta.notificationPrefs && key in meta.notificationPrefs) return meta.notificationPrefs[key] !== false;
      if (key in local) return local[key] !== false;
      return key !== 'event_reminders';
    };
    const flip = (key) => {
      const next = !on(key);
      setLocal((t) => Object.assign({}, t, { [key]: next }));
      if (app.saveNotificationPref) app.saveNotificationPref(key, next);
    };
    const help = pref === 'Dark' ? 'Always dark on this device' : pref === 'Light' ? 'Always light on this device' : 'Follows your device · ' + (resolved() === 'dark' ? 'Dark' : 'Light');
    // Match profiles.discoverable DEFAULT false — missing meta is private, not public.
    const discoverable = !!(meta && meta.discoverable);
    if (detail === 'Cover and profile photo') {
      const MediaPicker = window.UI && window.UI.MediaPicker;
      const photo = (app.user && app.user.profilePhoto) || '';
      const cover = (app.user && app.user.coverPhoto) || '';
      return h('div', { className: 'ps-detail' },
        h('button', { type: 'button', className: 'cn-text', onClick: () => setDetail('') }, '← Settings'),
        h('h2', null, 'Cover and profile photo'),
        MediaPicker
          ? h('div', { className: 'pe-photo-picker' },
            h('p', { className: 'pe-h' }, 'Cover photo'),
            h(MediaPicker, {
              value: cover,
              onChange: (url) => { if (url && app.updateCover) app.updateCover(url); },
              aspect: '16/6', label: 'cover', scope: 'cover',
            }),
            h('p', { className: 'pe-h' }, 'Profile photo'),
            h(MediaPicker, {
              value: photo,
              onChange: (url) => { if (url && app.updateAvatar) app.updateAvatar(url); },
              aspect: '1/1', label: 'photo', scope: 'avatar',
            }),
            h('p', { className: 'ps-note' }, 'Uploads save immediately. On Me, tap the cover or your photo to change them.'))
          : h('p', null, 'Open Me and tap your cover or profile photo to change them.'));
    }
    if (detail) {
      const options = detail === 'Who can message me'
        ? ['Friends only', 'No one for now', 'Everyone in Connect']
        : ['Opt in to People attending', 'Private for now'];
      const cur = detail === 'Who can message me' ? who : visibility;
      return h('div', { className: 'ps-detail' },
        h('button', { type: 'button', className: 'cn-text', onClick: () => setDetail('') }, '← Settings'),
        h('h2', null, detail),
        detail === 'Who sees your profile'
          ? h('p', { className: 'ps-note' }, 'This controls whether you can appear in opt-in People attending on events — not a pin on the map.')
          : null,
        options.map((o) => h('button', {
          key: o, type: 'button', className: 'ps-option ps-row' + (cur === o ? ' on' : ''),
          onClick: () => {
            if (detail === 'Who can message me') setWho(o);
            else {
              setVisibility(o);
              if (app.setDiscoverable) app.setDiscoverable(o === 'Opt in to People attending');
            }
          },
        }, h('b', null, o), h('span', { className: 'ps-radio' }))));
    }
    const savedPlaces = (app.places || []).filter((p) => app.savedPlaces && app.savedPlaces.has && app.savedPlaces.has(p.id)).map((p) => ({ id: p.id, name: p.name, kind: 'place', page: 'place', address: p.address, category: p.category }));
    const savedPeople = (app.contributors || []).filter((c) => app.savedContributors && app.savedContributors.has && app.savedContributors.has(c.id)).map((c) => ({ id: c.id, name: c.name, kind: 'contributor', page: 'profile', address: c.location, category: c.category }));
    const saved = savedPlaces.concat(savedPeople);
    const legalHref = (path) => (window.ConnectedAccountsCard && window.ConnectedAccountsCard.legalHref ? window.ConnectedAccountsCard.legalHref(path) : path);
    const row = (title, sub, control) => h('div', { className: 'ps-row cn-glass' }, h('span', null, h('b', null, title), sub ? h('small', null, sub) : null), control);
    const CC = window.MapV2Strings.sheet.cc;
    const applyLabel = (window.WORLD && window.WORLD.t && window.WORLD.t('screen.apply.invite')) || 'Apply to become a Contributor';
    return h('div', { className: 'ps-settings' },
      app.isPendingApplicant ? h('section', { className: 'ps-section' },
        h('h2', null, 'Become a Contributor'),
        h('p', null, 'Your Contributor application is being reviewed'),
        h('p', null, 'It goes live once an admin approves it.'),
        h('button', { type: 'button', className: 'cn-text', onClick: () => app.go('dashboard') }, 'Open my application')) : null,
      !app.isPendingApplicant && app.contributorStatus === 'rejected' ? h('section', { className: 'ps-section' },
        h('p', null, "Your last application wasn't approved this time. The reason is in your notifications and email."),
        h('button', { type: 'button', className: 'cn-primary', onClick: () => app.go('apply') }, 'Apply again')) : null,
      !app.isContributor && !app.isPendingApplicant && app.contributorStatus !== 'rejected' ? h('section', { className: 'ps-section' },
        h('button', { type: 'button', className: 'cn-primary', onClick: () => app.go('apply') }, applyLabel)) : null,
      // One person can run several (migration 229). Each one waits for an admin, like the first.
      app.isContributor ? h('section', { className: 'ps-section' },
        h('button', { type: 'button', className: 'cn-text', 'data-setting': 'another-listing', onClick: () => app.go('apply') }, 'Add another listing')) : null,
      h('section', { className: 'ps-section' }, h('h2', null, 'Account'),
        h('button', { type: 'button', className: 'ps-row cn-glass', onClick: () => setDetail('Cover and profile photo') },
          h('span', null, h('b', null, 'Cover and profile photo'), h('small', null, 'Tap the cover or photo on Me, or change them here.'))),
        // Connected accounts live on the listing: this row opens them in the Contributor portal (Social).
        app.isContributor ? h('button', {
          type: 'button', className: 'ps-row cn-glass', 'data-setting': 'connected-accounts',
          onClick: () => {
            app.go('dashboard', { tab: 'accounts' });
          },
        }, h('span', null, h('b', null, 'Connected accounts'), h('small', null, 'Show your latest videos, livestreams and posts from YouTube, Facebook, Instagram and TikTok on your listing.'))) : null),
      h('section', { className: 'ps-section' }, h('h2', null, 'Notifications'),
        NOTIF_ROWS.map((r) => row(r[1], r[2], h(Switch, { on: on(r[0]), label: r[1], onClick: () => flip(r[0]) })))),
      h('section', { className: 'ps-section', 'data-setting': 'connect-default' }, h('h2', null, CC.settingsTitle),
        h('p', { className: 'ps-note' }, CC.settingsSub),
        row(CC.askEach, CC.askEachDesc, h(Switch, { on: connectPref.ask, label: CC.askEach, onClick: () => setConnectPref({ ask: !connectPref.ask }) })),
        row(CC.defNotify, '', h(Switch, { on: connectPref.notify, label: CC.defNotify, onClick: () => setConnectPref({ notify: !connectPref.notify }) })),
        row(CC.defCalendar, '', h(Switch, { on: connectPref.calendar, label: CC.defCalendar, onClick: () => setConnectPref({ calendar: !connectPref.calendar }) })),
        row(CC.defReminder, '', h('select', { 'data-setting': 'connect-reminder', 'aria-label': CC.defReminder, value: connectPref.reminder, onChange: (e) => setConnectPref({ reminder: e.target.value }) },
          window.ContactConnect.REMINDERS.map((r) => h('option', { key: r, value: r }, CC.reminders[r]))))),
      h('section', { className: 'ps-section' }, h('h2', null, 'Privacy'),
        row(
          'People attending',
          discoverable
            ? 'On: you may appear on events you join (first name + photo). Not a map pin.'
            : 'Off: you stay private on event attendee lists.',
          h(Switch, {
            on: discoverable,
            label: 'People attending',
            onClick: () => app.setDiscoverable && app.setDiscoverable(!discoverable),
          }),
        ),
        h('div', { 'data-setting': 'share-considering', className: 'ps-row cn-glass' },
          h('span', null,
            h('b', null, (window.CCConvince && window.CCConvince.COPY && window.CCConvince.COPY.shareLabel) || 'Friends see what I’m attending'),
            h('small', null, (window.CCConvince && window.CCConvince.COPY && window.CCConvince.COPY.shareDesc) || 'Only people you walk with')),
          h(Switch, { on: on('share_considering'), label: 'Friends can see what I’m considering', onClick: () => flip('share_considering') })),
        h('button', { type: 'button', className: 'ps-row cn-glass', onClick: () => setDetail('Who sees your profile') },
          h('span', null, h('b', null, 'Who sees your profile'), h('small', null, discoverable ? 'Opt in to People attending' : 'Private for now'))),
        h('button', { type: 'button', className: 'ps-row cn-glass', onClick: () => setDetail('Who can message me') }, h('span', null, h('b', null, 'Who can message me'), h('small', null, who))),
        // The plain legal pages (static HTML beside the app, so they open without it).
        h('a', { className: 'ps-row cn-glass', 'data-setting': 'legal', href: legalHref('/privacy') },
          h('span', null, h('b', null, 'Privacy policy'), h('small', null, 'What we keep, why, and how to have it deleted.'))),
        h('a', { className: 'ps-row cn-glass', 'data-setting': 'legal', href: legalHref('/terms') },
          h('span', null, h('b', null, 'Terms of use')))),
      h('section', { className: 'ps-section' }, h('h2', null, 'Saved places'),
        h('p', null, 'Only you can see this list. A listing is never told you saved it.'),
        saved.length ? h('div', { className: 'ps-list cn-glass' }, saved.slice().sort((a, b) => String(a.name).localeCompare(String(b.name))).map((p) => h('div', { key: p.kind + p.id, className: 'ps-row ps-saved', 'data-saved': 'row' },
          h('button', { type: 'button', 'data-saved': 'open', onClick: () => app.go(p.page, { id: p.id }) },
            h('i', { style: { background: (window.ConnectChrome && window.ConnectChrome.groupHex && window.ConnectChrome.groupHex(p.category)) || '#687d20' } }),
            h('span', null, h('b', { 'data-saved': 'name' }, p.name), p.address ? h('small', null, p.address) : null)),
          h('button', { type: 'button', 'data-saved': 'remove', 'aria-label': 'Remove ' + p.name + ' from your saved list', onClick: () => app.toggleSave && app.toggleSave(p.kind, p.id, p.name) }, '×'))))
          : h('p', { 'data-saved': 'empty' }, 'Nothing saved yet.')),
      window.MapOneHand || window.ConnectQuiet || NEAR() ? h('section', { className: 'ps-section', 'data-setting': 'map' }, h('h2', null, 'Map'),
        NEAR() && NEAR().setRadiusKm ? row('Nearby distance', 'Places, events and Contributors count as nearby within this distance of where you are. Kept on this device.',
          h('select', {
            'data-setting': 'nearby-km', 'aria-label': 'Nearby distance', value: String(nearKm),
            onChange: (e) => NEAR().setRadiusKm(Number(e.target.value)),
          }, (NEAR().RADIUS_CHOICES || [50]).map((km) => h('option', { key: km, value: String(km) }, km + ' km')))) : null,
        window.ConnectQuiet ? row('Weekly card on the map', 'Once a week: what is on near you. It folds away by itself.',
          h(Switch, { on: quiet.weekly, label: 'Weekly card on the map', onClick: () => setQuiet({ weekly: !quiet.weekly }) })) : null,
        window.ConnectQuiet ? row('Events starting soon', 'An event near you starting in the next half hour. Uses only a location you already shared on the map, or the city you are looking at.',
          h(Switch, { on: quiet.soon, label: 'Events starting soon', onClick: () => setQuiet({ soon: !quiet.soon }) })) : null,
        window.MapOneHand ? row('One-hand mode', 'A pad and a zoom slider on your thumb’s side. Kept on this device.',
          h(Switch, { on: oneHand.on, label: 'One-hand mode', onClick: () => setOneHand({ on: !oneHand.on }) })) : null,
        window.MapOneHand && oneHand.on ? h('div', { className: 'ps-row cn-glass' },
          h('span', null, h('b', null, 'Hand'), h('small', null, 'Which side the pad sits on')),
          h('div', { className: 'ps-choice', role: 'radiogroup', 'aria-label': 'Hand' },
            [['left', 'Left'], ['right', 'Right']].map(([k, word]) => h('button', {
              key: k, type: 'button', role: 'radio', 'aria-checked': oneHand.hand === k, className: oneHand.hand === k ? 'on' : '',
              onClick: () => setOneHand({ hand: k }),
            }, word)))) : null) : null,
      h('section', { className: 'ps-section ps-appearance' }, h('h2', null, 'Appearance'),
        h('div', { className: 'ps-row cn-glass' },
          h('span', null, h('b', null, 'Theme'), h('small', null, help)),
          h('div', { className: 'ps-choice', role: 'radiogroup', 'aria-label': 'Theme' },
            ['System', 'Light', 'Dark'].map((p) => h('button', { key: p, type: 'button', role: 'radio', 'aria-checked': pref === p, className: pref === p ? 'on' : '', onClick: () => choose(p) }, p))))),
      app.isAdmin ? h('section', { className: 'ps-section' }, h('h2', null, 'Administration'),
        h('button', { type: 'button', className: 'ps-row cn-glass', onClick: () => app.go('admin') },
          h('span', null, h('b', null, 'Admin dashboard'), h('small', null, 'Applications, membership, moderation, insights and audit log')))) : null,
      // the two quiet links share a row with room between them (they ran together as "Sign OutBack to Me")
      h('div', { className: 'ps-foot' },
        app.authed
          ? (app.signOut ? h('button', { type: 'button', className: 'cn-text', onClick: () => app.signOut() }, 'Sign Out') : null)
          : (app.showSignIn ? h('button', { type: 'button', className: 'cn-text', onClick: () => app.showSignIn() }, 'Sign in') : null),
        h('button', { type: 'button', className: 'cn-text', onClick: onBack }, 'Back to Me')));
  }

  function Messages({ app, onBack }) {
    const threads = app.conversations || [];
    const [openId, setOpenId] = useState(null);
    const [note, setNote] = useState('');
    const open = threads.find((t) => t.id === openId) || null;
    if (open) {
      return h('div', { className: 'ps-conversation cn-glass' },
        h('div', { className: 'ps-convo-head' },
          h('button', { type: 'button', className: 'cn-text', onClick: () => setOpenId(null) }, 'Back to conversations'),
          h('span', null, h('b', null, open.participantName || 'Conversation'), h('small', null, open.lastTime || ''))),
        h('div', { className: 'ps-bubbles' },
          (open.messages || []).length ? open.messages.map((m) => h('div', { key: m.id, className: 'ps-bubble ' + (m.from === 'me' ? 'mine' : 'theirs') }, h('p', null, m.text || ''), m.time ? h('small', null, m.time) : null))
            : h('p', { className: 'ps-opening' }, 'A conversation can begin with a simple hello.')),
        h('form', { className: 'ps-compose', onSubmit: (e) => { e.preventDefault(); if (!note.trim()) return; if (app.sendMessage) app.sendMessage(open.id, note.trim()); setNote(''); } },
          h('input', { 'aria-label': 'Write a message', placeholder: 'Write a little note…', value: note, onChange: (e) => setNote(e.target.value) }),
          h('button', { type: 'submit', className: 'ps-send', 'aria-label': 'Send' }, 'Send')));
    }
    return h('div', { className: 'ps-messages' },
      threads.length ? h('div', { className: 'ps-list cn-glass' }, threads.map((t) => h('button', {
        key: t.id, type: 'button', className: 'ps-thread' + (t.unread ? ' unread' : ''),
        onClick: () => { setOpenId(t.id); if (app.openConversation) app.openConversation(t.id); },
      },
      h('span', { className: 'ps-avatar' }, t.participantPhoto ? h('img', { src: t.participantPhoto, alt: '' }) : h('span', { className: 'ps-initials' }, initials(t.participantName))),
      h('span', { className: 'ps-thread-copy' }, h('b', null, t.participantName || 'Conversation'), h('small', null, t.lastMessage || '')),
      h('span', { className: 'ps-thread-meta' }, t.lastTime ? h('small', null, t.lastTime) : null, t.unread ? h('i') : null))))
        : h('p', { className: 'ps-opening' }, 'A conversation can begin with a simple hello.'),
      h('button', { type: 'button', className: 'cn-text', onClick: onBack }, 'Back to Me'));
  }

  function personRow(person, followed, app) {
    return h('div', { key: person.id, className: 'ps-person' },
      h('span', { className: 'ps-avatar' }, person.profilePhoto ? h('img', { src: person.profilePhoto, alt: '' }) : h('span', { className: 'ps-initials' }, initials(person.name))),
      h('span', { className: 'ps-thread-copy' }, h('b', null, person.name), person.location ? h('small', null, person.location) : null),
      h('div', { className: 'cn-actions ps-actions' },
        h('button', { type: 'button', onClick: () => app.startConversationWith && app.startConversationWith(person.name, person.profilePhoto, true, person.id) }, 'Message'),
        h('button', { type: 'button', className: 'lead' + (followed ? ' on' : ''), onClick: () => app.toggleFollow && app.toggleFollow(person.id, person.name) }, followed ? 'Following' : 'Follow')));
  }

  function Friends({ app, onBack }) {
    const followed = app.followedOrgs || new Set();
    const contributors = (app.contributors || []).filter((c) => c && c.name && c.id);
    const following = contributors.filter((c) => followed.has && followed.has(c.id));
    // Contributors nearby keep to the nearby distance (Settings > Map), measured from where the map last found you.
    // With no location known nothing is measured and the list is as before (the same rule as the map's Explore rows).
    const nearKm = useNearKm();
    const here = whereYouAre();
    const unfollowed = contributors.filter((c) => !(followed.has && followed.has(c.id)));
    const nearby = NEAR() && NEAR().nearbyPeople ? NEAR().nearbyPeople(here, unfollowed, nearKm, 8) : unfollowed.slice(0, 8);
    const saved = (app.places || []).filter((p) => app.savedPlaces && app.savedPlaces.has && app.savedPlaces.has(p.id));
    // Mutual citizen friends (list_my_friends). Never label followed Contributors as friends.
    const friends = Array.isArray(app.citizenFriends) ? app.citizenFriends : [];
    const friendRows = friends.map((p) => h('div', { key: p.id, className: 'ps-row' },
      h('i', { style: { backgroundImage: p.profilePhoto ? 'url(' + p.profilePhoto + ')' : undefined, backgroundSize: 'cover', backgroundPosition: 'center' } }),
      h('span', null,
        h('b', null, p.name),
        p.handle ? h('small', null, '@' + p.handle) : null),
      h('div', { className: 'ps-actions' },
        p.handle && app.go ? h('button', { type: 'button', onClick: () => app.go('profile', { handle: p.handle }) }, 'Profile') : null,
        h('button', { type: 'button', className: 'lead', onClick: () => app.startConversationWith && app.startConversationWith(p.name, p.profilePhoto, false, p.id) }, 'Message'))));
    const block = (title, rows, empty) => h('section', { className: 'ps-section' },
      h('h2', null, title),
      rows.length ? h('div', { className: 'ps-list cn-glass' }, rows) : h('p', { className: 'ps-note' }, empty));
    return h('div', { className: 'ps-friends' },
      block(
        'People you walk with',
        friendRows,
        'Mutual friends appear here when you and another citizen both follow each other. Discover people through events you both join.',
      ),
      block('Contributors you follow', following.map((p) => personRow(p, true, app)), 'You are not following a Contributor yet.'),
      block('Contributors nearby', nearby.map((p) => personRow(p, false, app)),
        here && NEAR() && NEAR().nearbyPeople ? 'No one new within ' + nearKm + ' km of you yet.' : 'No one new nearby yet.'),
      block('Saved for later', saved.map((p) => h('div', { key: p.id, className: 'ps-row ps-saved' },
        h('i', { style: { background: '#687d20' } }),
        h('span', null, h('b', null, p.name)))), 'Nothing saved yet.'),
      h('button', { type: 'button', className: 'cn-text', onClick: onBack }, 'Back to Me'));
  }

  function Space({ start, app, onBack }) {
    const [seg, setSeg] = useState(start || 'Messages');
    useEffect(() => { setSeg(start || 'Messages'); }, [start]);
    return h('div', { className: 'cn-page personal-space' },
      h('div', { className: 'ps-head' },
        h('div', null, h('small', null, 'Your corner of Connect'), h('h1', null, 'Your space')),
        h('button', { type: 'button', className: 'cn-text', onClick: onBack }, 'Back to Me')),
      h('div', { className: 'ps-seg cn-glass', role: 'tablist', 'aria-label': 'Your space' },
        ['Messages', 'Friends', 'Settings'].map((s) => h('button', { key: s, type: 'button', className: seg === s ? 'on' : '', onClick: () => setSeg(s) }, s))),
      seg === 'Friends' ? h(Friends, { app, onBack }) : seg === 'Settings' ? h(Settings, { app, onBack }) : h(Messages, { app, onBack }));
  }

  function ContributorSide({ app, listing }) {
    const [edit, setEdit] = useState(true);
    const [about, setAbout] = useState((listing && (listing.bio || listing.about)) || '');
    const [name, setName] = useState(listing ? listing.name : '');
    const events = app.ownEvents || [];
    const gallery = (listing && listing.gallery) || [];
    return h('div', { className: 'me-c', style: listing && listing.category ? { '--category': (window.ConnectChrome && window.ConnectChrome.groupHex && window.ConnectChrome.groupHex(listing.category)) || '#7040b5' } : null },
      h('div', { className: 'mc-bar' },
        h('small', null, edit ? 'Editing what people see on Connect' : 'Exactly as Citizens see it'),
        h('div', { className: 'mc-toggle cn-glass' },
          h('button', { type: 'button', className: edit ? 'on' : '', onClick: () => setEdit(true) }, 'Edit'),
          h('button', { type: 'button', className: edit ? '' : 'on', onClick: () => setEdit(false) }, 'Preview'))),
      listing && listing.verified ? h('span', { className: 'cs-status' }, 'Verified contributor') : null,
      h('div', { className: 'mc-columns' },
        h('div', { className: 'mc-left' },
          h('section', { className: 'mc-sec cn-glass' },
            h('label', { className: 'ev-f' }, 'Listing name', edit ? h('input', { value: name, onChange: (e) => setName(e.target.value) }) : h('p', null, name || 'Your listing')),
            h('label', { className: 'ev-f' }, 'About', edit ? h('textarea', { value: about, onChange: (e) => setAbout(e.target.value) }) : h('p', null, about))),
          h('section', { className: 'mc-sec cn-glass' },
            h('div', { className: 'mc-sec-head' }, h('h2', null, 'Gallery', h('small', null, 'Change logo'))),
            gallery.length ? h('div', { className: 'mc-gallery sm' }, gallery.map((src, n) => h('span', { key: n, className: 'mc-thumb' }, h('img', { src, alt: '' }))))
              : h('p', { className: 'mc-empty' }, 'Let’s add a few photos, so people can picture being there.')),
          h('section', { className: 'mc-sec cn-glass' },
            h('h2', null, 'Your events'),
            events.length ? h('div', { className: 'mc-evlist' }, events.slice(0, 6).map((e) => h('div', { key: e.id, className: 'mc-ev' }, h('i'), h('span', null, h('b', null, e.title), h('small', null, [e.date, e.time].filter(Boolean).join(' · ')))))) : h('p', { className: 'mc-empty' }, '＋ New event'),
            edit ? h('p', { className: 'mc-empty' }, 'Drafts stay private until you schedule them.') : null))),
      h('div', { className: 'mc-dash cn-glass' },
        h('div', null,
          h('b', null, 'Calendar · places · team · submissions · insights · inbox · collaborations'),
          h('small', null, 'Open the listing home for the full tools.')),
        h('button', { type: 'button', className: 'cn-primary', onClick: () => app.go('dashboard') }, 'Open full dashboard →')));
  }

  function AdminSide({ app }) {
    const [edit, setEdit] = useState(false);
    const waiting = (app.applications || []).filter((a) => a.status === 'pending').length;
    const openReports = (app.reports || []).length;
    return h('div', { className: 'me-a' },
      h('div', { className: 'ma-hero cn-glass' },
        h('span', { className: 'ma-ring' }, h(Glyph, { name: 'shield' })),
        h('div', null,
          h('span', { className: 'cn-eyebrow' }, 'Connect · Admin'),
          h('h1', null, 'A calm look at the platform.'),
          h('p', null, edit ? 'Editing what Citizens and contributors see from the team' : 'Exactly as Citizens see it'))),
      h('div', { className: 'mc-toggle cn-glass' },
        h('button', { type: 'button', className: edit ? 'on' : '', onClick: () => setEdit(true) }, 'Edit'),
        h('button', { type: 'button', className: edit ? '' : 'on', onClick: () => setEdit(false) }, 'Preview')),
      h('section', { className: 'mc-sec cn-glass' },
        h('h2', null, 'How you appear as an admin'),
        h('div', { className: 'ma-me' },
          h('span', { className: 'ma-mark' }, initials((app.user && app.user.name) || 'Admin')),
          h('span', null, h('b', null, 'Signature'), h('small', null, 'Signs replies, notices and moderation notes')))),
      h('section', { className: 'mc-sec cn-glass' },
        h('button', { type: 'button', className: 'ma-row', onClick: () => app.go('admin') },
          h('span', null, h('b', null, 'Waiting for a person'), h('small', null, 'Review →')),
          h('span', null, String(waiting))),
        h('button', { type: 'button', className: 'ma-row', onClick: () => app.go('admin') },
          h('span', null, h('b', null, 'Open reports')),
          h('span', null, String(openReports)))),
      h('section', { className: 'mc-sec cn-glass' },
        h('h2', null, 'Platform notice'),
        h('p', null, 'No notice is showing.'),
        h('small', null, 'Show a notice on Central and Connect'),
        h('small', { className: 'ma-sub' }, 'One calm line, never urgent · From the Citizens team')),
      h('section', { className: 'mc-sec cn-glass' },
        h('h2', null, 'Featured on Central'),
        h('p', null, 'Pick up to three listings for this week.')),
      h('section', { className: 'mc-sec cn-glass' },
        h('h2', null, 'Platform pulse'),
        h('p', null, 'Citizens active each day'),
        h('h2', null, 'Membership this week'),
        h('h2', null, 'Messages to the Citizens team'),
        h('h2', null, 'Team calendar')),
      h('button', { type: 'button', className: 'cn-primary', onClick: () => app.go('admin') }, 'Open admin dashboard →'));
  }

  function Page({ space }) {
    const app = window.useApp();
    const listing = (app.myContributor && app.myContributor.id && app.myContributor.name) ? app.myContributor
      : (app.contributors || []).find((c) => c.id && app.user && (c.id === app.user.id || c.slug === app.user.slug)) || null;
    const sides = [['me', 'Me']];
    if (listing) sides.push(['contributor', listing.name]);
    if (app.isAdmin) sides.push(['admin', 'Admin']);
    const [side, setSide] = useState('me');
    const [panel, setPanel] = useState(space || '');
    const [edit, setEdit] = useState(false);
    const [statusOpen, setStatusOpen] = useState(false);
    const [statusLabel, setStatusLabel] = useState('');
    const [vibe, setVibe] = useState(() => { try { return sessionStorage.getItem('cc_me_vibe') || ''; } catch (e) { return ''; } });
    const [draft, setDraft] = useState(null);
    useEffect(() => { try { sessionStorage.setItem('cc_me_vibe', vibe); } catch (e) { /* private mode */ } }, [vibe]);
    const refreshMomentsLabel = () => {
      const sb = window.CC_SUPABASE;
      const me = app.realUser && app.realUser.id;
      if (!sb || !me || !window.CCMoments) { setStatusLabel(''); return; }
      window.CCMoments.listMine(sb, me)
        .then((rows) => {
          const live = window.CCMoments.live(rows, Date.now());
          setStatusLabel(live[0] ? String(live[0].body).slice(0, 80) : '');
        })
        .catch(() => setStatusLabel(''));
    };
    useEffect(() => { refreshMomentsLabel(); }, [app.realUser && app.realUser.id]);
    const shown = Object.assign({}, app.user || {}, draft || {});
    const mine = []
      .concat(app.ownEvents || [])
      .concat((app.events || []).filter((e) => app.connected && app.connected.has && app.connected.has(e.id)));
    if (panel === 'Calendar') {
      return h('div', { className: 'connect-scroll', 'data-screen': 'profile' },
        h(CalendarPanel, { events: mine, onClose: () => setPanel(''), onExplore: () => app.go('explore') }));
    }
    if (panel) {
      return h('div', { className: 'connect-scroll', 'data-screen': panel === 'Settings' ? 'settings' : 'profile' },
        h(Space, { start: panel, app, onBack: () => setPanel('') }));
    }
    return h('div', { className: 'connect-scroll', 'data-screen': 'profile' },
      h('div', { className: 'cn-page me-page' + (side === 'admin' ? ' me-a' : side === 'contributor' ? ' me-c' : '') },
        h(RoleSwitch, { sides, side, onSide: setSide }),
        side === 'admin' ? h(AdminSide, { app })
          : side === 'contributor' ? h(ContributorSide, { app, listing })
          : h(Personal, {
            app, listing, shown, onSpace: setPanel, onEdit: () => setEdit(true), onStatus: () => setStatusOpen(true),
            onExplore: () => app.go('explore'), onContrib: () => setSide('contributor'), vibe, setVibe, statusLabel,
          }),
        edit ? h(Editor, {
          app, shown, onClose: () => setEdit(false),
          onSave: (fields) => {
            setDraft(fields);
            if (app.saveProfile) app.saveProfile({ name: fields.name, bio: fields.bio, handle: fields.handle });
            if (app.setDiscoverable) app.setDiscoverable(fields.seenBy === 'Everyone');
            setEdit(false);
          },
        }) : null,
        statusOpen ? h(MomentsPanel, {
          app,
          onClose: () => { setStatusOpen(false); refreshMomentsLabel(); },
          onChanged: refreshMomentsLabel,
        }) : null));
  }

  window.ConnectMe = { Page, MonthCalendar, eventDays, dayKey: sastKey, say: jhb };
})();
