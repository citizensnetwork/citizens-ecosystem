// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Kingdom Projects · Settings · Notifications
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const W = window.WORLD; // words and categories of this world (engine-world.js)
const F = React.Fragment;
const { useState } = React;
const { cx, Avatar, Button, Field, Input, Textarea, Segmented, Empty } = window.UI;
const Icon = window.Icon;

// Every Header-based screen carries the SAME top-right account control the
// map and Kingdom Exploration do — one profile entry point, one corner, no
// duplicate in the bottom bar (where its panel used to open off-screen).
// QA 2026-11-25 (CCQA-0008): a long title (Kingdom Projects at 390 px) wraps to two lines instead of being cut, and at
// 400 px or less the screen's own action takes a row of its own under the title (the account control stays in its corner).
function Header({ title, sub, right }: { title: string; sub?: string; right?: any }) {
  return h('div', { className: 'px-4 sm:px-5 pt-5 pb-3 shrink-0 flex flex-wrap items-center gap-x-3 gap-y-3', 'data-cc': 'page-header' },
    h('div', { className: 'flex-1 min-w-0' }, h('h2', { className: 'text-xl text-foreground leading-tight line-clamp-2 break-words font-semibold' }, title), sub && h('p', { className: 'text-sm text-muted-foreground mt-0.5' }, sub)),
    right && h('div', { className: 'shrink-0 max-[400px]:order-last max-[400px]:basis-full', 'data-cc': 'page-header-action' }, right),
    h(window.AccountButton, { variant: 'inline' }));
}

// ── Kingdom Projects ──
// Lead-only kickoff scheduler (founder decision: the event exists only once
// the lead picks a real date — voters are then auto-connected).
function ScheduleKickoff({ idea }: { idea: any }) {
  const { scheduleKingdomProject } = window.useApp();
  const [date, setDate] = useState('');
  const [time, setTime] = useState('10:00');
  const [location, setLocation] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = date && time;
  const submit = () => {
    if (!valid || busy) return;
    const start = new Date(date + 'T' + time);
    if (isNaN(start.getTime()) || start < new Date()) return;
    setBusy(true);
    scheduleKingdomProject(idea.id, start.toISOString(), null, location.trim() || null, () => setBusy(false));
  };
  return h('div', { className: 'mt-2 p-3 rounded-xl bg-card border border-gold/30 space-y-2' },
    h('p', { className: 'text-xs font-bold text-gold-dark flex items-center gap-1.5' }, h(Icon, { name: 'CalendarPlus', size: 13 }), 'You lead this project — schedule the kickoff'),
    h('div', { className: 'grid grid-cols-2 gap-2' },
      h('input', { type: 'date', value: date, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDate(e.target.value), className: window.UI.inputCls }),
      h('input', { type: 'time', value: time, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setTime(e.target.value), className: window.UI.inputCls })),
    h(Input, { value: location, onChange: (e) => setLocation(e.target.value), placeholder: 'Kickoff location (optional)' }),
    h(Button, { variant: 'gold', size: 'sm', className: 'w-full', icon: 'Rocket', disabled: !valid || busy, onClick: submit }, busy ? 'Scheduling…' : 'Schedule & connect voters'));
}

function IdeaCard({ idea }: { idea: any }) {
  const { toggleIdeaVote, confirmIdea, realUser, isAdmin, go } = window.useApp();
  const cat = window.DATA.getCategory(idea.category);
  const voted = !!idea.votedByMe;
  const pct = Math.min(100, Math.round((idea.votes / idea.threshold) * 100));
  const confirmed = idea.status === 'confirmed';
  const inProcess = idea.status === 'inProcess';
  const isLead = !!(realUser && idea.projectLeadId === realUser.id);
  return h('div', { className: 'bg-card rounded-2xl border border-border overflow-hidden' },
    h('div', { className: 'p-4' },
      h('div', { className: 'flex items-center justify-between mb-2' },
        h('div', { className: 'flex items-center gap-2' },
          h(Avatar, { src: idea.authorPhoto, name: idea.authorName, size: 24, rounded: 'full' }),
          h('span', { className: 'text-xs text-muted-foreground' }, idea.authorName)),
        h('div', { className: 'flex items-center gap-1.5' },
          idea.tierLabel && h('span', { className: 'px-2 py-0.5 rounded-full text-xs font-bold bg-muted text-muted-foreground' }, idea.tierLabel),
          cat && h('span', { className: 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold', style: { background: window.UI.tint(cat.hex), color: window.UI.catInk(cat.hex) } }, h(Icon, { name: cat.icon, size: 9 }), cat.short))),
      h('h3', { className: 'text-base text-foreground leading-tight mb-1 font-semibold' }, idea.title),
      h('p', { className: 'text-xs text-muted-foreground leading-relaxed mb-3 line-clamp-3' }, idea.description),
      confirmed
        ? h('div', { className: 'flex items-center gap-2 p-2.5 rounded-xl bg-ok/10 text-ok' }, h(Icon, { name: 'CheckCircle2', size: 15 }),
            h('span', { className: 'text-xs font-bold' }, W.t('screen.ideas.confirmed') + (typeof idea.collaborators === 'number' ? ' · ' + idea.collaborators + ' collaborators' : '')))
        : inProcess
          ? h(F, null,
              h('div', { className: 'flex items-center gap-2 p-2.5 rounded-xl bg-warn/10 text-warn' }, h(Icon, { name: 'Hammer', size: 15 }),
                h('span', { className: 'text-xs font-bold' }, 'In Process — goal reached with ' + idea.votes.toLocaleString() + ' votes')),
              idea.associatedEventId
                ? h(Button, { variant: 'soft', size: 'sm', className: 'w-full mt-2', icon: 'Calendar', onClick: () => go('event', { id: idea.associatedEventId }) }, 'View the kickoff event')
                : (isLead && h(ScheduleKickoff, { idea })),
              isAdmin && h(Button, { variant: 'success', size: 'sm', className: 'w-full mt-2', icon: 'CheckCircle2', onClick: () => confirmIdea(idea.id) }, 'Mark as ' + W.t('screen.ideas.confirmed')))
          : h(F, null,
              h('div', { className: 'flex items-center justify-between mb-1' },
                h('span', { className: 'text-xs font-bold text-foreground' }, idea.votes.toLocaleString() + ' of ' + idea.threshold.toLocaleString() + ' votes'),
                h('span', { className: 'text-xs text-muted-foreground' }, pct + '% to goal')),
              h('div', { className: 'h-2 rounded-full bg-muted overflow-hidden mb-3' }, h('div', { className: 'h-full gold-gradient rounded-full transition-all', style: { width: pct + '%' } })),
              h(Button, { variant: voted ? 'success' : 'gold', size: 'sm', className: 'w-full', icon: voted ? 'Check' : 'ThumbsUp', onClick: () => toggleIdeaVote(idea.id) }, voted ? 'Voted to collaborate — tap to undo' : 'Collaborate'))));
}

// Tier ranges mirror the server's validation (spec §4.2): the submitter picks
// an exact goal within the tier's range; the top two tiers are fixed.
// The world's ladder of goals (configuration `ideas.tiers`).
const IDEA_TIERS = (W.configuration.ideas ? W.configuration.ideas.tiers : []).map((t) => ({ id: t.id, label: t.label, min: t.min, max: t.max, fixed: t.fixed }));
// The goal a new idea starts on: "community" where the ladder has it, else its first goal.
const START_TIER = (IDEA_TIERS.find((t) => t.id === 'community') || IDEA_TIERS[0] || {}).id;
function IdeaComposer({ onClose }: { onClose: Fn }) {
  const { submitIdea } = window.useApp();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [tierId, setTierId] = useState(START_TIER);
  const [threshold, setThreshold] = useState(50);
  const [busy, setBusy] = useState(false);
  const tier = IDEA_TIERS.find((t) => t.id === tierId);
  const goal = tier.fixed ? tier.min : Math.min(tier.max, Math.max(tier.min, threshold));
  const valid = title.trim().length >= 3 && description.trim().length >= 10;
  const pickTier = (t) => { setTierId(t.id); setThreshold(t.fixed ? t.min : Math.min(t.max, Math.max(t.min, threshold))); };
  const submit = () => {
    if (!valid || busy) return;
    setBusy(true);
    submitIdea({ title: title.trim(), description: description.trim(), category, tier: tierId, tierLabel: tier.label, voteThreshold: goal },
      (ok) => { setBusy(false); if (ok) onClose(); });
  };
  return h('div', { className: 'bg-card rounded-2xl border border-gold/40 p-4 space-y-4' },
    h('div', { className: 'flex items-center justify-between' },
      h('p', { className: 'text-sm font-bold text-foreground flex items-center gap-2' }, h(Icon, { name: 'Lightbulb', size: 15, className: 'text-gold-dark' }), 'Suggest a need'),
      h('button', { onClick: onClose, className: 'w-7 h-7 rounded-lg hover:bg-accent/60 flex items-center justify-center text-muted-foreground' }, h(Icon, { name: 'X', size: 15 }))),
    h(Field, { label: 'Title' }, h(Input, { value: title, onChange: (e) => setTitle(e.target.value), placeholder: 'What should we build together?' })),
    h(Field, { label: 'Description' }, h(Textarea, { value: description, rows: 3, onChange: (e) => setDescription(e.target.value), placeholder: 'Describe the need, the vision, and what collaboration looks like…' })),
    h(Field, { label: 'Category' },
      h('div', { className: 'flex flex-wrap gap-1.5' }, window.DATA.EVENT_CATEGORIES.map((c) =>
        h('button', { key: c.id, onClick: () => setCategory(category === c.id ? '' : c.id), className: cx('min-h-[44px] px-3 rounded-full text-xs font-semibold border transition-colors', category === c.id ? 'border-gold-dark bg-accent text-foreground' : 'border-border bg-card text-muted-foreground'), 'aria-pressed': category === c.id ? 'true' : 'false' }, c.short)))),
    h(Field, { label: 'Project tier' },
      h('div', { className: 'flex flex-wrap gap-1.5' }, IDEA_TIERS.map((t) =>
        h('button', { key: t.id, onClick: () => pickTier(t), className: cx('px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors', tierId === t.id ? 'gold-gradient border-transparent' : 'border-border text-muted-foreground hover:border-gold/40') }, t.label)))),
    h(Field, { label: 'Vote goal — ' + goal.toLocaleString() + ' votes' + (tier.fixed ? ' (fixed for this tier)' : '') },
      tier.fixed
        ? h('p', { className: 'text-xs text-muted-foreground' }, tier.label + ' projects always require ' + tier.min.toLocaleString() + ' votes and are reviewed by an admin once reached.')
        : h('input', { type: 'range', min: tier.min, max: tier.max, value: goal, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setThreshold(Number(e.target.value)), className: 'w-full accent-gold' })),
    h(Button, { variant: 'gold', className: 'w-full', icon: 'Send', disabled: !valid || busy, onClick: submit }, busy ? 'Sending…' : 'Suggest this need'));
}

/** nav.params.tab: opened at one of its lists (Do's "See what became of others", lets.tsx). */
function CommunityPage() {
  const { ideas, nav } = window.useApp();
  const [tab, setTab] = useState((nav && nav.params && nav.params.tab) || 'voting');
  const [composing, setComposing] = useState(false);
  const map = { voting: 'voting', process: 'inProcess', confirmed: 'confirmed' };
  const list = ideas.filter((i) => i.status === map[tab]);
  return h('div', { className: 'flex-1 flex flex-col overflow-hidden bg-background', 'data-screen': 'community' },
    h(Header, { title: W.t('screen.ideas.title'), sub: W.t('screen.ideas.subtitle'),
      right: h(Button, { variant: 'gold', size: 'sm', icon: 'Plus', onClick: () => setComposing((c) => !c) }, 'Suggest a need') }),
    h('div', { className: 'px-4 sm:px-5 py-3 border-b border-border' }, h(Segmented, { options: [{ value: 'voting', label: 'Voting Now' }, { value: 'process', label: 'In Process' }, { value: 'confirmed', label: 'Confirmed' }], value: tab, onChange: setTab })),
    h('div', { id: 'main-scroll', className: 'flex-1 overflow-y-auto pb-28 md:pb-8 px-4 sm:px-5 py-4' },
      h('div', { className: 'max-w-2xl mx-auto space-y-4 fade-in' },
        composing && h(IdeaComposer, { onClose: () => setComposing(false) }),
        // How a need becomes a Kingdom Project (founder, 2026-11-04: "Suggest a need" IS this feature). The steps are
        // what the code does: votes to the goal (migration 130), voters told + the author leads + a real kickoff date
        // + voters auto-connected (migration 132), larger tiers reviewed by an admin first.
        tab === 'voting' && h('div', { className: 'p-3 rounded-2xl bg-card border border-border text-foreground mb-1 space-y-2', 'data-kp-explainer': '' },
          h('div', { className: 'flex items-start gap-2' },
            h(Icon, { name: 'Info', size: 15, className: 'shrink-0 mt-0.5' }),
            h('p', { className: 'text-xs font-bold leading-relaxed' }, 'See a need in your community? Suggest it and let others rally around it.')),
          h('ol', { className: 'text-xs leading-relaxed space-y-1 pl-6 list-decimal' },
            h('li', null, 'People vote to collaborate until the goal is reached. Larger ideas are reviewed by an admin first.'),
            h('li', null, 'It becomes ' + W.term('ideaProject', 'a') + ' and everyone who voted is told. Whoever suggested it leads it: they pick the kickoff date, and the voters are connected.')),
          h('p', { className: 'text-xs leading-relaxed pl-6' }, 'Voting polls also appear on the Discover map.')),
        list.length === 0 ? h(Empty, { icon: 'Lightbulb', title: 'Nothing here yet', sub: tab === 'voting' ? 'Be the first — suggest a need in your community.' : undefined }) : list.map((i) => h(IdeaCard, { key: i.id, idea: i })))));
}

// ── Notifications ──
const NOTIF_ICON = {
  broadcast: ['Radio', 'var(--accent-ink)'], friend: ['UserPlus', 'var(--info)'], convince: ['Sparkles', 'var(--plum)'],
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

window.CommunityPage = CommunityPage;
window.NotificationsPage = NotificationsPage;
export { CommunityPage, NotificationsPage };
