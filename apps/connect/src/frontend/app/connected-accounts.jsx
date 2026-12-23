// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Connected accounts (Dashboard › Social): YouTube (Phase 1), Facebook + Instagram (Phase 2), TikTok (Phase 3).
//  ------------------------------------------------------------------
//  The owner pastes their channel's link, their @handle, or a link to any of their videos. Connect's server finds
//  the channel with ONE server key (the organiser never sees or makes a key) and reads its public videos once a day,
//  so the public listing can show "Latest videos" and a "Live" chip. With Automatic updates on, the owner can also
//  have upcoming livestreams suggested as events (they wait in the Suggestions tab, like every other suggestion).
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
//  Who sees what (decided by the founder): the OWNER manages; an editor or viewer only sees the status. The server
//  enforces it (GET /api/contributor/<slug>/social-accounts says can_manage); this file only hides what would be refused.
//  Nothing here is HTML from YouTube, Meta or TikTok: titles render as text and links go through window.UI.safeUrl.
//
//  Each account also lists its latest items with a tick for "shows on the map" (migration 213): the owner decides what the
//  Explore pull-up shows; the page and the Socials tab keep all of them.
//
//  Public surface: window.ConnectedAccountsCard({ slug, auto, onChanged }).
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const { useState, useEffect, useCallback, useRef } = React;
  const { cx, Button, Input, Toggle, safeUrl } = window.UI;
  const Icon = window.Icon;

  const META_SOON = [
    { key: 'instagram', label: 'Instagram', icon: 'BrandInstagram' },
    { key: 'facebook', label: 'Facebook', icon: 'BrandFacebook' },
  ];
  const SOON = [{ key: 'tiktok', label: 'TikTok', icon: 'BrandTikTok' }];

  // What Facebook's return trip says (lib/social/metaFlow.ts). Read once and taken out of the address bar, so a
  // refresh or a shared link never repeats it.
  const RETURN_MESSAGES = {
    pick: ['Facebook is connected. Now choose the Page for your listing.', 'green'],
    none: ['Facebook did not share any Pages with Citizens. Connect again and tick your Page when Facebook asks.', 'red'],
    cancelled: ['Facebook was not connected.', null],
    error: ['Connecting Facebook did not work. Please try again.', 'red'],
    tiktok: ['TikTok is connected.', 'green'],
    'tiktok-scopes': ['TikTok was not connected: Citizens needs every permission TikTok asked about. Connect again and leave them all ticked.', 'red'],
    'tiktok-cancelled': ['TikTok was not connected.', null],
    'tiktok-error': ['Connecting TikTok did not work. Please try again.', 'red'],
  };
  let returned = null;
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

  async function call(slug, opts, platform) {
    const qs = opts && opts.method === 'DELETE' ? '?platform=' + encodeURIComponent(platform || 'youtube') : '';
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
      if (want === 'connected-accounts' || returned) box.current.scrollIntoView({ block: 'start', behavior: 'smooth' });
      if (returned) {
        const [message, tone] = RETURN_MESSAGES[returned];
        returned = null;
        toast(message, tone || undefined);
      }
    }, [ready]);

    const act = async (opts, okMessage, platform) => {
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

    const connect = async (ref) => {
      const value = String(ref || '').trim();
      if (!value) return;
      if (await act({ method: 'POST', body: JSON.stringify({ platform: 'youtube', input: value }) }, 'Your YouTube channel is connected.')) {
        setInput('');
        setChanging(false);
      }
    };

    // "Connect with Facebook": the server answers with Facebook's address (and binds it to this browser); we go there.
    const startMeta = async () => {
      if (busy) return;
      setBusy(true);
      const r = await call(slug, { method: 'POST', body: JSON.stringify({ platform: 'meta', action: 'start' }) });
      const url = r.ok && r.body && typeof r.body.url === 'string' && r.body.url.indexOf('https://www.facebook.com/') === 0 ? r.body.url : null;
      if (!url) {
        if (alive.current) setBusy(false);
        toast((r.body && r.body.error) || 'Connecting Facebook did not work. Please try again.', 'red');
        return;
      }
      window.location.assign(url);
    };

    // "Connect with TikTok": the same round trip, to TikTok's own login page.
    const startTikTok = async () => {
      if (busy) return;
      setBusy(true);
      const r = await call(slug, { method: 'POST', body: JSON.stringify({ platform: 'tiktok', action: 'start' }) });
      const url = r.ok && r.body && typeof r.body.url === 'string' && r.body.url.indexOf('https://www.tiktok.com/') === 0 ? r.body.url : null;
      if (!url) {
        if (alive.current) setBusy(false);
        toast((r.body && r.body.error) || 'Connecting TikTok did not work. Please try again.', 'red');
        return;
      }
      window.location.assign(url);
    };

    const shell = (children) => h('div', { ref: box, className: 'bg-card rounded-2xl border border-border p-4 space-y-4 fade-in scroll-mt-4', 'data-card': 'connected-accounts' },
      h('div', { className: 'flex items-start gap-2.5' },
        h('div', { className: 'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-accent text-gold-dark' }, h(Icon, { name: 'Link', size: 17 })),
        h('div', null,
          h('p', { className: 'text-sm font-bold text-foreground leading-tight' }, 'Connected accounts'),
          h('p', { className: 'text-xs text-muted-foreground mt-0.5 leading-relaxed' },
            'Connect your accounts once and your listing shows your latest videos and posts, and when you are live. No passwords and no keys: we only read what you have already made public.'))),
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
          h(Button, { variant: 'danger', size: 'sm', disabled: busy, onClick: async () => { if (await act({ method: 'DELETE' }, 'YouTube is disconnected.', 'youtube')) setConfirmOff(false); } }, 'Disconnect'),
          h(Button, { variant: 'outline', size: 'sm', onClick: () => setConfirmOff(false) }, 'Keep it'))),

      yt && h(ExploreChoice, { platform: 'youtube', account: yt, manage, busy, act }),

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

    const soon = (d.meta_configured ? [] : META_SOON).concat(d.tiktok_configured ? [] : SOON);
    return shell([
      h('div', { key: 'yt' }, youtubeRow),
      d.meta_configured && h(MetaBlock, { key: 'meta', d, manage, busy, act, startMeta }),
      d.tiktok_configured && h(TikTokBlock, { key: 'tiktok', d, manage, busy, act, startTikTok }),
      soon.length > 0 && h('div', { key: 'soon', className: 'flex flex-wrap gap-2', 'aria-label': 'Coming soon' },
        soon.map((p) => h('span', { key: p.key, className: 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-border bg-white/60 text-[11px] text-muted-foreground' },
          h(Icon, { name: p.icon, size: 12 }), p.label + ' · coming soon'))),
      !manage && h('p', { key: 'who', className: 'text-xs text-muted-foreground' }, 'Only the listing\'s owner can connect or change accounts.'),
      h(LegalLinks, { key: 'legal' }),
    ]);
  }

  const chip = (needsAttention) => h('span', { className: cx('shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold', needsAttention ? 'bg-[#FEE2E2] text-[#DC2626]' : 'bg-[#DCFCE7] text-[#16A34A]') },
    needsAttention ? 'Needs attention' : 'Connected');

  /** A legal page's address: beside the app on the web; on the public site from the phone app, which has no such page. */
  function legalHref(path) {
    const R = window.CC_ROUTES;
    if (!R) return path;
    return (isNative() && R.publicUrl && R.publicUrl(path, { native: true })) || R.appUrl(path);
  }

  function LegalLinks() {
    const native = isNative();
    const link = (path, label) => h('a', Object.assign({ href: legalHref(path), className: 'underline decoration-dotted hover:text-foreground' }, native ? { target: '_blank', rel: 'noopener noreferrer' } : {}), label);
    return h('p', { className: 'text-[11px] text-muted-foreground' },
      link('/privacy', 'Privacy'), ' · ', link('/terms', 'Terms'), ' · ', link('/data-deletion', 'Deleting your data'));
  }

  /**
   * The owner's choice of which items show in the Explore pull-up (migration 213). The page and the Socials tab always show
   * them all. Hidden for anyone who cannot change the card, and before the migration is applied (the server then sends no choice).
   */
  function ExploreChoice({ platform, account, manage, busy, act }) {
    const items = account && Array.isArray(account.items) ? account.items : [];
    if (!manage || !items.length || !items.some((i) => typeof i.in_explore === 'boolean')) return null;
    const shown = items.filter((i) => i.in_explore !== false).length;
    return h('details', { className: 'rounded-xl border border-border bg-card px-3 py-2', 'data-explore-choice': platform },
      h('summary', { className: 'cursor-pointer text-xs font-semibold text-foreground' }, 'Choose what shows on the map (' + shown + ' of ' + items.length + ')'),
      h('p', { className: 'text-[11px] text-muted-foreground leading-relaxed mt-2' },
        'Ticked items show when someone opens your listing on the map. Your own page always shows all of them.'),
      h('ul', { className: 'mt-2 space-y-1.5' },
        items.map((i) => h('li', { key: i.id },
          h('label', { className: 'flex items-start gap-2 text-xs text-foreground cursor-pointer' },
            h('input', {
              type: 'checkbox', checked: i.in_explore !== false, disabled: busy, className: 'mt-0.5',
              onChange: (e) => act({ method: 'PATCH', body: JSON.stringify({ platform, item: i.id, show_in_explore: e.target.checked }) }, null),
            }),
            h('span', { className: 'min-w-0 break-words' }, i.title))))));
  }

  /** One connected Meta account (a Facebook Page or an Instagram account), with its own Disconnect. */
  function MetaAccountRow({ platform, account, manage, busy, act }) {
    const [confirmOff, setConfirmOff] = useState(false);
    const label = platform === 'facebook' ? 'Facebook Page' : 'Instagram';
    const href = safeUrl(account.url);
    const name = account.title || account.handle || label;
    return h('div', { className: 'space-y-2', 'data-account': platform },
      h('div', { className: 'flex items-center gap-3' },
        h('span', { className: 'w-9 h-9 rounded-lg bg-accent flex items-center justify-center shrink-0' }, h(Icon, { name: platform === 'facebook' ? 'BrandFacebook' : 'BrandInstagram', size: 16, className: 'text-gold-dark' })),
        h('div', { className: 'flex-1 min-w-0' },
          h('p', { className: 'text-sm font-semibold text-foreground flex items-center gap-1' }, label,
            account.verified && h('span', { role: 'img', 'aria-label': 'Verified', title: 'Verified: you logged in to Facebook for it', className: 'inline-flex' }, h(Icon, { name: 'BadgeCheck', size: 13, className: 'text-gold' }))),
          h('p', { className: 'text-xs text-muted-foreground truncate' },
            href ? h('a', { href, target: '_blank', rel: 'noopener noreferrer', className: 'underline decoration-dotted' }, name) : name)),
        chip(account.status === 'needs_attention')),
      h('p', { className: 'text-[11px] text-muted-foreground' },
        window.CC_AUTOMATION_HELPERS.timeAgo(account.last_synced_at) + (account.last_status ? ' · ' + account.last_status : '')),
      h(ExploreChoice, { platform, account, manage, busy, act }),
      manage && !confirmOff && h(Button, { variant: 'ghost', size: 'sm', icon: 'Unlink', disabled: busy, onClick: () => setConfirmOff(true) }, 'Disconnect ' + (platform === 'facebook' ? 'Facebook' : 'Instagram')),
      manage && confirmOff && h('div', { className: 'p-3 rounded-xl border border-border bg-card space-y-2' },
        h('p', { className: 'text-xs text-foreground leading-relaxed' }, 'Disconnecting removes these posts from your listing and deletes the permission Citizens kept for it. Disconnect?'),
        h('div', { className: 'flex gap-2' },
          h(Button, { variant: 'danger', size: 'sm', disabled: busy, onClick: async () => { if (await act({ method: 'DELETE' }, label + ' is disconnected.', platform)) setConfirmOff(false); } }, 'Disconnect'),
          h(Button, { variant: 'outline', size: 'sm', onClick: () => setConfirmOff(false) }, 'Keep it'))));
  }

  /** Facebook + Instagram: connect, choose the Page, and what is connected. */
  function MetaBlock({ d, manage, busy, act, startMeta }) {
    const pending = manage && d.meta_pending && Array.isArray(d.meta_pending.pages) ? d.meta_pending.pages : null;
    const [choice, setChoice] = useState(null);
    const fb = d.facebook;
    const ig = d.instagram;
    const attention = (fb && fb.status === 'needs_attention') || (ig && ig.status === 'needs_attention');
    const native = isNative();

    const connectButton = (labelText) => native
      ? h('p', { className: 'text-[11px] text-muted-foreground leading-relaxed' }, 'To connect Facebook, open Citizens Connect in a web browser and sign in there.')
      : h(Button, { variant: fb ? 'outline' : 'gold', size: 'sm', icon: 'BrandFacebook', disabled: busy, onClick: startMeta }, busy ? 'Opening Facebook…' : labelText);

    const picker = pending && h('div', { className: 'space-y-2', 'data-meta-picker': '' },
      h('p', { className: 'text-xs font-semibold text-foreground' }, 'Which Page is this listing?'),
      pending.length === 0 && h('p', { className: 'text-xs text-muted-foreground' }, 'Facebook did not share any Pages. Connect again and tick your Page.'),
      h('div', { role: 'radiogroup', 'aria-label': 'Your Facebook Pages', className: 'space-y-1.5' },
        pending.map((p) => h('label', { key: p.id, className: cx('flex items-center gap-2.5 p-2.5 rounded-lg border cursor-pointer', choice === p.id ? 'border-gold bg-accent' : 'border-border bg-white/60') },
          h('input', { type: 'radio', name: 'meta-page', value: p.id, checked: choice === p.id, onChange: () => setChoice(p.id) }),
          h('span', { className: 'flex-1 min-w-0' },
            h('span', { className: 'block text-sm text-foreground truncate' }, p.name),
            h('span', { className: 'block text-[11px] text-muted-foreground truncate' }, p.instagram ? 'With Instagram @' + p.instagram : 'No Instagram account linked'))))),
      h('div', { className: 'flex flex-wrap gap-2' },
        h(Button, { variant: 'gold', size: 'sm', icon: 'Check', disabled: busy || !choice,
          onClick: () => act({ method: 'POST', body: JSON.stringify({ platform: 'facebook', page_id: choice }) }, 'Your Page is connected.') }, busy ? 'Connecting…' : 'Connect this Page'),
        h(Button, { variant: 'outline', size: 'sm', disabled: busy, onClick: () => act({ method: 'DELETE' }, null, 'pending') }, 'Cancel')));

    return h('div', { className: 'p-3 rounded-xl border border-border bg-white/60 space-y-3', 'data-account': 'meta' },
      h('div', { className: 'flex items-center gap-3' },
        h('span', { className: 'w-9 h-9 rounded-lg bg-accent flex items-center justify-center shrink-0 gap-0.5' },
          h(Icon, { name: 'BrandFacebook', size: 13, className: 'text-gold-dark' }), h(Icon, { name: 'BrandInstagram', size: 13, className: 'text-gold-dark' })),
        h('div', { className: 'flex-1 min-w-0' },
          h('p', { className: 'text-sm font-semibold text-foreground' }, 'Facebook & Instagram'),
          h('p', { className: 'text-xs text-muted-foreground' }, fb || ig ? 'Your latest public posts show on your listing.' : 'Not connected'))),
      picker,
      !pending && fb && h(MetaAccountRow, { platform: 'facebook', account: fb, manage, busy, act }),
      !pending && ig && h(MetaAccountRow, { platform: 'instagram', account: ig, manage, busy, act }),
      !pending && fb && !ig && h('p', { className: 'text-[11px] text-muted-foreground leading-relaxed' },
        'No Instagram account is linked to this Page. To add one, link your Instagram professional account to the Page in Facebook, then press Change Page.'),
      !pending && attention && h('p', { className: 'text-[11px] text-[#DC2626] leading-relaxed' },
        'Facebook stopped letting Citizens read this. Connect again to keep your posts up to date.'),
      manage && !pending && !fb && !ig && h('p', { className: 'text-[11px] text-muted-foreground leading-relaxed' },
        'Log in with Facebook and choose your Page. Its linked Instagram account comes with it. We only read public posts and never post for you.'),
      manage && !pending && connectButton(fb || ig ? (attention ? 'Connect again' : 'Change Page') : 'Connect with Facebook'),
      manage && (fb || ig) && h('p', { className: 'text-[11px] text-muted-foreground leading-relaxed' },
        'You can also remove Citizens at any time in Facebook: Settings › Business integrations.'),
      !manage && !fb && !ig && h('p', { className: 'text-[11px] text-muted-foreground' }, 'Not connected yet.'));
  }

  /** TikTok: connect with a login, what is connected, and Disconnect. */
  function TikTokBlock({ d, manage, busy, act, startTikTok }) {
    const [confirmOff, setConfirmOff] = useState(false);
    const tt = d.tiktok;
    const attention = !!tt && tt.status === 'needs_attention';
    const href = tt ? safeUrl(tt.url) : null;
    const name = tt ? (tt.handle || tt.title || 'Your TikTok') : null;
    const native = isNative();

    return h('div', { className: 'p-3 rounded-xl border border-border bg-white/60 space-y-3', 'data-account': 'tiktok' },
      h('div', { className: 'flex items-center gap-3' },
        h('span', { className: 'w-9 h-9 rounded-lg bg-accent flex items-center justify-center shrink-0' }, h(Icon, { name: 'BrandTikTok', size: 16, className: 'text-gold-dark' })),
        h('div', { className: 'flex-1 min-w-0' },
          h('p', { className: 'text-sm font-semibold text-foreground flex items-center gap-1' }, 'TikTok',
            tt && tt.verified && h('span', { role: 'img', 'aria-label': 'Verified', title: 'Verified: you logged in to TikTok for it', className: 'inline-flex' }, h(Icon, { name: 'BadgeCheck', size: 13, className: 'text-gold' }))),
          tt
            ? h('p', { className: 'text-xs text-muted-foreground truncate' },
                href ? h('a', { href, target: '_blank', rel: 'noopener noreferrer', className: 'underline decoration-dotted' }, name) : name,
                tt.handle && tt.title && tt.title !== tt.handle ? ' · ' + tt.title : '')
            : h('p', { className: 'text-xs text-muted-foreground' }, 'Not connected')),
        tt && chip(attention)),
      tt && h('p', { className: 'text-[11px] text-muted-foreground' },
        window.CC_AUTOMATION_HELPERS.timeAgo(tt.last_synced_at) + (tt.last_status ? ' · ' + tt.last_status : '')),
      tt && h(ExploreChoice, { platform: 'tiktok', account: tt, manage, busy, act }),
      attention && h('p', { className: 'text-[11px] text-[#DC2626] leading-relaxed' },
        'TikTok stopped letting Citizens read this. Connect again to keep your videos up to date.'),
      manage && !tt && h('p', { className: 'text-[11px] text-muted-foreground leading-relaxed' },
        'Log in with TikTok and your latest public videos show on your listing. We only read public videos and never post for you.'),
      manage && (!tt || attention) && !confirmOff && (native
        ? h('p', { className: 'text-[11px] text-muted-foreground leading-relaxed' }, 'To connect TikTok, open Citizens Connect in a web browser and sign in there.')
        : h(Button, { variant: tt ? 'outline' : 'gold', size: 'sm', icon: 'BrandTikTok', disabled: busy, onClick: startTikTok }, busy ? 'Opening TikTok…' : (tt ? 'Connect again' : 'Connect with TikTok'))),
      manage && tt && !confirmOff && h(Button, { variant: 'ghost', size: 'sm', icon: 'Unlink', disabled: busy, onClick: () => setConfirmOff(true) }, 'Disconnect TikTok'),
      manage && tt && confirmOff && h('div', { className: 'p-3 rounded-xl border border-border bg-card space-y-2' },
        h('p', { className: 'text-xs text-foreground leading-relaxed' }, 'Disconnecting removes these videos from your listing and hands back the permission Citizens kept from TikTok. Disconnect?'),
        h('div', { className: 'flex gap-2' },
          h(Button, { variant: 'danger', size: 'sm', disabled: busy, onClick: async () => { if (await act({ method: 'DELETE' }, 'TikTok is disconnected.', 'tiktok')) setConfirmOff(false); } }, 'Disconnect'),
          h(Button, { variant: 'outline', size: 'sm', onClick: () => setConfirmOff(false) }, 'Keep it'))),
      manage && tt && h('p', { className: 'text-[11px] text-muted-foreground leading-relaxed' },
        'You can also remove Citizens at any time in TikTok: Settings and privacy › Security › Apps and services permissions.'),
      !manage && !tt && h('p', { className: 'text-[11px] text-muted-foreground' }, 'Not connected yet.'));
  }

  window.ConnectedAccountsCard = ConnectedAccountsCard;
  window.ConnectedAccountsCard.legalHref = legalHref;
  // A sign-in at Facebook, Instagram or TikTok just came back: the portal opens this card, which then says how it went.
  window.ConnectedAccountsCard.wanted = () => !!returned;
})();
