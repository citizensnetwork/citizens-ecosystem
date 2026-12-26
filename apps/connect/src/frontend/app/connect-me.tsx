// Me: the page, the person's own picture and name, the editor behind "Change", the month calendar and the one way to a listing.
// Who the person is here as, and the box they share from, are me-identity.tsx: chosen as an organisation, Me is that organisation's
// corner; as themself everything under the box is me-person.tsx, and their settings are me-settings.tsx.
// Intro video (~60s) lives on profiles.profile_video_url (mig 208); home area and links in person_details (mig 230).
const h = React.createElement;
const { useState, useEffect, useRef } = React;

const W = () => window.MapV2Strings.portal.door;
function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0] || 'C')[0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
}
function jhb(date, opt) {
  return new Intl.DateTimeFormat('en-GB', Object.assign({ timeZone: 'Africa/Johannesburg' }, opt)).format(date);
}

// Click the visible photo → pick a file → upload (avatar | cover).
function usePhotoTap(scope: string, onDone: Fn, toast) {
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

/**
 * The ONE place a listing starts from: its card on Me. What it says follows where the person is (nobody's yet, waiting for an admin,
 * turned down, already looking after one); somebody waiting goes straight to their application, everybody else chooses in one small dialog.
 */
function ListingDoor({ app, listing }: { app: any; listing: { name: string } | null }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const T = W();
  const card = (title: string, sub: string, onClick: () => void) => h(window.MeIdentity.Row, { icon: 'Plus', title, sub, onClick, hook: { 'data-door': 'listing' } });
  if (app.isPendingApplicant && !listing) return card(window.WORLD.t('screen.apply.pendingTitle'), T.waitingWhy, () => app.go('dashboard'));
  const rejected = !listing && app.contributorStatus === 'rejected';
  // It only asks (C10): nothing is anybody's until they confirm on the screen this opens (listing-claim.tsx).
  const claim = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const found = await app.askAboutListing(app.realUser.id, true);
      if (found) setOpen(false); else app.toast(T.noneFound, 'red');
    } catch (e) { app.toast(T.couldNotAsk, 'red'); }
    setBusy(false);
  };
  const choice = (id: string, title: string, sub: string, onClick: () => void) => h('button', { type: 'button', className: 'ps-row cn-glass', 'data-door': id, disabled: busy, onClick },
    h('span', null, h('b', null, title), h('small', null, sub)), h('span', { 'aria-hidden': 'true' }, '→'));
  return h(React.Fragment, null,
    card(rejected ? T.rejected : T.start, rejected ? T.rejectedWhy : T.startWhy, () => setOpen(true)),
    open ? h(ListingChoices, { title: T.start, onClose: () => setOpen(false) },
      choice('apply', rejected ? T.applyAgain : window.WORLD.t('screen.apply.invite'), T.applyWhy, () => { setOpen(false); app.go('apply'); }),
      app.authed
        ? (app.realUser ? choice('claim', window.WORLD.t('screen.claim.action'), T.claimWhy, claim) : null)
        // the portal asks a guest to sign in and then opens (store.tsx, go)
        : choice('sign-in', T.already, T.alreadyWhy, () => { setOpen(false); app.go('dashboard'); }),
      listing ? null : h('p', { className: 'ps-note' }, window.WORLD.t('screen.communityEvents.rule'))) : null);
}
function ListingChoices({ title, onClose, children }: { title: string; onClose: () => void; children?: React.ReactNode }) {
  window.useBackGuard(true, onClose);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const from = document.activeElement as HTMLElement;
    if (box.current) box.current.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); if (from && from.isConnected) from.focus({ preventScroll: true }); };
  }, []);
  return h('div', { className: 'cn-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, 'data-door-choices': '', onClick: (e: React.MouseEvent<HTMLDivElement>) => { if (e.target === e.currentTarget) onClose(); } },
    h('div', { ref: box, tabIndex: -1, className: 'cn-modal cn-glass', style: { maxWidth: '28rem' } },
      h('div', { className: 'cn-row' }, h('h2', null, title), h('button', { type: 'button', className: 'cn-round', 'aria-label': 'Close', onClick: onClose }, '×')),
      children));
}

interface Dated { id: string; organizerId?: string; startsAt?: string; date?: string; endsAt?: string }
/** A person's own plans: what they are connected to and what they planned as themself. An organisation's events are in its own corner. */
function plansOf(app: { realUser: { id: string } | null; ownEvents: Dated[]; events: Dated[]; connected: Set<string> }) {
  const all = app.events || [];
  const me = app.realUser && app.realUser.id;
  const theirs = me ? all.filter((e) => e.organizerId === me) : app.ownEvents || [];
  return theirs.concat(all.filter((e) => !!app.connected && app.connected.has(e.id) && theirs.indexOf(e) === -1));
}

/** How many of these are still to come before this month is over. */
function leftThisMonth(events: Dated[]): number {
  const now = Date.now();
  const month = sastKey(now).slice(0, 7);
  const ahead: Dated[] = window.CCPortal.splitEvents(events, now).upcoming;
  return ahead.filter((e) => { const t = Date.parse(e.startsAt || e.date || ''); return !Number.isNaN(t) && sastKey(t).slice(0, 7) === month; }).length;
}

// ── The phone's month calendar (founder, 2026-11-25) ──
// Months scroll down from this one; a day with something on it is gold (every day an event runs, up to a month), and today has a
// ring (founder's drawing, 2026-12-26). A day with events opens its list under that month. Dates are read in SAST.
const CAL_MONTHS = 12;
const CAL_SPAN_MAX = 31;
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const DAY_MS = 86400000;
let sastDay: Intl.DateTimeFormat | null = null;   // one formatter for every cell (en-CA writes YYYY-MM-DD)
function sastKey(t: number) {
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
function MonthCalendar({ events, onOpen }: { events: any; onOpen: Fn }) {
  const [picked, setPicked] = useState('');
  const byDay = React.useMemo(() => eventDays(events), [events]);
  const todayKey = sastKey(Date.now());
  const y0 = Number(todayKey.slice(0, 4));
  const m0 = Number(todayKey.slice(5, 7)) - 1;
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
        'data-on': list.length ? '' : undefined,
        'data-past': key < todayKey ? '' : undefined,
        className: 'mc-cal-day' + (key === todayKey ? ' today' : '') + (picked === key ? ' picked' : ''),
        onClick: () => setPicked((p) => (p === key ? '' : key)),
      },
      h('b', null, d)));
    }
    const open = picked && picked.indexOf(prefix) === 0 ? (byDay.get(picked) || []) : [];
    months.push(h('section', { key: prefix, className: 'mc-cal-month', 'aria-label': jhb(first, { month: 'long', year: 'numeric' }) },
      h('h3', null, jhb(first, { month: 'long' }), y !== y0 ? h('small', null, String(y)) : null),
      h('div', { className: 'mc-cal-grid', role: 'group' },
        WEEKDAYS.map((w, n) => h('span', { key: 'w' + n, className: 'mc-cal-wd', 'aria-hidden': 'true' }, w)),
        cells),
      open.length ? h('div', { className: 'mc-cal-list' }, open.map((e, n) => h('button', {
        key: (e.id || n) + '', type: 'button', className: 'me-row',
        onClick: () => { if (e.id && onOpen) onOpen(e.id); },
      }, h('span', { className: 'me-row-icon', 'aria-hidden': 'true' }, h(window.Icon, { name: 'CalendarDays', size: 20 })), h('span', null, h('b', null, e.title || 'Gathering'), h('small', null, [e.time, e.location].filter(Boolean).join(', ')))))) : null));
  }
  return h('div', { className: 'mc-cal', 'aria-label': 'Your calendar, month by month' },
    byDay.size ? null : h('p', { className: 'mc-cal-empty' }, 'Nothing on your calendar yet. Events you connect to appear here.'),
    months);
}

/** `between`: who they are here as and the box they share from, under the name. The rest is me-person.tsx. */
function Personal({ app, listing, shown, up, onSpace, onEdit, between }: { app: any; listing: any; shown: any; up: boolean; onSpace: Fn; onEdit: () => void; between: React.ReactNode }) {
  const name = shown.name || window.WORLD.term('user', 'One');
  const handle = (app.myProfileMeta && app.myProfileMeta.handle) || '';
  const mine = React.useMemo(() => plansOf(app), [app.ownEvents, app.events, app.connected, app.realUser]);   // eslint-disable-line react-hooks/exhaustive-deps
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
    h('header', { className: 'me-hero' },
      h('button', {
        type: 'button',
        className: 'cn-cover' + (coverTap.busy ? ' is-uploading' : ''),
        'aria-label': shown.coverPhoto ? 'Change your cover photo' : 'Add a cover photo',
        'aria-busy': coverTap.busy ? 'true' : undefined,
        disabled: coverTap.busy,
        onClick: coverTap.open,
      }, shown.coverPhoto ? h('img', { src: shown.coverPhoto, alt: '' }) : null),
      h(window.MeIdentity.HeroTools, { app, onSettings: () => onSpace('Settings') }),
      h('div', { className: 'me-hero-plate', 'data-up': up ? '' : undefined },
        h('button', {
          type: 'button',
          className: 'me-avatar' + (shown.profilePhoto ? ' has-photo' : '') + (avatarTap.busy ? ' is-uploading' : ''),
          'aria-label': 'Change your profile photo',
          disabled: avatarTap.busy,
          onClick: avatarTap.open,
        },
          shown.profilePhoto ? h('img', { src: shown.profilePhoto, alt: '' }) : h('span', null, initials(name)))),
      h('h1', null, name),
      h('p', null,
        handle ? h('button', { type: 'button', className: 'me-handle', onClick: () => app.go && app.go('profile', { handle }) }, '@' + handle)
          : app.realUser ? h('button', { type: 'button', className: 'me-handle', onClick: onEdit }, window.MapV2Strings.me.noHandle) : null,
        app.myDetails.homeArea ? h('span', null, handle ? window.MapV2Strings.me.comma + app.myDetails.homeArea : app.myDetails.homeArea) : null)),
    between,
    h(window.MePerson.Person, { app, mine, listing: h(ListingDoor, { app, listing }), onSpace }));
}

/** What somebody typed for a link, as it is kept; null when it cannot be one. */
function tidy(kind: 'website' | 'instagram' | 'whatsapp', typed: string): string | null {
  const v = typed.trim();
  if (!v) return '';
  if (kind === 'website') {
    const url = /^https?:\/\//i.test(v) ? v : 'https://' + v;
    try { return /\./.test(new URL(url).hostname) && !/[\s<>"]/.test(url) && url.length <= 300 ? url : null; } catch (e) { return null; }
  }
  if (kind === 'instagram') {
    const name = v.replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/[/?].*$/, '');
    return /^[A-Za-z0-9._]{1,30}$/.test(name) ? name : null;
  }
  // the link a listing's number gets (data.tsx) is the number as the world dials it
  const link = /^[+\d][\d\s().-]*$/.test(v) ? window.DATA.getSocialPlatform('whatsapp').urlFor(v) : '';
  const digits = link.replace(/^https:\/\/wa\.me\//, '');
  return /^\d{7,15}$/.test(digits) ? '+' + digits : null;
}

function Editor({ app, shown, onClose }: { app: any; shown: any; onClose: Fn }) {
  window.useBackGuard(true, onClose);
  const E = window.MapV2Strings.me.edit;
  const kept = app.myDetails;
  const MediaPicker = window.UI && window.UI.MediaPicker;
  const [name, setName] = useState(shown.name || '');
  const [about, setAbout] = useState(shown.bio || '');
  const [home, setHome] = useState(kept.homeArea);
  const [site, setSite] = useState(kept.website);
  const [ig, setIg] = useState(kept.instagram);
  const [wa, setWa] = useState(kept.whatsapp);
  const [wrong, setWrong] = useState('');
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState(shown.profilePhoto || '');
  const [cover, setCover] = useState(shown.coverPhoto || '');
  const metaHandle = (app.myProfileMeta && app.myProfileMeta.handle) || shown.handle || '';
  const [handle, setHandle] = useState(metaHandle);
  // discoverable defaults false in the DB; do not treat "missing" as public.
  const wasSeen = (app.myProfileMeta && app.myProfileMeta.discoverable) ? 'Everyone' : 'Friends';
  const [seen, setSeen] = useState(wasSeen);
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
  // It closes only when everything is kept: what could not be saved is still in its box.
  const save = async () => {
    if (busy) return;
    const links = { website: tidy('website', site), instagram: tidy('instagram', ig), whatsapp: tidy('whatsapp', wa) };
    const bad = kept.ready ? (Object.keys(links) as (keyof typeof links)[]).find((k) => links[k] === null) : undefined;
    if (bad) { setWrong(E.bad[bad]); return; }
    setWrong('');
    setBusy(true);
    const details = { homeArea: home.trim(), website: links.website || '', instagram: links.instagram || '', whatsapp: links.whatsapp || '' };
    const changed = kept.ready && (Object.keys(details) as (keyof typeof details)[]).some((k) => details[k] !== kept[k]);
    const saved = !changed || await app.saveMyDetails(details);
    if (!saved) { setWrong(window.MapV2Strings.me.notSaved); setBusy(false); return; }
    const ok = await new Promise((done) => { app.saveProfile({ name: name.trim(), bio: about.trim(), handle: handle.trim().replace(/^@/, '') }, done); });
    if (ok && seen !== wasSeen) app.setDiscoverable(seen === 'Everyone');
    setBusy(false);
    if (ok) onClose();
  };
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
              : h('span', { className: 'photo-fallback edit-cover', style: { '--fallback-color': 'var(--grp-worship)', '--fallback-paper': 'var(--cn-night-green)', '--fallback-ink': 'var(--cn-cream)' } }),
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
        h('p', { className: 'pe-lede' }, 'The personal you: what friends see when they open your profile.'),
        h('p', { className: 'pe-h' }, 'Who can discover you'),
        h('div', { className: 'pe-seg', role: 'radiogroup', 'aria-label': 'Who can discover you' },
          [['Friends', 'Only people you walk with'], ['Everyone', 'Opt in to People attending']].map((s) =>
            h('button', { key: s[0], type: 'button', className: seen === s[0] ? 'on' : '', onClick: () => setSeen(s[0]) }, s[0]))),
        h('p', { className: 'pe-lede' }, seen === 'Friends'
          ? 'You stay private until someone you walk with already knows you.'
          : 'You may appear in opt-in People attending on events you join. Not a map pin.'),
        h('label', null, 'Display name', h('input', { value: name, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value) })),
        h('label', null, '@handle',
          h('input', {
            value: handle,
            autoCapitalize: 'none',
            autoCorrect: 'off',
            spellCheck: false,
            placeholder: 'your_name',
            onChange: (e: React.ChangeEvent<HTMLInputElement>) => setHandle(e.target.value.replace(/\s+/g, '').toLowerCase()),
          }),
          h('small', null, handleHint)),
        h('label', null, 'About you', h('textarea', { maxLength: 160, value: about, onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => setAbout(e.target.value) }), h('small', null, about.length + '/160')),
        kept.ready ? h(React.Fragment, null,
          h('label', null, E.area, h('input', { value: home, maxLength: 60, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setHome(e.target.value) }), h('small', null, E.areaHint)),
          h('label', null, E.instagram, h('input', { value: ig, autoCapitalize: 'none', spellCheck: false, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setIg(e.target.value) })),
          h('label', null, E.website, h('input', { value: site, inputMode: 'url', autoCapitalize: 'none', spellCheck: false, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setSite(e.target.value) })),
          h('label', null, E.whatsapp, h('input', { value: wa, type: 'tel', onChange: (e: React.ChangeEvent<HTMLInputElement>) => setWa(e.target.value) }), h('small', null, E.whatsappWhy))) : null,
        h(IntroVideoField, { app, toast: app.toast }),
        wrong ? h('p', { role: 'alert', className: 'me-share-note' }, wrong) : null,
        h('button', { type: 'button', className: 'cn-primary cs-plate', style: { '--acc': 'var(--cn-gold)' }, disabled: busy, onClick: save }, 'Save'))));
}

function IntroVideoField({ app, toast }: { app: any; toast: any }) {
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
      ? h('video', { src: window.UI.safeUrl(url), controls: true, playsInline: true, className: 'pe-video-el', style: { width: '100%', maxHeight: '14rem', borderRadius: '0.75rem', background: 'var(--cn-black)' } })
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

function Page({ space }: { space?: string }) {
  const app = window.useApp();
  // the listing they look after: their own, or one whose team they are on. Its row is read a moment after they are
  const kept = app.activeContributor;
  const listing = app.isContributor || app.listingRole ? { name: (kept && kept.id === app.activeContributorId && kept.name) || W().mine } : null;
  const [panel, setPanel] = useState('');
  const [edit, setEdit] = useState(false);
  // Who they are here as. Me opens as themself; the choice lasts while the app is open, and signing out forgets it.
  const [as, setAs] = window.useKept('me-as', window.MeIdentity.ME);
  const [drafts, setDrafts] = window.useKept('me-share', {});   // one for each of them
  const [up, setUp] = useState<Record<string, boolean>>({});
  const [seen, setSeen] = useState<React.ComponentProps<typeof window.MeIdentity.NoteSheet>['note'] | null>(null);      // what is up now, opened
  const [gone, setGone] = useState(0);
  const who = window.MeIdentity.identitiesOf(app);
  const me = who[0];
  const now = who.find((x) => x.id === as) || me;
  const acting: string = app.activeContributorId;
  const pick = (id: string) => {
    if (id !== me.id && id !== acting && app.pickTeamListing) app.pickTeamListing(id);
    setAs(id);
  };
  // the portal has a choice of its own: coming back from it, Me follows the organisation that was on screen there
  useEffect(() => { if (now !== me && now.id !== acting && who.some((x) => x.id === acting)) setAs(acting); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const shown = app.user || {};
  const back = () => setPanel('');
  // whoever has a note up right now wears the gold ring
  const onUp = (id: string, on: boolean) => setUp((was) => (!!was[id] === on ? was : Object.assign({}, was, { [id]: on })));
  const T = window.MapV2Strings.me;
  const Q = window.MapV2Strings.quietCorner;
  const { Panel, People, Saved, Looking } = window.MePerson;
  // Its own address (/settings) has no Me behind it: Back is where the person came from.
  if (space) return h('div', { className: 'me-alone' }, h(window.MeSettings.Settings, { app, page: true, onBack: () => app.goBack() }));
  const plans = () => plansOf(app);
  const sheets: Partial<Record<string, () => React.ReactNode>> = {
    Settings: () => h(window.MeSettings.Settings, { app, page: false, onBack: back }),
    Calendar: () => h(Panel, { title: T.calendar, why: T.plansLeft(leftThisMonth(plans())), onBack: back }, h(MonthCalendar, { events: plans(), onOpen: (id: string) => app.go('event', { id }) })),
    People: () => h(Panel, { title: T.peopleTitle, onBack: back }, h(People, { app })),
    Saved: () => h(Panel, { title: Q.saved, why: T.savedOnlyYou, onBack: back }, h(Saved, { app })),
    Services: () => h(Panel, { title: T.canHelp, onBack: back }, h(window.CCServices.MyServices, { app })),
    Suggest: () => h(Panel, { title: Q.suggest, onBack: back }, h(window.QuietCorner.Suggest, { app, onDone: back })),
    Looking: () => h(Panel, { title: T.looksAsk, why: T.looksAskWhy, onBack: back }, h(Looking, { app, onDone: back })),
  };
  const { Switch: As, ShareBox, NoteSheet, Hero, Organisation } = window.MeIdentity;
  const between = app.authed ? h(React.Fragment, null,
    h(As, { list: who, who: now, me, onPick: pick }),
    now === me ? h(window.MePerson.AboutMe, { app, onEdit: () => setEdit(true) }) : h(window.MeIdentity.AboutUs, { app, who: now }),
    h(ShareBox, { key: now.id, app, who: now, me, up: !!up[now.id], version: gone, drafts, setDrafts, onUp, onSee: setSeen, onSelf: () => setAs(me.id) })) : null;
  const sheet = sheets[panel];
  // what is behind an open sheet is out of reach until it is closed
  return h(React.Fragment, null,
    h('div', { className: 'connect-scroll me-scroll', 'data-screen': 'profile', inert: sheet || edit || seen ? 'true' : undefined },
      h('div', { className: 'cn-page me-page', 'data-as-now': now.id, style: { '--who': now.colour } as React.CSSProperties },
        now !== me ? h(React.Fragment, null, h(Hero, { app, who: now, up: !!up[now.id], onSettings: () => setPanel('Settings') }), between, h(Organisation, { key: now.id, app, who: now, onSelf: () => setAs(me.id) }))
          : h(Personal, { app, listing, shown, up: !!up[now.id], onSpace: setPanel, onEdit: () => setEdit(true), between }))),
    edit ? h(Editor, { app, shown, onClose: () => setEdit(false) }) : null,
    seen ? h(NoteSheet, { app, who: now, note: seen, onBack: () => setSeen(null), onGone: () => { setSeen(null); setGone((n) => n + 1); } }) : null,
    sheet ? sheet() : null);
}

export const ConnectMe = { Page, MonthCalendar, tidy, eventDays, dayKey: sastKey, say: jhb };
window.ConnectMe = ConnectMe;
