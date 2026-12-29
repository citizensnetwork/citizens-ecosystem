// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Notifications
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { cx, Avatar, Button, Empty } = window.UI;
const Icon = window.Icon;

// Every Header-based screen carries the SAME top-right account control the
// map and Kingdom Exploration do — one profile entry point, one corner, no
// duplicate in the bottom bar (where its panel used to open off-screen).
// QA 2026-11-25 (CCQA-0008): a long title wraps to two lines instead of being cut, and at
// 400 px or less the screen's own action takes a row of its own under the title (the account control stays in its corner).
function Header({ title, sub, right }: { title: string; sub?: string; right?: any }) {
  return h('div', { className: 'px-4 sm:px-5 pt-5 pb-3 shrink-0 flex flex-wrap items-center gap-x-3 gap-y-3', 'data-cc': 'page-header' },
    h('div', { className: 'flex-1 min-w-0' }, h('h2', { className: 'text-xl text-foreground leading-tight line-clamp-2 break-words font-semibold' }, title), sub && h('p', { className: 'text-sm text-muted-foreground mt-0.5' }, sub)),
    right && h('div', { className: 'shrink-0 max-[400px]:order-last max-[400px]:basis-full', 'data-cc': 'page-header-action' }, right),
    h(window.AccountButton, { variant: 'inline' }));
}

// ── Notifications ──
const NOTIF_ICON = {
  broadcast: ['Megaphone', 'var(--accent-ink)'], friend: ['UserPlus', 'var(--info)'], convince: ['Sparkles', 'var(--plum)'],
  message: ['MessageCircle', 'var(--info)'], idea: ['Lightbulb', 'var(--ok)'], event: ['Calendar', 'var(--warn)'],
  volunteer: ['HeartHandshake', 'var(--ok)'], team: ['Users', 'var(--info)'], admin: ['ShieldCheck', 'var(--accent-ink)'],
  news: ['Newspaper', 'var(--accent-ink)'],
};
function NotificationsPage() {
  const { notifications, markNotifsRead, readNotification, go, realUser, toast, openMessagesPanel } = window.useApp();
  const open = (n) => {
    readNotification(n.id);
    if (n.eventId) go('event', n.updateId ? { id: n.eventId, update: n.updateId } : { id: n.eventId });
    else if (n.convId && openMessagesPanel) openMessagesPanel(n.convId);
    else if (n.convId) go('messages', { convId: n.convId });
    else if (n.contributorId) go('profile', { id: n.contributorId });
    else if (n.placeId) go('place', { id: n.placeId });
    else if (n.kind === 'place_post_waiting') go('dashboard', { tab: 'suggestions' });
    else if (n.kind === 'pop_up_check') go('dashboard');
  };
  return h('div', { className: 'flex-1 flex flex-col overflow-hidden bg-background', 'data-screen': 'notifications' },
    h(Header, { title: 'Notifications', right: h(Button, { variant: 'ghost', size: 'sm', onClick: markNotifsRead }, 'Mark all read') }),
    h('div', { id: 'main-scroll', className: 'flex-1 overflow-y-auto pb-28 md:pb-8' },
      h('div', { className: 'max-w-2xl mx-auto' },
        notifications.length === 0 && h(Empty, { icon: 'Bell', title: 'No notifications yet', sub: 'Broadcasts, messages and event updates land here.' }),
        notifications.map((n) => {
          const [ic, c] = NOTIF_ICON[n.type] || ['Bell', 'var(--accent-ink)'];
          const linked = !!(n.eventId || n.convId || n.contributorId || n.placeId || n.kind === 'place_post_waiting' || n.kind === 'pop_up_check');
          return h('div', { key: n.id, onClick: () => open(n), role: linked ? 'button' : undefined, 'data-notif': n.type,
            className: cx('flex items-start gap-3 px-4 sm:px-5 py-3.5 border-b border-border/50 transition-colors', !n.read && 'bg-accent/30', linked && 'cursor-pointer hover:bg-accent/40') },
            n.photo ? h('div', { className: 'relative shrink-0' }, h(Avatar, { src: n.photo, size: 42, rounded: 'xl' }), h('span', { className: 'absolute -bottom-1 -right-1 w-5 h-5 rounded-full border-2 border-background flex items-center justify-center', style: { background: c } }, h(Icon, { name: ic, size: 9, className: 'text-background' })))
              : h('div', { className: 'w-10 h-10 rounded-xl flex items-center justify-center shrink-0', style: { background: window.UI.tint(c), color: c } }, h(Icon, { name: ic, size: 17 })),
            h('div', { className: 'flex-1 min-w-0' },
              h('p', { className: 'text-sm font-semibold text-foreground leading-snug' }, n.title),
              h('p', { className: 'text-xs text-muted-foreground leading-relaxed mt-0.5' }, n.body),
              // P2-09: a co-host invitation carries its own Accept / Decline (the database checks it is yours to answer)
              n.kind === 'cohost_invite' && n.eventId && h(window.CohostInviteActions, { sb: window.CC_SUPABASE, mine: (realUser && realUser.ownListingIds) || [], eventId: n.eventId, toast, onAnswered: () => readNotification(n.id) }),
              h('p', { className: 'text-xs text-muted-foreground mt-1' }, n.time)),
            !n.read && h('span', { className: 'w-2 h-2 rounded-full bg-gold shrink-0 mt-1.5' }));
        }))));
}

window.NotificationsPage = NotificationsPage;
export { NotificationsPage };
