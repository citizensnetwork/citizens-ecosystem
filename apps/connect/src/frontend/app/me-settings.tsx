// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — a person's settings (Me; founder, 2026-12-26)
//  ------------------------------------------------------------------
//  A sheet with one short list. Each line says how much of its group is on and opens it on a second sheet; the dark look is a switch.
//  An organisation's settings are in its portal. Notification switches use the existing preference keys; "who can message me" is
//  kept by the database (person_details.message_from, migration 230) and is not offered before that is live.
//
//  Words: MapV2Strings.me.set. Styles: assets/connect-shell.css, "Me: as yourself". Public surface: window.MeSettings.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect } = React;

type From = 'everyone' | 'friends' | 'nobody';
type Group = '' | 'notifications' | 'privacy' | 'connect' | 'map' | 'account';
interface App {
  authed: boolean;
  myProfileMeta: { discoverable?: boolean; notificationPrefs?: Record<string, boolean> } | null;
  myDetails: { ready: boolean; messageFrom: From };
  saveMyDetails: (patch: { messageFrom: From }) => Promise<boolean>;
  setDiscoverable: (on: boolean) => void;
  saveNotificationPref: (key: string, on: boolean) => void;
  signOut: () => void;
  showSignIn: () => void;
  toast: (words: string, tone?: string) => void;
}
const T = () => window.MapV2Strings.me.set;
const NOTICES = ['announcements', 'friends_activity', 'event_reminders', 'contributor_updates', 'weekly_digest'] as const;
const OFF_AT_FIRST = 'event_reminders';
const FROM: From[] = ['everyone', 'friends', 'nobody'];

function Switch({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return h('button', { type: 'button', className: 'me-switch', role: 'switch', 'aria-checked': on, 'aria-label': label, onClick }, h('i'));
}
/** One setting: its name, what it means, and its control. */
function Item({ title, sub, hook, icon, children }: { title: string; sub?: React.ReactNode; hook?: string; icon?: string; children?: React.ReactNode }) {
  return h('div', { className: 'me-line', 'data-setting': hook }, h('div', { className: 'me-line-open' }, icon ? h('span', { className: 'me-row-icon', 'aria-hidden': 'true' }, h(window.Icon, { name: icon, size: 20 })) : null, h('span', null, h('b', null, title), sub ? h('small', null, sub) : null)), children);
}
/** A few choices, one of them on. */
function Choice<K extends string>({ label, value, options, onPick, stacked }: { label: string; value: K; options: { id: K; name: string; why?: string }[]; onPick: (id: K) => void; stacked?: boolean }) {
  return h('div', { className: stacked ? 'me-options' : 'ps-choice', role: 'radiogroup', 'aria-label': label }, options.map((o) => h('button', { key: o.id, type: 'button', role: 'radio', 'aria-checked': value === o.id, className: value === o.id ? 'on' : '', onClick: () => onPick(o.id) },
    stacked ? h('span', null, h('b', null, o.name), o.why ? h('small', null, o.why) : null) : o.name, stacked ? h('i', { className: 'ps-radio', 'aria-hidden': 'true' }) : null)));
}

/** The look of the app on this device: dark or light, or whatever the phone says. */
function Look() {
  const M = window.MapV2;
  const [pref, setPref] = useState<string>(() => M.themePref());
  useEffect(() => {
    const sync = () => setPref(M.themePref());
    window.addEventListener('cc-map-theme', sync);
    return () => window.removeEventListener('cc-map-theme', sync);
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const S = T();
  const choose = (p: string) => { M.setThemePref(p); setPref(p); };
  const dark = M.resolvedTheme() === 'dark';
  return h(Item, { title: S.dark, icon: 'Moon', hook: 'look', sub: pref === 'System' ? S.darkFollows : h('button', { type: 'button', className: 'me-follow', onClick: () => choose('System') }, S.darkFollow) },
    h(Switch, { on: dark, label: S.dark, onClick: () => choose(dark ? 'Light' : 'Dark') }));
}

/** `page`: opened at its own address, so Back is where the person came from. */
function Settings({ app, page, onBack }: { app: App; page: boolean; onBack: () => void }) {
  const S = T();
  window.useBackGuard(!page, onBack);     // under the group's own, so Back is one step at a time
  const [group, setGroup] = useState<Group>('');
  const [local, setLocal] = useState<Record<string, boolean>>({});
  const [connect, setConnect] = window.ContactConnect.usePrefs();
  const quiet = window.ConnectQuiet.usePref();
  const oneHand = window.MapOneHand.usePref();
  const nearKm: number = window.MapV2Nearby.useRadiusKm();
  const CC = window.MapV2Strings.sheet.cc;
  const meta = app.myProfileMeta;
  // profiles.discoverable is false until the person says otherwise: missing is private, not public
  const open = !!(meta && meta.discoverable);
  const on = (key: string) => {
    if (meta && meta.notificationPrefs && key in meta.notificationPrefs) return meta.notificationPrefs[key] !== false;
    if (key in local) return local[key] !== false;
    return key !== OFF_AT_FIRST;
  };
  const flip = (key: string) => { const next = !on(key); setLocal((was) => Object.assign({}, was, { [key]: next })); app.saveNotificationPref(key, next); };
  const messageFrom = async (from: From) => { if (!(await app.saveMyDetails({ messageFrom: from }))) app.toast(window.MapV2Strings.me.notSaved, 'red'); };

  const sw = (title: string, sub: string, value: boolean, onClick: () => void, hook?: string) => h(Item, { key: title, title, sub, hook }, h(Switch, { on: value, label: title, onClick }));
  const legal = (path: string, title: string, sub: string) => h('a', { className: 'me-line', 'data-setting': 'legal', href: window.CC_ROUTES.legalHref(path) }, h('span', { className: 'me-line-open' }, h('span', null, h('b', null, title), sub ? h('small', null, sub) : null)));
  if (group) {
    const inside: Record<Exclude<Group, ''>, () => React.ReactNode> = {
      account: () => h(React.Fragment, null,
        h('button', { type: 'button', className: 'me-row', 'data-setting': 'session', onClick: () => (app.authed ? app.signOut() : app.showSignIn()) }, h('span', { className: 'me-row-icon', 'aria-hidden': 'true' }, h(window.Icon, { name: app.authed ? 'LogOut' : 'LogIn', size: 20 })), h('span', null, h('b', null, app.authed ? S.signOut : S.signIn))),
        legal('/privacy', S.policy, S.policyWhy), legal('/terms', S.terms, '')),
      notifications: () => NOTICES.map((key) => sw(S.notices[key][0], S.notices[key][1] || window.WORLD.t('screen.settings.weeklyDigest'), on(key), () => flip(key))),
      privacy: () => [
        sw(S.findable, open ? S.findableOn : S.findableOff, open, () => app.setDiscoverable(!open), 'discoverable'),
        sw(S.considering, S.consideringWhy, on('share_considering'), () => flip('share_considering'), 'share-considering'),
        app.myDetails.ready ? h('section', { key: 'from', className: 'me-part', 'data-setting': 'message-from' },
          h('div', { className: 'me-part-head' }, h('div', null, h('h2', null, S.from), h('p', null, S.fromWhy))),
          h(Choice, { stacked: true, label: S.from, value: app.myDetails.messageFrom as string, options: FROM.map((id) => ({ id: id as string, name: S.fromWho[id][0], why: S.fromWho[id][1] })), onPick: (id: string) => messageFrom(id as From) })) : null,
      ],
      connect: () => [
        sw(CC.askEach, CC.askEachDesc, connect.ask, () => setConnect({ ask: !connect.ask })),
        sw(CC.defNotify, '', connect.notify, () => setConnect({ notify: !connect.notify })),
        sw(CC.defCalendar, '', connect.calendar, () => setConnect({ calendar: !connect.calendar })),
        h(Item, { key: 'reminder', title: CC.defReminder }, h('select', { 'data-setting': 'connect-reminder', 'aria-label': CC.defReminder, value: connect.reminder, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setConnect({ reminder: e.target.value }) },
          window.ContactConnect.REMINDERS.map((r: string) => h('option', { key: r, value: r }, CC.reminders[r as keyof typeof CC.reminders])))),
      ],
      map: () => [
        h(Item, { key: 'near', title: S.near, sub: S.nearWhy }, h('select', { 'data-setting': 'nearby-km', 'aria-label': S.near, value: String(nearKm), onChange: (e: React.ChangeEvent<HTMLSelectElement>) => window.MapV2Nearby.setRadiusKm(Number(e.target.value)) },
          window.MapV2Nearby.RADIUS_CHOICES.map((km: number) => h('option', { key: km, value: String(km) }, S.km(km))))),
        sw(S.weekly, S.weeklyWhy, quiet.weekly, () => window.ConnectQuiet.setPref({ weekly: !quiet.weekly })),
        sw(S.soon, S.soonWhy, quiet.soon, () => window.ConnectQuiet.setPref({ soon: !quiet.soon })),
        sw(S.oneHand, S.oneHandWhy, oneHand.on, () => window.MapOneHand.setPref({ on: !oneHand.on })),
        oneHand.on ? h(Item, { key: 'hand', title: S.hand, sub: S.handWhy }, h(Choice, { label: S.hand, value: oneHand.hand as string, options: [{ id: 'left', name: S.left }, { id: 'right', name: S.right }], onPick: (hand: string) => window.MapOneHand.setPref({ hand }) })) : null,
      ],
    };
    const hooks = { notifications: 'notifications', privacy: 'privacy', connect: 'connect-default', map: 'map', account: 'account' };
    return h(window.MePerson.Panel, { key: group, title: S.groups[group], inner: true, onBack: () => setGroup(''), screen: 'settings' },
      h('div', { className: 'me-list', 'data-setting': hooks[group] }, inside[group]()));
  }
  const ons = (list: boolean[]) => S.onOf(list.filter(Boolean).length, list.length);
  const row = (id: Exclude<Group, ''>, icon: string, sub: string) => h(window.MeIdentity.Row, { icon, title: S.groups[id], sub, onClick: () => setGroup(id), hook: { 'data-group': id } });
  return h(window.MePerson.Panel, { key: 'all', title: S.title, why: S.intro, onBack, screen: 'settings', held: true },
    h('div', { className: 'me-list', 'data-settings': '' },
      app.authed ? row('notifications', 'Bell', ons(NOTICES.map(on))) : null,
      app.authed ? row('privacy', 'Shield', ons([open, on('share_considering')])) : null,
      row('connect', 'CalendarCheck', ons([connect.ask, connect.notify, connect.calendar])),
      row('map', 'Map', ons([quiet.weekly, quiet.soon, oneHand.on])),
      h(Look),
      row('account', 'User', app.authed ? S.accountWhy : S.accountGuest)),
    h('p', { className: 'me-copyright', 'data-copyright': '' }, window.CITIZENS.copyright));
}

export const MeSettings = { Settings };
window.MeSettings = MeSettings;
