// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Floating messages panel (Slice B)
//  ------------------------------------------------------------------
//  Message CTAs open this panel with a thread selected. Full /messages
//  remains for deep links. Public: window.MessagesPanelHost.
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const { useEffect } = React;
  const { cx, Avatar, Empty } = window.UI;
  const Icon = window.Icon;
  const useBackGuard = window.useBackGuard || function () {};

  function MessagesPanel() {
    const app = window.useApp();
    const {
      conversations, messagesPanelOpen, messagesPanelConvId,
      closeMessagesPanel, openMessagesPanel, openConversation, go,
    } = app;
    useBackGuard(!!messagesPanelOpen, closeMessagesPanel);

    useEffect(() => {
      if (!messagesPanelOpen || !messagesPanelConvId) return;
      openConversation(messagesPanelConvId);
    }, [messagesPanelOpen, messagesPanelConvId, openConversation]);

    useEffect(() => {
      const onOpen = (ev) => {
        const id = ev && ev.detail && ev.detail.conversationId;
        if (typeof id === 'string' && id) openMessagesPanel(id);
      };
      window.addEventListener('cc:open-message-thread', onOpen);
      return () => window.removeEventListener('cc:open-message-thread', onOpen);
    }, [openMessagesPanel]);

    if (!messagesPanelOpen) return null;

    const active = conversations.find((c) => c.id === messagesPanelConvId) || null;
    const Thread = window.CCMessages && window.CCMessages.Thread;

    return h('div', {
      className: 'fixed z-[160] inset-x-0 bottom-0 md:inset-x-auto md:right-4 md:bottom-4 md:w-[420px] md:max-w-[calc(100vw-2rem)] flex flex-col bg-background border border-border md:rounded-2xl shadow-2xl overflow-hidden',
      style: { height: 'min(72vh, 640px)', maxHeight: 'calc(100dvh - 1rem)' },
      'data-messages-panel': '',
      role: 'dialog',
      'aria-label': 'Messages',
    },
      h('div', { className: 'px-4 py-3 border-b border-border glass-strong flex items-center gap-2 shrink-0' },
        h('span', { className: 'w-8 h-8 rounded-xl gold-gradient flex items-center justify-center' },
          h(Icon, { name: 'MessageCircle', size: 15, className: 'text-white' })),
        h('h2', { className: 'flex-1 text-sm font-bold text-foreground' }, active ? active.participantName : 'Messages'),
        h('button', {
          type: 'button',
          className: 'text-[11px] font-semibold text-gold-dark hover:underline min-h-[44px] px-1',
          onClick: () => { closeMessagesPanel(); go('messages', active ? { convId: active.id } : {}); },
        }, 'Open full'),
        h('button', {
          type: 'button',
          className: 'w-9 h-9 rounded-lg hover:bg-accent/60 flex items-center justify-center text-muted-foreground',
          onClick: closeMessagesPanel,
          'aria-label': 'Close messages',
        }, h(Icon, { name: 'X', size: 16 }))),
      h('div', { className: 'flex-1 flex min-h-0' },
        h('div', { className: cx('flex flex-col min-h-0 border-r border-border', active ? 'hidden sm:flex sm:w-40 shrink-0' : 'flex flex-1') },
          h('div', { className: 'flex-1 overflow-y-auto' },
            conversations.length === 0 && h('p', { className: 'text-center text-xs text-muted-foreground py-8 px-3' }, 'No conversations yet.'),
            conversations.map((c) => h('button', {
              key: c.id,
              type: 'button',
              onClick: () => openMessagesPanel(c.id),
              className: cx('w-full flex items-center gap-2 px-3 py-2.5 border-b border-border/50 text-left',
                active && active.id === c.id ? 'bg-accent/60' : 'hover:bg-accent/30'),
            },
              h(Avatar, { src: c.participantPhoto, name: c.participantName, size: 32, rounded: 'xl' }),
              h('div', { className: 'flex-1 min-w-0' },
                h('p', { className: 'text-xs font-bold text-foreground truncate' }, c.participantName),
                h('p', { className: cx('text-[10px] truncate', c.unread ? 'text-foreground font-medium' : 'text-muted-foreground') }, c.lastMessage)),
              c.unread > 0 && h('span', { className: 'w-4 h-4 bg-gold text-white text-[8px] font-bold rounded-full flex items-center justify-center shrink-0' }, c.unread))))),
        active && Thread
          ? h('div', { className: 'flex-1 flex flex-col min-h-0 min-w-0' },
              h(Thread, { conv: active, onBack: () => openMessagesPanel(null) }))
          : h('div', { className: 'hidden sm:flex flex-1 items-center justify-center' },
              h(Empty, { icon: 'MessageCircle', title: 'Select a conversation', sub: 'Message organisers and fellow citizens.' }))));
  }

  function MessagesPanelHost() {
    return h(MessagesPanel);
  }

  window.MessagesPanelHost = MessagesPanelHost;
})();
