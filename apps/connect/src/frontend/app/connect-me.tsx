// Me: the page, the person's own picture and name, the month calendar and the one way to a listing. What they change about themself
// (a picture put in place, their @name, About me) is me-edit.tsx; what a press on their picture opens is me-photo.tsx.
// Who the person is here as, and the box they share from, are me-identity.tsx: chosen as an organisation, Me is that organisation's
// corner; as themself everything under the box is me-person.tsx, and their settings are me-settings.tsx.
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

/** Something on the picture that can be pressed. */
interface Press { press: () => void; busy: boolean }
/** `between`: who they are here as and the box they share from, under the name. The rest is me-person.tsx. */
function Personal({ app, listing, shown, up, face, cover, onSpace, between }: { app: any; listing: any; shown: any; up: boolean; face: Press; cover: Press; onSpace: Fn; between: React.ReactNode }) {
  const F = window.MapV2Strings.me.face;
  const name = shown.name || window.WORLD.term('user', 'One');
  const handle = (app.myProfileMeta && app.myProfileMeta.handle) || '';
  const mine = React.useMemo(() => plansOf(app), [app.ownEvents, app.events, app.connected, app.realUser]);   // eslint-disable-line react-hooks/exhaustive-deps
  return h(React.Fragment, null,
    h('header', { className: 'me-hero' },
      h('button', {
        type: 'button',
        className: 'cn-cover' + (cover.busy ? ' is-uploading' : ''),
        'aria-label': shown.coverPhoto ? F.changeCover : F.addCover,
        'aria-busy': cover.busy ? 'true' : undefined,
        disabled: cover.busy,
        onClick: cover.press,
      }, shown.coverPhoto ? h('img', { src: shown.coverPhoto, alt: '' }) : null),
      h(window.MeIdentity.HeroTools, { app, onSettings: () => onSpace('Settings') }),
      h('div', { className: 'me-hero-plate', 'data-up': up ? '' : undefined },
        h('button', {
          type: 'button',
          className: 'me-avatar' + (shown.profilePhoto ? ' has-photo' : '') + (face.busy ? ' is-uploading' : ''),
          'aria-label': up ? F.yours : F.changeFace,
          'aria-haspopup': up ? 'dialog' : undefined,
          disabled: face.busy,
          onClick: face.press,
        },
          shown.profilePhoto ? h('img', { src: shown.profilePhoto, alt: '' }) : h('span', null, initials(name)))),
      h('h1', null, name),
      h('p', null,
        app.realUser ? h('button', { type: 'button', className: 'me-handle', 'aria-haspopup': 'dialog', 'aria-label': handle ? window.MapV2Strings.me.username.change(handle) : undefined, onClick: () => onSpace('Username') },
          handle ? window.MapV2Strings.me.username.at + handle : window.MapV2Strings.me.noHandle) : null,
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

type Note = React.ComponentProps<typeof window.MeIdentity.NoteSheet>['note'];
function Page({ space }: { space?: string }) {
  const app: any = window.useApp();
  // the listing they look after: their own, or one whose team they are on. Its row is read a moment after they are
  const kept = app.activeContributor;
  const listing = app.isContributor || app.listingRole ? { name: (kept && kept.id === app.activeContributorId && kept.name) || W().mine } : null;
  const [panel, setPanel] = useState('');
  // Who they are here as. Me opens as themself; the choice lasts while the app is open, and signing out forgets it.
  const [as, setAs] = window.useKept('me-as', window.MeIdentity.ME);
  const [drafts, setDrafts] = window.useKept('me-share', {});   // one for each of them
  const [up, setUp] = useState<Record<string, Note[]>>({});         // what each of them has up right now
  const [seen, setSeen] = useState<Note | null>(null);              // one of those, opened
  const [face, setFace] = useState(false);                          // the sheet their picture opens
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
  const onUp = (id: string, notes: Note[]) => setUp((was) => Object.assign({}, was, { [id]: notes }));
  const notes = up[now.id] || [];

  // ── their pictures, or the organisation's for whoever may change those ──
  const org = now !== me;
  const F = window.MapV2Strings.me.face;
  const mayFace = !org || (now.role !== 'viewer' && now.id === acting);
  const mayCover = !org || (now.role === 'owner' && now.id === acting);
  const wholeLogo = org && window.UI.logoFit(now.kind) === 'contain';
  const facePhoto = window.MePhoto.usePhoto({
    shape: wholeLogo ? 'logo' : 'face', square: org, toast: app.toast,
    save: async (file: File) => {
      const url = await window.uploadImage(file, { scope: org ? 'event-cover' : 'avatar' });
      if (org) return new Promise<boolean>((done) => app.updateContributorProfile({ profilePhoto: url }, done));     // the store says how it went
      app.updateAvatar(url);
      app.toast(F.keptFace, 'green');
      return true;
    },
  });
  const coverPhoto = window.MePhoto.usePhoto({
    shape: 'cover', square: org, name: now.name, face: now.photo, tone: now.colour, toast: app.toast, frame: () => document.querySelector('.me-hero > .cn-cover'),
    save: async (file: File) => {
      if (org) return new Promise<boolean>((done) => app.changeCoverPhoto(file, done));
      app.updateCover(await window.uploadImage(file, { scope: 'cover' }));
      app.toast(F.keptCover, 'green');
      return true;
    },
  });
  const signedIn = (press: () => void) => () => { if (app.authed) press(); else app.showSignIn(); };
  const pressFace = { busy: facePhoto.busy, press: signedIn(() => { if (notes.length || !mayFace) setFace(true); else facePhoto.open(); }) };
  const pressCover = { busy: coverPhoto.busy, press: signedIn(coverPhoto.open) };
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
    Username: () => h(window.CCLater.Page, { name: 'MeUsername', over: true, props: { app, onBack: back } }),
    About: () => h(window.CCLater.Page, { name: 'MeAbout', over: true, props: { app, onBack: back } }),
    Looking: () => h(Panel, { title: T.looksAsk, why: T.looksAskWhy, onBack: back }, h(Looking, { app, onDone: back })),
  };
  const { Switch: As, ShareBox, NoteSheet, Hero, Organisation } = window.MeIdentity;
  const between = app.authed ? h(React.Fragment, null,
    h(As, { list: who, who: now, me, onPick: pick }),
    now === me ? h(window.MePerson.AboutMe, { app, onEdit: () => setPanel('About') }) : h(window.MeIdentity.AboutUs, { app, who: now }),
    h(ShareBox, { key: now.id, app, who: now, me, up: notes.length > 0, version: gone, drafts, setDrafts, onUp, onSee: setSeen, onSelf: () => setAs(me.id) })) : null;
  const sheet = sheets[panel];
  const placing = facePhoto.sheet || coverPhoto.sheet;
  // what is behind an open sheet is out of reach until it is closed
  return h(React.Fragment, null,
    h('div', { className: 'connect-scroll me-scroll', 'data-screen': 'profile', inert: sheet || seen || face || placing ? 'true' : undefined },
      h('div', { className: 'cn-page me-page', 'data-as-now': now.id, style: { '--who': now.colour } as React.CSSProperties },
        now !== me ? h(React.Fragment, null, h(Hero, { app, who: now, up: notes.length > 0, face: mayFace || notes.length || now.photo ? pressFace : null, cover: mayCover ? pressCover : null, mayChange: mayFace, onSettings: () => setPanel('Settings') }), between, h(Organisation, { key: now.id, app, who: now, onSelf: () => setAs(me.id) }))
          : h(Personal, { app, listing, shown, up: notes.length > 0, face: pressFace, cover: pressCover, onSpace: setPanel, between }))),
    facePhoto.picker, coverPhoto.picker,
    face && !seen ? h(window.MePhoto.FaceSheet, { name: now.name, photo: org ? now.photo : shown.profilePhoto || '', square: org, tone: now.colour, moments: notes, ownerId: org ? now.id : (app.realUser && app.realUser.id) || '',
      onMoment: (note: Note) => { setFace(false); setSeen(note); }, onChange: mayFace ? () => { setFace(false); facePhoto.open(); } : undefined, onBack: () => setFace(false) }) : null,
    placing,
    seen ? h(NoteSheet, { app, who: now, note: seen, onBack: () => setSeen(null), onGone: () => { setSeen(null); setGone((n) => n + 1); } }) : null,
    sheet ? sheet() : null);
}

export const ConnectMe = { Page, MonthCalendar, tidy, eventDays, dayKey: sastKey, say: jhb };
window.ConnectMe = ConnectMe;
