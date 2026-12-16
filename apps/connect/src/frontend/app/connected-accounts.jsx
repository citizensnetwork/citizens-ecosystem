// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Connected accounts (Dashboard › Profile), Phase 1: YouTube.
//  ------------------------------------------------------------------
//  The owner pastes their channel's link, their @handle, or a link to any of their videos. Connect's server finds
//  the channel with ONE server key (the organiser never sees or makes a key) and reads its public videos once a day,
//  so the public listing can show "Latest videos" and a "Live" chip. With Automatic updates on, the owner can also
//  have upcoming livestreams suggested as events (they wait in the Suggestions tab, like every other suggestion).
//
//  Who sees what (decided by the founder): the OWNER manages; an editor or viewer only sees the status. The server
//  enforces it (GET /api/contributor/<slug>/social-accounts says can_manage); this file only hides what would be refused.
//  Nothing here is HTML from YouTube: titles render as text and links go through window.UI.safeUrl.
//
//  Public surface: window.ConnectedAccountsCard({ slug, auto, onChanged }).
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const { useState, useEffect, useCallback, useRef } = React;
  const { cx, Button, Input, Toggle, safeUrl } = window.UI;
  const Icon = window.Icon;

  const SOON = [
    { key: 'instagram', label: 'Instagram', icon: 'BrandInstagram' },
    { key: 'facebook', label: 'Facebook', icon: 'BrandFacebook' },
    { key: 'tiktok', label: 'TikTok', icon: 'BrandTikTok' },
  ];

  async function call(slug, opts) {
    const qs = opts && opts.method === 'DELETE' ? '?platform=youtube' : '';
    try {
      const res = await window.authedFetch('/api/contributor/' + encodeURIComponent(slug) + '/social-accounts' + qs, opts);
      const body = await res.json().catch(() => ({}));
      return { ok: res.ok, body };
    } catch (e) {
      return { ok: false, body: {} };
    }
  }

  function ConnectedAccountsCard({ slug, auto, onChanged }) {
    const { toast } = window.useApp();
    const [state, setState] = useState({ status: 'loading', data: null });
    const [input, setInput] = useState('');
    const [changing, setChanging] = useState(false);
    const [confirmOff, setConfirmOff] = useState(false);
    const [busy, setBusy] = useState(false);
    const alive = useRef(true);
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

    const load = useCallback(async () => {
      if (!slug) return;
      const r = await call(slug);
      if (!alive.current) return;
      setState(r.ok ? { status: 'ready', data: r.body } : { status: 'error', data: null });
    }, [slug]);
    // Pausing Automatic updates switches the livestream source off on the server: read the card again when the level changes.
    const level = auto && auto.settings ? auto.settings.level : null;
    useEffect(() => { load(); }, [load, level]);

    // Me > Settings > Connected accounts opens this tab and leaves a one-time note: bring the card into view once it has drawn.
    const box = useRef(null);
    const ready = state.status !== 'loading';
    useEffect(() => {
      if (!ready || !box.current) return;
      let want = null;
      try { want = sessionStorage.getItem('cc-focus'); if (want === 'connected-accounts') sessionStorage.removeItem('cc-focus'); } catch (e) { return; }
      if (want === 'connected-accounts') box.current.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, [ready]);

    const act = async (opts, okMessage) => {
      if (busy) return false;
      setBusy(true);
      const r = await call(slug, opts);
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

    const connect = async (ref) => {
      const value = String(ref || '').trim();
      if (!value) return;
      if (await act({ method: 'POST', body: JSON.stringify({ platform: 'youtube', input: value }) }, 'Your YouTube channel is connected.')) {
        setInput('');
        setChanging(false);
      }
    };

    const shell = (children) => h('div', { ref: box, className: 'bg-card rounded-2xl border border-border p-4 space-y-4 fade-in scroll-mt-4', 'data-card': 'connected-accounts' },
      h('div', { className: 'flex items-start gap-2.5' },
        h('div', { className: 'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-accent text-gold-dark' }, h(Icon, { name: 'Link', size: 17 })),
        h('div', null,
          h('p', { className: 'text-sm font-bold text-foreground leading-tight' }, 'Connected accounts'),
          h('p', { className: 'text-xs text-muted-foreground mt-0.5 leading-relaxed' },
            'Connect your channels once and your listing shows your latest videos and when you are live. No passwords and no keys: we only read what you have already made public.'))),
      children);

    if (state.status === 'loading') return shell(h('p', { className: 'text-xs text-muted-foreground' }, 'Loading your connected accounts…'));
    if (state.status === 'error') {
      return shell(h('div', { className: 'flex items-center gap-3' },
        h('p', { className: 'text-xs text-muted-foreground flex-1' }, 'Your connected accounts could not be loaded.'),
        h(Button, { variant: 'outline', size: 'sm', icon: 'RefreshCw', onClick: () => { setState({ status: 'loading', data: null }); load(); } }, 'Try again')));
    }

    const d = state.data;
    const yt = d.youtube;
    const manage = !!d.can_manage;
    const channelHref = yt ? safeUrl(yt.url) : null;
    const pasteBox = (onCancel) => h('div', { className: 'space-y-2' },
      h('div', { className: 'flex flex-col sm:flex-row gap-2' },
        h(Input, {
          value: input, onChange: (e) => setInput(e.target.value), 'aria-label': 'Your YouTube channel',
          placeholder: 'https://www.youtube.com/@yourchannel', className: 'flex-1',
          onKeyDown: (e) => { if (e.key === 'Enter') connect(input); },
        }),
        h(Button, { variant: 'gold', size: 'sm', icon: 'Check', disabled: busy || !input.trim(), onClick: () => connect(input) }, busy ? 'Connecting…' : 'Connect'),
        onCancel && h(Button, { variant: 'outline', size: 'sm', disabled: busy, onClick: onCancel }, 'Cancel')),
      h('p', { className: 'text-[11px] text-muted-foreground leading-relaxed' },
        'Paste your channel link, your @handle, or a link to any of your videos. We find the channel for you.'));

    const youtubeRow = h('div', { className: 'p-3 rounded-xl border border-border bg-white/60 space-y-3', 'data-account': 'youtube' },
      h('div', { className: 'flex items-center gap-3' },
        h('span', { className: 'w-9 h-9 rounded-lg bg-accent flex items-center justify-center shrink-0' }, h(Icon, { name: 'BrandYouTube', size: 16, className: 'text-gold-dark' })),
        h('div', { className: 'flex-1 min-w-0' },
          h('p', { className: 'text-sm font-semibold text-foreground' }, 'YouTube'),
          yt
            ? h('p', { className: 'text-xs text-muted-foreground truncate' },
                channelHref
                  ? h('a', { href: channelHref, target: '_blank', rel: 'noopener noreferrer', className: 'underline decoration-dotted' }, yt.title || yt.handle || 'Your channel')
                  : (yt.title || yt.handle || 'Your channel'),
                yt.handle && yt.title ? ' · ' + yt.handle : '')
            : h('p', { className: 'text-xs text-muted-foreground' }, d.configured ? 'Not connected' : 'Coming soon')),
        yt && h('span', { className: cx('shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold', yt.status === 'needs_attention' ? 'bg-[#FEE2E2] text-[#DC2626]' : 'bg-[#DCFCE7] text-[#16A34A]') },
          yt.status === 'needs_attention' ? 'Needs attention' : 'Connected')),
      yt && h('p', { className: 'text-[11px] text-muted-foreground' },
        window.CC_AUTOMATION_HELPERS.timeAgo(yt.last_synced_at) + (yt.last_status ? ' · ' + yt.last_status : '')),
      yt && yt.status === 'needs_attention' && h('p', { className: 'text-[11px] text-[#DC2626] leading-relaxed' },
        'We could not find this channel any more. If it moved or was renamed, paste its new link with "Change channel".'),

      // Owner: connect, change, refresh, disconnect
      manage && !yt && d.configured && pasteBox(null),
      manage && yt && changing && pasteBox(() => { setChanging(false); setInput(''); }),
      manage && yt && !changing && !confirmOff && h('div', { className: 'flex flex-wrap gap-2' },
        h(Button, { variant: 'outline', size: 'sm', icon: 'RefreshCw', disabled: busy || !d.configured, onClick: () => connect(yt.url) }, 'Refresh now'),
        h(Button, { variant: 'outline', size: 'sm', icon: 'Pencil', disabled: busy, onClick: () => setChanging(true) }, 'Change channel'),
        h(Button, { variant: 'ghost', size: 'sm', icon: 'Unlink', disabled: busy, onClick: () => setConfirmOff(true) }, 'Disconnect')),
      manage && yt && confirmOff && h('div', { className: 'p-3 rounded-xl border border-border bg-card space-y-2' },
        h('p', { className: 'text-xs text-foreground leading-relaxed' }, 'Disconnecting removes your videos from your listing and stops suggesting your livestreams. Events you already published stay. Disconnect?'),
        h('div', { className: 'flex gap-2' },
          h(Button, { variant: 'danger', size: 'sm', disabled: busy, onClick: async () => { if (await act({ method: 'DELETE' }, 'YouTube is disconnected.')) setConfirmOff(false); } }, 'Disconnect'),
          h(Button, { variant: 'outline', size: 'sm', onClick: () => setConfirmOff(false) }, 'Keep it'))),

      // Owner: livestreams as suggested events (needs Automatic updates on; the server checks it again)
      manage && yt && h(Toggle, {
        checked: !!yt.livestreams,
        disabled: busy || (!d.automation_on && !yt.livestreams),
        onChange: (v) => act({ method: 'PATCH', body: JSON.stringify({ platform: 'youtube', livestreams: v }) },
          v ? 'Your upcoming livestreams will be suggested as events.' : 'Livestreams will no longer be suggested.'),
        label: 'Suggest my upcoming livestreams as events',
        desc: d.automation_on
          ? 'Each scheduled livestream waits in your Suggestions tab for your yes (or is published for you, if you chose that below).'
          : 'Turn on Automatic updates further down this page first.',
      }),
      !manage && yt && h('p', { className: 'text-[11px] text-muted-foreground' },
        yt.livestreams ? 'Upcoming livestreams are suggested as events.' : 'Livestreams are not suggested as events.'));

    return shell([
      h('div', { key: 'yt' }, youtubeRow),
      h('div', { key: 'soon', className: 'flex flex-wrap gap-2', 'aria-label': 'Coming soon' },
        SOON.map((p) => h('span', { key: p.key, className: 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-border bg-white/60 text-[11px] text-muted-foreground' },
          h(Icon, { name: p.icon, size: 12 }), p.label + ' · coming soon'))),
      !manage && h('p', { key: 'who', className: 'text-xs text-muted-foreground' }, 'Only the listing\'s owner can connect or change accounts.'),
    ]);
  }

  window.ConnectedAccountsCard = ConnectedAccountsCard;
})();
