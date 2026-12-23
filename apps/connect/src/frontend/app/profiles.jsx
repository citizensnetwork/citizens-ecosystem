// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the shared page parts, the Citizen and the Contributor profile entry points
//  (the Place and Event pages are in listing-pages.jsx)
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const { useState, useEffect } = React;
  const { Avatar, Button, Empty } = window.UI;
  const Icon = window.Icon;

  function Scroll({ children }) {
    return h('div', { id: 'main-scroll', className: 'flex-1 overflow-y-auto pb-28 md:pb-10 bg-background' }, children);
  }
  function BackBar({ label, onBack, floating }) {
    return floating
      ? h('button', { onClick: onBack, className: 'absolute top-3 left-3 z-20 w-9 h-9 rounded-full bg-black/40 backdrop-blur text-white flex items-center justify-center' }, h(Icon, { name: 'ArrowLeft', size: 18 }))
      : h('div', { className: 'px-4 py-3 border-b border-border glass-strong flex items-center gap-3 sticky top-0 z-20' },
          h('button', { onClick: onBack, className: 'w-8 h-8 rounded-lg hover:bg-accent/60 flex items-center justify-center' }, h(Icon, { name: 'ArrowLeft', size: 17 })),
          h('p', { className: 'text-sm font-bold text-foreground' }, label));
  }
  // Shown while a deep-linked event / place / Contributor is still on its way, so a
  // refresh on /e/<id> never flashes "not found" before the data has arrived.
  const Loading = () => h('div', { role: 'status', 'aria-label': 'Loading', className: 'flex-1 flex items-center justify-center py-24' },
    h('div', { className: 'w-8 h-8 rounded-full border-2 border-gold/30 border-t-gold animate-spin' }));

  // ── Citizen (own profile) ──
  // Public citizen profile at /u/<handle>. Own Me hub stays ConnectMe (/me).
  function CitizenProfilePage({ handle }) {
    const app = window.useApp();
    const { go, startConversationWith, realUser } = app;
    const [state, setState] = useState({ status: 'loading', person: null });
    useEffect(() => {
      if (!handle || !(window.CC_ROUTES && window.CC_ROUTES.isHandle && window.CC_ROUTES.isHandle(handle))) {
        setState({ status: 'missing', person: null });
        return undefined;
      }
      let active = true;
      setState({ status: 'loading', person: null });
      (async () => {
        try {
          const base = (window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || '';
          const headers = {};
          if (window.CC_AUTH && window.CC_AUTH.getAccessToken) {
            const tok = await window.CC_AUTH.getAccessToken();
            if (tok) headers.Authorization = 'Bearer ' + tok;
          }
          const res = await fetch(base + '/api/citizens/' + encodeURIComponent(handle), { headers });
          const json = res.ok ? await res.json() : null;
          if (!active) return;
          if (!json || !json.data) { setState({ status: 'missing', person: null }); return; }
          setState({ status: 'ready', person: json.data });
        } catch (e) {
          if (active) setState({ status: 'missing', person: null });
        }
      })();
      return () => { active = false; };
    }, [handle]);

    if (state.status === 'loading') return h(Loading);
    if (state.status === 'missing' || !state.person) {
      return h(Empty, {
        icon: 'UserX',
        title: window.WORLD.term('user', 'One') + ' not found',
        sub: 'This @handle is private or does not exist.',
      });
    }
    const p = state.person;
    const name = p.full_name || window.WORLD.term('user', 'One');
    const photo = p.avatar_url || '';
    const isSelf = !!(p.is_self || (realUser && realUser.id === p.id));
    const moments = window.CCMoments ? window.CCMoments.live(p.moments || [], Date.now()) : [];
    const video = p.profile_video_url && window.UI && window.UI.safeUrl(p.profile_video_url)
      ? window.UI.safeUrl(p.profile_video_url) : '';
    const ago = (m) => (window.MapV2Time ? window.MapV2Time.postedAgo(m.created_at, Date.now()) : '');
    return h('div', { className: 'flex-1 flex flex-col min-h-0', 'data-screen': 'profile', 'data-citizen': handle },
      h(Scroll, null,
        h('div', { className: 'relative h-32 sm:h-40 bg-muted' },
          h('div', { className: 'absolute inset-0 bg-gradient-to-t from-black/50 to-transparent' }),
          h(BackBar, { onBack: () => go('home'), floating: true })),
        h('div', { className: 'px-4 max-w-2xl mx-auto -mt-12 relative space-y-4 pb-10' },
          h(Avatar, { src: photo, name, size: 84, rounded: 'xl', ring: 'var(--surface-0)' }),
          h('div', null,
            h('h1', { className: 'text-xl text-foreground font-display' }, name),
            h('span', { className: 'text-xs font-semibold text-muted-foreground' }, window.WORLD.t('screen.role.user')),
            h('p', { className: 'text-xs font-semibold text-muted-foreground' }, '@' + (p.handle || handle))),
          p.bio ? h('p', { className: 'text-sm text-muted-foreground leading-relaxed' }, p.bio) : null,
          video ? h('div', { 'data-citizen': 'intro-video' },
            h('p', { className: 'text-sm font-bold text-foreground mb-2' }, 'Intro'),
            h('video', {
              src: video, controls: true, playsInline: true,
              className: 'w-full rounded-2xl bg-black max-h-64',
            })) : null,
          moments.length ? h('div', { 'data-citizen': 'moments' },
            h('p', { className: 'text-sm font-bold text-foreground mb-2' }, 'Today'),
            h('ul', { role: 'list', className: 'space-y-2' }, moments.map((m) => h('li', {
              key: m.id, className: 'p-3 rounded-2xl border border-border bg-card',
            },
              m.image_url && window.UI.safeUrl(m.image_url) && h('img', {
                src: m.image_url, alt: '', loading: 'lazy', className: 'w-full h-28 object-cover rounded-xl mb-2',
              }),
              h('p', { className: 'text-sm text-foreground whitespace-pre-line break-words' }, m.body),
              h('span', { className: 'text-[11px] text-muted-foreground' }, ago(m)))))) : null,
          h('div', { className: 'flex gap-2' },
            isSelf
              ? h(Button, { variant: 'gold', className: 'flex-1', onClick: () => go('profile', {}) }, 'Edit on Me')
              : h(Button, {
                variant: 'gold', className: 'flex-1', icon: 'MessageCircle',
                onClick: () => startConversationWith && startConversationWith(name, photo, false, p.id),
              }, 'Message'),
            window.CCReport && !isSelf
              ? h(window.CCReport.Action, { targetType: 'user', targetId: p.id, ownerId: p.id })
              : null))));
  }

  // ── Contributor ──
  // The Contributor's page is one layout (contributor-profile.jsx), whichever "View Full Profile" opened it.
  function ContributorProfilePage({ id }) {
    return h(window.ContributorProfile.Page, { id });
  }

  window.ProfileParts = { Loading, Scroll };
  window.ContributorProfilePage = ContributorProfilePage;
  window.CitizenProfilePage = CitizenProfilePage;
})();
