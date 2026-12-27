// ════════════════════════════════════════════════════════════════════
//  Citizens — the block the crown opens (founder, 2026-12-27)
//  ------------------------------------------------------------------
//  Every crown at the top left opens it, where the crown stands. First the app you are in, then the others, then a line and your own
//  round buttons: your profile, and the portal and the admin panel for whoever has them.
//
//    open(home)   what every crown calls. `home` is what that crown did before (the map, with everything put back): the app you are in does it now
//    Host         draws the block, once, over everything (shell.tsx)
//
//  The apps are never written here: window.CITIZENS has them from @citizens/ecosystem (engine-world.js), also which one this is, so the
//  same block works in any Citizens app. One that isn't built yet says "Soon" and leads to its own page on the front door.
//  Words: MapV2Strings.crown. Styles: assets/connect-shell.css, "The crown's block".
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect, useRef } = React;
const S = () => window.MapV2Strings.crown;

/** What the block asks of the app's store (store.tsx). */
interface App {
  go: (page: string, params?: Record<string, unknown>) => void;
  authed: boolean;
  user: { name?: string; profilePhoto?: string } | null;
  isAdmin: boolean;
  isContributor: boolean;
  isPendingApplicant: boolean;
  listingRole: string | null;
}
export interface CitizensApp { slug: string; href: string; soon: boolean }

const ICON: Record<string, string> = { connect: 'MapPin', vision: 'Eye', wear: 'Shirt', learn: 'BookOpen', play: 'Gamepad2', move: 'Footprints', impact: 'HeartHandshake' };
const iconOf = (slug: string) => ICON[slug] || 'Sparkles';
const nameOf = (slug: string) => slug.charAt(0).toUpperCase() + slug.slice(1);
/** Inside the phone app another app opens in the browser, not in place of this one. */
const inPhoneApp = () => !!(window.CapCore && window.CapCore.isNativePlatform && window.CapCore.isNativePlatform());
/** The one on screen first, then the ones that are open, then the ones still coming. */
function appsHere(): CitizensApp[] {
  const { here, apps } = window.CITIZENS;
  const rank = (a: CitizensApp) => (a.slug === here ? 0 : a.soon ? 2 : 1);
  return apps.slice().sort((a, b) => rank(a) - rank(b));
}
/** The round buttons this person has. The same rules as the account menu (shell.tsx, ProfilePanel). */
function mine(app: App): { page: string; label: string; icon: string }[] {
  const W = S();
  const out = [{ page: 'profile', label: W.profile, icon: 'User' }];
  if (app.isContributor || app.listingRole === 'editor' || app.listingRole === 'viewer') out.push({ page: 'dashboard', label: W.portal, icon: 'LayoutDashboard' });
  else if (app.isPendingApplicant) out.push({ page: 'dashboard', label: W.application, icon: 'Clock' });
  if (app.isAdmin) out.push({ page: 'admin', label: W.admin, icon: 'Shield' });
  return out;
}

function Block({ home, onClose }: { home: () => void; onClose: () => void }) {
  const app: App = window.useApp();
  const W = S();
  const card = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  window.DoKit.useDialog(card, first, onClose);
  const { here } = window.CITIZENS;
  const after = (then: () => void) => () => { onClose(); then(); };
  const tile = (a: CitizensApp) => [
    h('span', { key: 'i', 'data-crown': 'icon', 'aria-hidden': 'true' }, h(window.Icon, { name: iconOf(a.slug), size: 24 })),
    h('b', { key: 'n' }, nameOf(a.slug)),
    a.soon ? h('small', { key: 's' }, W.soon) : null,
  ];
  return ReactDOM.createPortal(h('div', { 'data-crown': 'scrim', 'data-overlay': '', onClick: (e: React.MouseEvent<HTMLDivElement>) => { if (e.target === e.currentTarget) onClose(); } },
    h('div', { ref: card, 'data-crown': 'block', role: 'dialog', 'aria-modal': 'true', 'aria-label': W.title },
      h('ul', { 'data-crown': 'apps', 'aria-label': W.apps }, appsHere().map((a) => h('li', { key: a.slug, 'data-app': a.slug, 'data-soon': a.soon ? '' : undefined },
        a.slug === here ? h('button', { ref: first, type: 'button', 'aria-current': 'true', 'aria-label': W.home(nameOf(a.slug)), onClick: after(home) }, tile(a))
          : h('a', { href: a.href, target: inPhoneApp() ? '_blank' : undefined, rel: 'noopener', onClick: onClose }, tile(a))))),
      h('ul', { 'data-crown': 'mine', 'aria-label': W.mine }, mine(app).map((m) => h('li', { key: m.page },
        h('button', { type: 'button', 'data-page': m.page, onClick: after(() => app.go(m.page, {})) },
          h('span', { 'data-crown': 'round', 'aria-hidden': 'true' }, m.page === 'profile' && app.authed && app.user
            ? h(window.UI.Avatar, { src: app.user.profilePhoto || '', name: app.user.name || '', size: 52 }) : h(window.Icon, { name: m.icon, size: 22 })),
          h('b', null, m.label))))))), document.body);
}

let show: ((home: () => void) => void) | null = null;
function open(home: () => void) { if (show) show(home); else home(); }
function Host() {
  const [home, setHome] = useState<(() => void) | null>(null);
  useEffect(() => {
    show = (then) => setHome(() => then);
    return () => { show = null; };
  }, []);
  return home ? h(Block, { home, onClose: () => setHome(null) }) : null;
}

export const CrownBlock = { open, Host, appsHere, mine };
window.CrownBlock = CrownBlock;
