// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Connected accounts (portal › Social): YouTube (Phase 1), Facebook + Instagram (Phase 2), TikTok (Phase 3).
//  ------------------------------------------------------------------
//  The owner pastes their channel's link, their @handle, or a link to any of their videos. Connect's server finds
//  the channel with ONE server key (the organiser never sees or makes a key) and reads its public videos once a day,
//  so the public listing can show "Latest videos" and a "Live" chip. With Automatic updates on, the owner can also
//  have upcoming livestreams suggested as events (they wait under Today, like every other suggestion).
//
//  Facebook + Instagram: "Connect with Facebook" logs the owner in at Facebook (no password ever reaches us); they then
//  pick the Page, and its linked Instagram account comes with it. Both are marked verified, because logging in proves
//  the owner manages them. The round trip is lib/social/metaFlow.ts; Facebook sends the browser back here with
//  ?social=pick|none|cancelled|error, read once when this file loads.
//
//  TikTok: "Connect with TikTok" logs the owner in at TikTok the same way (lib/social/tiktokFlow.ts). There is no Page to
//  pick, so TikTok's return trip connects the account directly and says ?social=tiktok|tiktok-scopes|tiktok-cancelled|
//  tiktok-error. TikTok's pictures expire within hours, so its videos show as titles and links only.
//
//  ONE ROW, ONE MENU (founder, 2026-12-26): every platform is a line of the Social section, and the line opens its own menu, in the
//  order every menu of the portal has. Which of an account's items show on the map (migration 213) and a new channel are pull-ups of
//  their own over it.
//
//  Who sees what (decided by the founder): the OWNER manages; an editor or viewer only sees the status. The server
//  enforces it (GET /api/contributor/<slug>/social-accounts says can_manage); this file only hides what would be refused.
//  Nothing here is HTML from YouTube, Meta or TikTok: titles render as text and links go through window.UI.safeUrl.
//
//  Pieces: portal-kit.tsx (looked up as it draws: that file comes with the portal). Public surface: window.ConnectedAccounts.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect, useCallback, useRef } = React;
const { safeUrl } = window.UI;
const Icon = window.Icon;
const K = () => window.PortalKit;

type Platform = 'youtube' | 'facebook' | 'instagram' | 'tiktok';
interface Item { id: string; title: string; in_explore?: boolean }
interface Account {
  title?: string | null; handle?: string | null; url?: string; verified?: boolean; status?: string; last_status?: string | null; last_synced_at?: string | null;
  livestreams?: boolean; items?: Item[];
}
interface MetaPage { id: string; name: string; instagram: string | null }
interface Card {
  can_manage?: boolean; configured?: boolean; meta_configured?: boolean; tiktok_configured?: boolean; automation_on?: boolean;
  youtube?: Account | null; facebook?: Account | null; instagram?: Account | null; tiktok?: Account | null; meta_pending?: { pages?: MetaPage[] };
}
/** What this file needs of the portal's automatic updates (automation.tsx). */
interface Auto { settings?: { level?: string } | null; reload?: () => void }
type Send = { method: string; body?: string };

const PLATFORMS: { id: Platform; label: string; icon: string }[] = [
  { id: 'youtube', label: 'YouTube', icon: 'BrandYouTube' },
  { id: 'instagram', label: 'Instagram', icon: 'BrandInstagram' },
  { id: 'facebook', label: 'Facebook Page', icon: 'BrandFacebook' },
  { id: 'tiktok', label: 'TikTok', icon: 'BrandTikTok' },
];
const platformOf = (id: string) => PLATFORMS.find((p) => p.id === id) || PLATFORMS[0];
const isMeta = (id: string) => id === 'facebook' || id === 'instagram';
const LOGIN = { meta: { name: 'Facebook', site: 'https://www.facebook.com/' }, tiktok: { name: 'TikTok', site: 'https://www.tiktok.com/' } };

// What Facebook's return trip says (lib/social/metaFlow.ts). Read once and taken out of the address bar, so a
// refresh or a shared link never repeats it.
const RETURN_MESSAGES: Record<string, [string, string | null]> = {
  pick: ['Facebook is connected. Now choose the Page for your listing.', 'green'],
  none: ['Facebook did not share any Pages with Citizens. Connect again and tick your Page when Facebook asks.', 'red'],
  cancelled: ['Facebook was not connected.', null],
  error: ['Connecting Facebook did not work. Please try again.', 'red'],
  tiktok: ['TikTok is connected.', 'green'],
  'tiktok-scopes': ['TikTok was not connected: Citizens needs every permission TikTok asked about. Connect again and leave them all ticked.', 'red'],
  'tiktok-cancelled': ['TikTok was not connected.', null],
  'tiktok-error': ['Connecting TikTok did not work. Please try again.', 'red'],
};
let returned: string | null = null;
try {
  const q = new URLSearchParams(window.location.search);
  const social = q.get('social');
  if (social && Object.prototype.hasOwnProperty.call(RETURN_MESSAGES, social)) {
    returned = social;
    q.delete('social');
    const rest = q.toString();
    window.history.replaceState(window.history.state, '', window.location.pathname + (rest ? '?' + rest : '') + window.location.hash);
  }
} catch (e) { /* no history API: the note just stays in the address */ }

const isNative = () => !!(window.CapCore && window.CapCore.isNativePlatform && window.CapCore.isNativePlatform());

async function call(slug: string, opts?: Send, platform?: string): Promise<{ ok: boolean; body: Card & { error?: string; url?: string } }> {
  const qs = opts && opts.method === 'DELETE' ? '?platform=' + encodeURIComponent(platform || 'youtube') : '';
  try {
    const res = await window.authedFetch('/api/contributor/' + encodeURIComponent(slug) + '/social-accounts' + qs, opts);
    const body = await res.json().catch(() => ({}));
    return { ok: res.ok, body };
  } catch (e) {
    return { ok: false, body: {} };
  }
}

/**
 * A listing's connected accounts, read once for the rows and every menu over them. slug: '' reads nothing yet. onChanged: called after
 * a change, so a cached copy of the public page can be dropped.
 */
function useAccounts({ slug, auto, onChanged }: { slug: string; auto?: Auto; onChanged?: () => void }) {
  const { toast } = window.useApp();
  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'error'; data: Card | null }>({ status: 'loading', data: null });
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(async () => {
    if (!slug) return;
    const r = await call(slug);
    if (!alive.current) return;
    setState(r.ok ? { status: 'ready', data: r.body } : { status: 'error', data: null });
  }, [slug]);
  // Pausing Automatic updates switches the livestream source off on the server: read the accounts again when the level changes.
  const level = auto && auto.settings ? auto.settings.level : null;
  useEffect(() => { load(); }, [load, level]);

  // A sign-in at Facebook or TikTok just came back: how it went is said once, when the accounts are there to be seen.
  const ready = state.status !== 'loading';
  useEffect(() => {
    if (!ready || !returned) return;
    const [message, tone] = RETURN_MESSAGES[returned];
    returned = null;
    toast(message, tone || undefined);
  }, [ready]);   // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (opts: Send, okMessage: string | null, platform?: string) => {
    if (busy) return false;
    setBusy(true);
    const r = await call(slug, opts, platform);
    if (!alive.current) return false;
    setBusy(false);
    if (!r.ok) { toast(r.body.error || 'That did not work. Please try again.', 'red'); return false; }
    if (r.body && typeof r.body.can_manage === 'boolean') setState({ status: 'ready', data: r.body });
    else load();
    if (okMessage) toast(okMessage, 'green');
    if (onChanged) onChanged();
    if (auto && auto.reload) auto.reload();
    return true;
  };

  /** Connect the YouTube channel a pasted link names; the channel's own link again looks for new videos. */
  const connect = async (ref: string, okMessage?: string) => {
    const value = ref.trim();
    return value ? act({ method: 'POST', body: JSON.stringify({ platform: 'youtube', input: value }) }, okMessage || 'Your YouTube channel is connected.') : false;
  };

  // "Connect with Facebook" and "Connect with TikTok": the server answers with that site's own address (and binds it to this
  // browser); we go there, and nowhere else.
  const signInAt = async (platform: 'meta' | 'tiktok') => {
    if (busy) return;
    const { name, site } = LOGIN[platform];
    setBusy(true);
    const r = await call(slug, { method: 'POST', body: JSON.stringify({ platform, action: 'start' }) });
    const url = r.ok && r.body && typeof r.body.url === 'string' && r.body.url.indexOf(site) === 0 ? r.body.url : null;
    if (!url) {
      if (alive.current) setBusy(false);
      toast((r.body && r.body.error) || 'Connecting ' + name + ' did not work. Please try again.', 'red');
      return;
    }
    window.location.assign(url);
  };

  const again = () => { setState({ status: 'loading', data: null }); load(); };
  return { status: state.status, data: state.data, manage: !!(state.data && state.data.can_manage), busy, act, connect, signInAt, again };
}
type Accounts = ReturnType<typeof useAccounts>;

const accountOf = (acc: Accounts, id: Platform): Account | null => (acc.data && acc.data[id]) || null;
/** Can this platform be connected on this server at all? */
const isOpen = (acc: Accounts, id: Platform) => { const d = acc.data; return !!d && !!(id === 'youtube' ? d.configured : id === 'tiktok' ? d.tiktok_configured : d.meta_configured); };
const nameOf = (id: Platform, a: Account) => (id === 'tiktok' ? a.handle || a.title : a.title || a.handle) || platformOf(id).label;
const checked = (a: Account) => window.CC_AUTOMATION_HELPERS.timeAgo(a.last_synced_at);
const pagesToPick = (acc: Accounts) => { const p = acc.manage && acc.data ? acc.data.meta_pending : undefined; return p && Array.isArray(p.pages) ? p.pages : null; };
/** The items with a choice to make (migration 213): none for anyone who cannot change it, and none before it is applied. */
const choices = (acc: Accounts, a: Account | null) => { const list = (a && a.items) || []; return acc.manage && list.some((i) => typeof i.in_explore === 'boolean') ? list : []; };
const shownOf = (list: Item[]) => list.filter((i) => i.in_explore !== false).length;

/** One line for each platform. One nobody can connect yet says so and opens nothing. */
function Rows({ acc, onOpen }: { acc: Accounts; onOpen: (id: Platform) => void }) {
  if (acc.status === 'loading') return h('p', { 'data-mv2': 'portal-empty' }, 'Loading your connected accounts…');
  if (acc.status === 'error') {
    return h('div', { role: 'alert', 'data-mv2': 'portal-ask' }, h('b', null, 'Your connected accounts could not be loaded.'),
      h(window.PageHero.Button, { icon: 'RefreshCw', label: 'Try again', onClick: acc.again }));
  }
  const line = (p: { id: Platform; label: string; icon: string }) => {
    const a = accountOf(acc, p.id);
    const picking = isMeta(p.id) && !!pagesToPick(acc);
    const off = !a && !isOpen(acc, p.id);
    return h(K().Row, {
      key: p.id, icon: p.icon, title: p.label, menu: !off, disabled: off, hook: { 'data-account-row': p.id }, onClick: () => onOpen(p.id),
      sub: a ? nameOf(p.id, a) + ', ' + checked(a).toLocaleLowerCase('en') : off ? 'Coming soon' : picking ? 'Choose your Page' : 'Not connected',
      tag: a && a.status === 'needs_attention' ? 'Needs attention' : '',
    });
  };
  return h(React.Fragment, null, h('div', { 'data-mv2': 'portal-list' }, PLATFORMS.map(line)),
    acc.manage ? null : h('small', null, 'Only the listing\'s owner can connect or change accounts.'));
}

/** The paste box: for a first channel, and for another one in its place. */
function Channel({ acc, onDone }: { acc: Accounts; onDone?: () => void }) {
  const [input, setInput] = useState('');
  const send = async (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); if (await acc.connect(input)) { setInput(''); if (onDone) onDone(); } };
  return h('form', { 'data-mv2': 'portal-stack', onSubmit: send },
    h(K().Field, {
      label: 'Your YouTube channel', value: input, inputMode: 'url', placeholder: 'https://www.youtube.com/@yourchannel', onChange: (e: React.ChangeEvent<HTMLInputElement>) => setInput(e.target.value),
      hint: 'Paste your channel link, your @handle, or a link to any of your videos. We find the channel for you.',
    }),
    h('button', { type: 'submit', 'data-mv2': 'cp-action', 'data-primary': '', disabled: acc.busy || !input.trim() }, acc.busy ? 'Connecting…' : 'Connect'));
}

/** Which items show when someone opens the listing on the map (migration 213). The page and its Socials always show them all. */
function Items({ id, acc }: { id: Platform; acc: Accounts }) {
  const list = choices(acc, accountOf(acc, id));
  if (!list.length) return h('p', { 'data-mv2': 'portal-empty' }, 'There is nothing to choose from yet.');
  return h('div', { 'data-mv2': 'portal-stack', 'data-explore-choice': id },
    h('p', { role: 'status' }, shownOf(list) + ' of ' + list.length + ' show on the map.'),
    h('div', { 'data-mv2': 'portal-card' }, list.map((i) => h(K().Tog, {
      key: i.id, label: i.title, on: i.in_explore !== false, disabled: acc.busy,
      onChange: (on: boolean) => acc.act({ method: 'PATCH', body: JSON.stringify({ platform: id, item: i.id, show_in_explore: on }) }, null),
    }))));
}

/** The Pages Facebook just shared: which one is this listing? */
function PickPage({ acc, pages }: { acc: Accounts; pages: MetaPage[] }) {
  const [choice, setChoice] = useState('');
  return h('div', { 'data-mv2': 'portal-group', 'data-meta-picker': '' },
    h('h3', { 'data-mv2': 'cp-h' }, 'Which Page is this listing?'),
    pages.length ? null : h('p', null, 'Facebook did not share any Pages. Connect again and tick your Page.'),
    h('div', { role: 'radiogroup', 'aria-label': 'Your Facebook Pages', 'data-mv2': 'portal-list' }, pages.map((p) => h('label', { key: p.id, 'data-mv2': 'portal-row' },
      h('input', { type: 'radio', name: 'meta-page', value: p.id, checked: choice === p.id, onChange: () => setChoice(p.id) }),
      h('span', { 'data-mv2': 'portal-row-text' }, h('b', null, p.name), h('small', null, p.instagram ? 'With Instagram @' + p.instagram : 'No Instagram account linked'))))),
    h('div', { 'data-mv2': 'cp-actions' },
      h('button', {
        type: 'button', 'data-mv2': 'cp-action', 'data-primary': '', disabled: acc.busy || !choice,
        onClick: () => acc.act({ method: 'POST', body: JSON.stringify({ platform: 'facebook', page_id: choice }) }, 'Your Page is connected.'),
      }, acc.busy ? 'Connecting…' : 'Connect this Page'),
      h('button', { type: 'button', 'data-mv2': 'cp-action', disabled: acc.busy, onClick: () => acc.act({ method: 'DELETE' }, null, 'pending') }, 'Cancel')));
}

// What each site calls the thing, and how somebody takes the permission back there.
const ABOUT = {
  youtube: { invite: 'Connect your channel and your listing shows your latest videos, and when you are live. No passwords: we only read what is public.', lost: 'We could not find this channel any more. If it moved or was renamed, use another channel below.', off: 'It removes your videos from your listing and stops suggesting your livestreams. Events you published stay.', away: '' },
  meta: { invite: 'Log in with Facebook and choose your Page. Its linked Instagram account comes with it. We only read public posts and never post for you.', lost: 'Facebook stopped letting Citizens read this. Connect again to keep your posts up to date.', off: 'It removes these posts from your listing and deletes the permission Citizens kept for it.', away: 'You can also remove Citizens at any time in Facebook: Settings › Business integrations.' },
  tiktok: { invite: 'Log in with TikTok and your latest public videos show on your listing. We only read public videos and never post for you.', lost: 'TikTok stopped letting Citizens read this. Connect again to keep your videos up to date.', off: 'It removes these videos from your listing and hands back the permission Citizens kept from TikTok.', away: 'You can also remove Citizens at any time in TikTok: Settings and privacy › Security › Apps and services permissions.' },
};
const OFF_DONE = { youtube: 'YouTube is disconnected.', facebook: 'Facebook Page is disconnected.', instagram: 'Instagram is disconnected.', tiktok: 'TikTok is disconnected.' };

/**
 * One platform's menu. onItems, onChannel: open those pull-ups over it; onWhere: where the accounts show; onAutomatic: the Automatic
 * updates, which livestream suggestions need.
 */
function AccountMenu({ id, acc, onItems, onChannel, onWhere, onAutomatic }: { id: Platform; acc: Accounts; onItems: () => void; onChannel: () => void; onWhere: () => void; onAutomatic: () => void }) {
  const p = platformOf(id);
  const a = accountOf(acc, id);
  const d = acc.data || {};
  const about = ABOUT[isMeta(id) ? 'meta' : id as 'youtube' | 'tiktok'];
  const pages = isMeta(id) ? pagesToPick(acc) : null;
  const lost = !!a && a.status === 'needs_attention';
  const site = isMeta(id) ? LOGIN.meta.name : LOGIN.tiktok.name;
  const logIn = () => acc.signInAt(isMeta(id) ? 'meta' : 'tiktok');
  const href = a ? safeUrl(a.url) : '';
  const list = choices(acc, a);
  const small = (text: string) => h('small', null, text);
  const show = h('div', { 'data-mv2': 'portal-stack', 'data-account': id },
    a ? h('div', { 'data-mv2': 'portal-lead' }, h('span', { 'data-mv2': 'portal-ico' }, h(Icon, { name: p.icon, size: 22 })),
      h('span', null,
        h('b', null, href ? h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, nameOf(id, a)) : nameOf(id, a),
          a.verified ? h('span', { role: 'img', 'aria-label': 'Verified', title: 'Verified: you logged in to ' + site + ' for it' }, h(Icon, { name: 'BadgeCheck', size: 16 })) : null),
        small(checked(a) + (a.last_status ? '. ' + a.last_status : '')))) : null,
    a && !lost ? h('span', { 'data-mv2': 'portal-tag', 'data-state': 'live' }, 'Connected') : null,
    lost ? h('p', { role: 'status', 'data-mv2': 'portal-error' }, about.lost) : null,
    !a && acc.manage && !pages ? h('p', null, about.invite) : null,
    !a && !acc.manage ? h('p', null, 'Not connected yet.') : null,
    id === 'instagram' && !a && d.facebook && !pages ? h('p', null, 'No Instagram account is linked to this Page. To add one, link your Instagram professional account to the Page in Facebook, then change the Page here.') : null,
    pages ? h(PickPage, { acc, pages }) : null,
    // nothing here can log in from inside the phone app: Facebook and TikTok come back to a web address
    acc.manage && id !== 'youtube' && isNative() ? h('p', null, 'To connect ' + site + ', open Citizens Connect in a web browser and sign in there.') : null,
    acc.manage && id === 'youtube' && !a ? h(Channel, { acc }) : null,
    acc.manage && a && id === 'youtube' ? h('div', { 'data-mv2': 'portal-card' }, h(K().Tog, {
      label: 'Suggest my upcoming livestreams as events', on: !!a.livestreams, disabled: acc.busy || (!d.automation_on && !a.livestreams),
      why: d.automation_on ? 'Each one waits under Today for your yes, or is published for you if you chose that.' : 'Turn on Automatic updates first.',
      onChange: (on: boolean) => acc.act({ method: 'PATCH', body: JSON.stringify({ platform: 'youtube', livestreams: on }) },
        on ? 'Your upcoming livestreams will be suggested as events.' : 'Livestreams will no longer be suggested.'),
    })) : null,
    !acc.manage && a && id === 'youtube' ? small(a.livestreams ? 'Upcoming livestreams are suggested as events.' : 'Livestreams are not suggested as events.') : null);

  const canLogIn = acc.manage && id !== 'youtube' && !isNative() && !pages && isOpen(acc, id);
  return h(K().Menu, {
    show,
    groups: [{ title: 'Change', rows: [
      list.length ? { icon: 'Images', title: 'Choose what shows on the map', sub: shownOf(list) + ' of ' + list.length, onClick: onItems } : null,
      a ? { icon: 'Eye', title: 'Where it shows', sub: 'Your page and every pull-up', onClick: onWhere } : null,
      acc.manage && a && id === 'youtube' && d.configured ? { icon: 'RefreshCw', title: 'Look for new videos now', sub: checked(a), onClick: () => acc.connect(a.url || '', 'Your videos are up to date.') } : null,
      acc.manage && a && id === 'youtube' ? { icon: 'Pencil', title: 'Use another channel', onClick: onChannel } : null,
      acc.manage && a && id === 'youtube' && !d.automation_on ? { icon: 'Sparkles', title: 'Automatic updates', sub: 'Livestream suggestions need them', onClick: onAutomatic } : null,
      canLogIn && a && isMeta(id) && !lost ? { icon: p.icon, title: 'Change Page', sub: 'Facebook asks which one', onClick: logIn } : null] }],
    main: canLogIn && (!a || lost) ? { icon: p.icon, label: acc.busy ? 'Opening ' + site + '…' : a ? 'Connect again' : id === 'instagram' && d.facebook ? 'Change Page' : 'Connect with ' + site, onClick: logIn } : null,
    end: acc.manage && a ? { label: 'Disconnect', ask: 'Disconnect it? ' + about.off, yes: 'Yes, disconnect', no: 'Keep it', onYes: () => acc.act({ method: 'DELETE' }, OFF_DONE[id], id) } : null,
    foot: acc.manage && a && about.away ? small(about.away) : null,
  });
}

/** A legal page's address: beside the app on the web; on the public site from the phone app, which has no such page. */
function legalHref(path: string) {
  const R = window.CC_ROUTES;
  if (!R) return path;
  return (isNative() && R.publicUrl && R.publicUrl(path, { native: true })) || R.appUrl(path);
}
function LegalLinks() {
  const native = isNative();
  const link = (path: string, label: string) => h('a', Object.assign({ href: legalHref(path), 'data-mv2': 'portal-link' }, native ? { target: '_blank', rel: 'noopener noreferrer' } : {}), label);
  return h('p', { 'data-mv2': 'cp-actions' }, link('/privacy', 'Privacy'), link('/terms', 'Terms'), link('/data-deletion', 'Deleting your data'));
}

export const ConnectedAccounts = {
  useAccounts, Rows, AccountMenu, Items, Channel, LegalLinks, legalHref, labelOf: (id: string) => platformOf(id).label,
  // A sign-in at Facebook or TikTok just came back: the portal opens that account, which then says how it went.
  wanted: (): Platform | null => (!returned ? null : returned.indexOf('tiktok') === 0 ? 'tiktok' : 'facebook'),
};
window.ConnectedAccounts = ConnectedAccounts;
