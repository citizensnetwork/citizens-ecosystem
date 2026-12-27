// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the shared page parts, the Citizen and the Contributor profile entry points
//  (the Place and Event pages are in listing-pages.tsx)
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect } = React;
const { Empty } = window.UI;

function Scroll({ children }: { children?: React.ReactNode }) {
  return h('div', { id: 'main-scroll', className: 'flex-1 overflow-y-auto pb-28 md:pb-10 bg-background' }, children);
}
// Shown while a deep-linked event / place / Contributor is still on its way, so a
// refresh on /e/<id> never flashes "not found" before the data has arrived.
const Loading = () => h('div', { role: 'status', 'aria-label': 'Loading', className: 'flex-1 flex items-center justify-center py-24' },
  h('div', { className: 'w-8 h-8 rounded-full border-2 border-gold/30 border-t-gold animate-spin' }));

// ── Citizen: the Contributor page's own top (page-hero.tsx), then their intro video and today's notes ──
// Public citizen profile at /u/<handle>. Own Me hub stays ConnectMe (/me).
function CitizenProfilePage({ handle }: { handle: any }) {
  const app = window.useApp();
  const { startConversationWith, shareLink, realUser, followedOrgs, toggleFollow } = app;
  const [state, setState] = useState<{ status: string; person: any }>({ status: 'loading', person: null });
  const [face, setFace] = useState(false);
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
        const headers: Record<string, any> = {};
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
      title: window.MapV2Strings.sheet.citizen.notFound(window.WORLD.term('user', 'One')),
      sub: window.MapV2Strings.sheet.citizen.notFoundWhy,
    });
  }
  const p = state.person;
  const name = p.full_name || window.WORLD.term('user', 'One');
  const photo = p.avatar_url || '';
  const cover = window.UI.safeUrl(p.cover_url);
  const isSelf = !!(p.is_self || (realUser && realUser.id === p.id));
  const now = Date.now();
  const moments = window.CCMoments ? window.CCMoments.live(p.moments || [], now) : [];
  const video = window.UI.safeUrl(p.profile_video_url);
  const Hero = window.PageHero;
  const Str = window.MapV2Strings.sheet.citizen;
  const d = p.details || {};
  const following = followedOrgs.has(p.id);
  return h('div', { className: 'flex-1 flex flex-col min-h-0', 'data-screen': 'profile', 'data-citizen': handle, 'data-mv2': 'cp-screen' },
    h(Scroll, null,
      h('article', { 'data-mv2': 'cp', 'data-lp': 'page' },
        // with no cover, the colours of their picture stand behind the page
        h(Hero.Backdrop, { layers: [{ src: cover || photo }], soft: !cover }),
        h(Hero.Hero, {
          back: { label: Str.back, onClick: app.goBack }, logo: { src: photo, name }, ring: moments.length > 0, title: name,
          onFace: moments.length || window.UI.safeUrl(photo) ? { label: window.MapV2Strings.me.face[moments.length ? 'theirs' : 'seeOf'](name), onClick: () => setFace(true) } : null, words: p.bio,
          meta: [{ id: 'kind', text: window.WORLD.t('screen.role.user') }, { id: 'handle', text: '@' + (p.handle || handle) }].concat(d.home_area ? [{ id: 'area', text: d.home_area }] : []),
          actions: [
            // what they change about themself is on Me
            isSelf ? null : h(Hero.Button, { key: 'message', primary: true, icon: 'MessageCircle', label: Str.message, onClick: () => startConversationWith(name, photo, false, p.id) }),
            // two people who follow each other are friends
            isSelf ? null : h(Hero.Button, { key: 'follow', icon: following ? 'Check' : 'UserPlus', pressed: following, label: following ? Str.following : Str.follow, onClick: () => toggleFollow(p.id, name) }),
            p.discoverable === false ? null : h(Hero.Button, { key: 'share', round: true, icon: 'Share2', label: Str.share, onClick: () => shareLink({ page: 'profile', params: { handle: p.handle || handle } }) }),   // a private page has no link to hand on
          ],
        }),
        h('div', { 'data-mv2': 'cp-panel', 'data-lp': 'body' },
          h(window.MePerson.Links, { of: { website: d.website_url, instagram: d.instagram_handle, whatsapp: d.whatsapp_number } }),
          video ? h('section', { 'data-lp': 'section', 'data-citizen': 'intro-video', 'aria-label': Str.intro },
            h('h2', { 'data-lp': 'h' }, Str.intro),
            h('video', { 'data-mv2': 'citizen-video', src: video, controls: true, playsInline: true, preload: 'metadata' })) : null,
          moments.length ? h('section', { 'data-lp': 'section', 'data-citizen': 'moments', 'aria-label': Str.today },
            h('h2', { 'data-lp': 'h' }, Str.today),
            h(window.MapV2Sheet.Moments, { moments, ownerId: p.id, now })) : null),
        window.CCReport && !isSelf ? h('div', { 'data-lp': 'report' }, h(window.CCReport.Action, { targetType: 'user', targetId: p.id, ownerId: p.id })) : null)),
    face ? h(window.MePhoto.Over, null, h(window.MePhoto.FaceSheet, { name, photo, moments, ownerId: p.id, onBack: () => setFace(false) })) : null);
}

// ── Contributor ──
// The Contributor's page is one layout (contributor-profile.tsx), whichever "View Full Profile" opened it.
function ContributorProfilePage({ id }: { id: any }) {
  return h(window.ContributorProfile.Page, { id });
}

export const ProfileParts = { Loading, Scroll };
window.ProfileParts = ProfileParts;
window.ContributorProfilePage = ContributorProfilePage;
window.CitizenProfilePage = CitizenProfilePage;
export { ContributorProfilePage, CitizenProfilePage };
