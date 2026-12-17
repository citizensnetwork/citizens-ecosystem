// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Contributor unified inbox (messaging-followup Q4–Q6).
//  ------------------------------------------------------------------
//  One dashboard surface with filters: Messages · Volunteers · Suggestions ·
//  From Citizens (ops cards). Admin/ops appear as system cards; when a card
//  carries a conversation id, the person can open the optional DM thread.
//  Contributor → citizen outbound stays interacted-only (API unchanged).
//
//  Public surface: window.InboxTab.
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const { useState, useMemo } = React;
  const { Avatar, Button, Empty } = window.UI;
  const Icon = window.Icon;

  const OPS_KINDS = {
    contributor_approved: true,
    contributor_rejected: true,
    admin_elevation_request: true,
    admin_on_behalf_action: true,
    spam_flag: true,
    broadcast_flood: true,
    contributor_type_change_request: true,
  };

  const FILTERS = [
    ['all', 'All'],
    ['messages', 'Messages'],
    ['volunteers', 'Volunteers'],
    ['suggestions', 'Suggestions'],
    ['ops', 'From Citizens'],
  ];

  function InboxTab({ auto, onOpenSuggestions, onOpenVolunteers }) {
    const app = window.useApp();
    const {
      conversations, volunteerApps, notifications, go, openConversation,
      openMessagesPanel, reviewVolunteer, startConversationWith, readNotification,
      activeContributorId, events,
    } = app;
    const [filter, setFilter] = useState('all');

    const myEvents = useMemo(
      () => (events || []).filter((e) => e.organizerId === activeContributorId),
      [events, activeContributorId],
    );
    const myVolunteers = useMemo(
      () => (volunteerApps || []).filter((v) => v.isTeam || myEvents.some((e) => e.id === v.eventId)),
      [volunteerApps, myEvents],
    );
    const pendingVolunteers = myVolunteers.filter((v) => v.status === 'pending');
    const pendingSuggestions = (auto && auto.pending) || [];
    const opsNotifs = useMemo(
      () => (notifications || []).filter((n) => n.kind && OPS_KINDS[n.kind]),
      [notifications],
    );

    const unreadMsgs = (conversations || []).reduce((n, c) => n + (c.unread || 0), 0);
    const badge = (key) => {
      if (key === 'messages') return unreadMsgs;
      if (key === 'volunteers') return pendingVolunteers.length;
      if (key === 'suggestions') return pendingSuggestions.length;
      if (key === 'ops') return opsNotifs.filter((n) => !n.read).length;
      return unreadMsgs + pendingVolunteers.length + pendingSuggestions.length
        + opsNotifs.filter((n) => !n.read).length;
    };

    const show = (key) => filter === 'all' || filter === key;

    const openThread = (convId) => {
      if (openMessagesPanel) openMessagesPanel(convId);
      else if (openConversation) { openConversation(convId); go('messages', { convId }); }
      else go('messages', { convId });
    };

    const filterBar = h('div', { className: 'flex flex-wrap gap-1.5', role: 'tablist', 'aria-label': 'Inbox filters' },
      FILTERS.map(([id, label]) => {
        const n = badge(id);
        return h('button', {
          key: id, type: 'button', role: 'tab', 'aria-selected': filter === id,
          'data-inbox-filter': id,
          className: 'px-3 py-1.5 rounded-full text-xs font-bold border transition-colors '
            + (filter === id ? 'bg-gold/20 border-gold text-gold-dark' : 'bg-card border-border text-muted-foreground hover:text-foreground'),
          onClick: () => setFilter(id),
        }, label, n ? h('span', { className: 'ml-1.5 inline-flex min-w-[1rem] h-4 px-1 items-center justify-center rounded-full bg-gold text-white text-[9px]' }, n) : null);
      }));

    const messagesSection = show('messages') && h('section', { 'data-inbox': 'messages', className: 'space-y-2' },
      h('p', { className: 'text-xs font-bold text-muted-foreground uppercase tracking-widest' }, 'Messages'),
      !(conversations || []).length
        ? h('p', { className: 'text-xs text-muted-foreground px-1' }, 'No conversations yet. Citizens who message you show up here.')
        : (conversations || []).slice(0, filter === 'messages' ? 40 : 5).map((c) => h('button', {
          key: c.id, type: 'button', 'data-inbox-row': 'dm',
          onClick: () => openThread(c.id),
          className: 'w-full flex items-center gap-3 p-3 bg-card rounded-2xl border border-border hover:border-gold/40 transition-all text-left',
        },
          h('div', { className: 'relative' },
            h(Avatar, { src: c.participantPhoto, name: c.participantName, size: 40, rounded: 'xl' }),
            c.unread > 0 && h('span', { className: 'absolute -top-1 -right-1 w-4 h-4 bg-gold text-white text-[8px] font-bold rounded-full flex items-center justify-center' }, c.unread)),
          h('div', { className: 'flex-1 min-w-0' },
            h('p', { className: 'text-sm font-bold text-foreground truncate' }, c.participantName),
            h('p', { className: 'text-xs text-muted-foreground truncate' }, c.lastMessage || '')),
          h('span', { className: 'text-[10px] text-muted-foreground shrink-0' }, c.lastTime || ''),
          c.status === 'pending' && h('span', { className: 'text-[9px] font-bold bg-amber-100 text-amber-700 border border-amber-200 px-1.5 py-0.5 rounded-full shrink-0' }, 'Request'))),
      (conversations || []).length > 5 && filter !== 'messages'
        ? h(Button, { variant: 'outline', className: 'w-full', onClick: () => setFilter('messages') }, 'See all messages')
        : h(Button, { variant: 'outline', className: 'w-full', onClick: () => go('messages') }, 'Open full messages'));

    const volunteersSection = show('volunteers') && h('section', { 'data-inbox': 'volunteers', className: 'space-y-2' },
      h('div', { className: 'flex items-center justify-between gap-2' },
        h('p', { className: 'text-xs font-bold text-muted-foreground uppercase tracking-widest' }, 'Volunteers'),
        onOpenVolunteers ? h('button', { type: 'button', className: 'text-[11px] font-bold text-gold-dark', onClick: onOpenVolunteers }, 'Manager') : null),
      !pendingVolunteers.length
        ? h('p', { className: 'text-xs text-muted-foreground px-1' }, 'No volunteer applications waiting.')
        : pendingVolunteers.slice(0, 8).map((v) => {
          const ev = myEvents.find((e) => e.id === v.eventId);
          return h('div', {
            key: v.id, 'data-inbox-row': 'volunteer',
            className: 'flex items-center gap-3 p-3 bg-card rounded-2xl border border-border',
          },
            h(Avatar, { src: v.photo, name: v.name, size: 40, rounded: 'xl' }),
            h('div', { className: 'flex-1 min-w-0' },
              h('p', { className: 'text-sm font-bold text-foreground truncate' }, v.name),
              h('p', { className: 'text-xs text-muted-foreground truncate' }, (ev && ev.title) || (v.isTeam ? 'Wants to join your team' : 'Volunteer application'))),
            h('div', { className: 'flex gap-1.5 shrink-0' },
              h('button', {
                type: 'button', className: 'px-2.5 py-1.5 rounded-full text-[11px] font-bold border border-border',
                onClick: () => startConversationWith && startConversationWith(v.name, v.photo, false, v.userId),
              }, 'Message'),
              reviewVolunteer ? h('button', {
                type: 'button', className: 'px-2.5 py-1.5 rounded-full text-[11px] font-bold bg-gold text-white',
                onClick: () => reviewVolunteer(v.id, 'approved'),
              }, 'Approve') : null));
        }));

    const suggestionsSection = show('suggestions') && h('section', { 'data-inbox': 'suggestions', className: 'space-y-2' },
      h('p', { className: 'text-xs font-bold text-muted-foreground uppercase tracking-widest' }, 'Suggestions'),
      !pendingSuggestions.length
        ? h('p', { className: 'text-xs text-muted-foreground px-1' }, 'No listing suggestions waiting.')
        : h('button', {
          type: 'button', 'data-inbox-row': 'suggestions',
          className: 'w-full flex items-center gap-3 p-3 bg-card rounded-2xl border border-border hover:border-gold/40 text-left',
          onClick: onOpenSuggestions,
        },
          h('div', { className: 'w-10 h-10 rounded-xl flex items-center justify-center shrink-0', style: { background: '#83610018', color: '#836100' } },
            h(Icon, { name: 'Sparkles', size: 18 })),
          h('div', { className: 'flex-1 min-w-0' },
            h('p', { className: 'text-sm font-bold text-foreground' }, pendingSuggestions.length + ' suggestion' + (pendingSuggestions.length === 1 ? '' : 's') + ' to review'),
            h('p', { className: 'text-xs text-muted-foreground' }, 'Open the Suggestions tab to accept or edit.')),
          h(Icon, { name: 'ChevronRight', size: 15, className: 'text-muted-foreground' })));

    const opsSection = show('ops') && h('section', { 'data-inbox': 'ops', className: 'space-y-2' },
      h('p', { className: 'text-xs font-bold text-muted-foreground uppercase tracking-widest' }, 'From Citizens'),
      h('div', {
        'data-inbox-row': 'ops-card',
        className: 'p-3 rounded-2xl border border-border bg-gradient-to-r from-[#FBF1CC]/60 to-card',
      },
        h('p', { className: 'text-sm font-bold text-foreground' }, 'Operational notes from the Citizens team'),
        h('p', { className: 'text-xs text-muted-foreground mt-1' },
          'Approvals, moderation and on-behalf edits land here as cards. When a note includes a conversation, you can open the optional DM thread.')),
      !opsNotifs.length
        ? h('p', { className: 'text-xs text-muted-foreground px-1' }, 'No team notes right now.')
        : opsNotifs.slice(0, 12).map((n) => h('div', {
          key: n.id, 'data-inbox-row': 'ops',
          className: 'flex items-start gap-3 p-3 bg-card rounded-2xl border border-border' + (n.read ? '' : ' border-gold/40'),
        },
          h('div', { className: 'w-9 h-9 rounded-xl flex items-center justify-center shrink-0', style: { background: '#2563EB18', color: '#2563EB' } },
            h(Icon, { name: 'Shield', size: 16 })),
          h('div', { className: 'flex-1 min-w-0' },
            h('p', { className: 'text-sm font-bold text-foreground' }, n.title || 'Note from Citizens'),
            n.body ? h('p', { className: 'text-xs text-muted-foreground mt-0.5' }, n.body) : null,
            h('div', { className: 'flex flex-wrap gap-2 mt-2' },
              n.convId ? h('button', {
                type: 'button', className: 'text-[11px] font-bold text-gold-dark',
                onClick: () => openThread(n.convId),
              }, 'Open conversation') : null,
              !n.read && readNotification ? h('button', {
                type: 'button', className: 'text-[11px] font-bold text-muted-foreground',
                onClick: () => readNotification(n.id),
              }, 'Mark read') : null)))));

    const empty = filter === 'all'
      && !(conversations || []).length
      && !pendingVolunteers.length
      && !pendingSuggestions.length
      && !opsNotifs.length
      && h(Empty, { icon: 'Inbox', title: 'Inbox is quiet', sub: 'Messages, volunteer applications, suggestions and team notes gather here.' });

    return h('div', { className: 'space-y-4 fade-in', 'data-inbox': 'root' },
      filterBar, messagesSection, volunteersSection, suggestionsSection, opsSection, empty);
  }

  window.InboxTab = InboxTab;
})();
