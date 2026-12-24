// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — People attending (Slice A step 4 + polish)
//  ------------------------------------------------------------------
//  Discoverable citizens attending one event. The database decides who
//  may be listed (people_attending_event); this file only asks and paints.
//  Pages of MAX; "See more" loads the next offset. Organiser visibility
//  is events.attendees_visible (edited on create/edit).
//  Public surface: window.PeopleAttending, window.CCPeopleAttending.
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const { useState, useEffect } = React;
  const MAX = 20;
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const COPY = {
    title: 'People attending',
    seeMore: 'See more',
    showFewer: 'Show fewer',
    loadingMore: 'Loading…',
  };

  function mapRows(data) {
    return (Array.isArray(data) ? data : [])
      .filter((r) => r && typeof r.id === 'string' && UUID_RE.test(r.id))
      .slice(0, MAX)
      .map((r) => ({
        id: r.id,
        name: typeof r.display_name === 'string' && r.display_name.trim()
          ? r.display_name.trim()
          : ((window.WORLD && window.WORLD.term) ? window.WORLD.term('user', 'One') : 'Someone'),
        photo: typeof r.avatar_url === 'string' && /^https?:\/\//i.test(r.avatar_url) ? r.avatar_url : '',
        handle: typeof r.handle === 'string' && window.CC_ROUTES && window.CC_ROUTES.isHandle && window.CC_ROUTES.isHandle(r.handle)
          ? r.handle
          : '',
      }));
  }

  async function loadPeople(sb, eventId, offset) {
    const off = Number.isFinite(offset) && offset > 0 ? Math.floor(offset) : 0;
    if (!sb || typeof eventId !== 'string' || !UUID_RE.test(eventId)) {
      return { ok: false, people: [], hasMore: false, offset: off };
    }
    try {
      const { data, error } = await sb.rpc('people_attending_event', {
        p_event: eventId,
        p_offset: off,
      });
      if (error || !Array.isArray(data)) return { ok: false, people: [], hasMore: false, offset: off };
      const people = mapRows(data);
      return { ok: true, people, hasMore: people.length >= MAX, offset: off };
    } catch (e) {
      return { ok: false, people: [], hasMore: false, offset: off };
    }
  }

  /** `empty`: what to say when nobody can be listed, for a place where nothing at all would read as broken. */
  function PeopleAttending({ sb, eventId, go, startConversationWith, empty }) {
    const Avatar = window.UI && window.UI.Avatar;
    const [people, setPeople] = useState([]);
    const [ready, setReady] = useState(false);
    const [hasMore, setHasMore] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [expanded, setExpanded] = useState(false);

    useEffect(() => {
      let active = true;
      setReady(false);
      setExpanded(false);
      setHasMore(false);
      setPeople([]);
      (async () => {
        const res = await loadPeople(sb || window.CC_SUPABASE, eventId, 0);
        if (!active) return;
        setPeople(res.people || []);
        setHasMore(!!res.hasMore);
        setReady(true);
      })();
      return () => { active = false; };
    }, [sb, eventId]);

    const seeMore = async () => {
      if (loadingMore || !hasMore) return;
      setLoadingMore(true);
      const res = await loadPeople(sb || window.CC_SUPABASE, eventId, people.length);
      setLoadingMore(false);
      if (!res.ok) return;
      const seen = new Set(people.map((p) => p.id));
      const next = res.people.filter((p) => !seen.has(p.id));
      setPeople((cur) => cur.concat(next));
      setHasMore(!!res.hasMore);
      setExpanded(true);
    };

    const showFewer = async () => {
      const res = await loadPeople(sb || window.CC_SUPABASE, eventId, 0);
      setPeople(res.people || []);
      setHasMore(!!res.hasMore);
      setExpanded(false);
    };

    if (!ready) return null;
    if (!people.length) return empty ? h('p', { 'data-people-none': '', className: 'text-sm text-muted-foreground' }, empty) : null;

    return h('div', { className: 'people-attending', 'data-people-attending': eventId },
      h('p', { className: 'text-sm font-bold text-foreground mb-2' }, COPY.title),
      h('div', { className: 'flex flex-wrap gap-2' }, people.map((p) => {
        const open = () => {
          if (p.handle && go) go('profile', { handle: p.handle });
          else if (startConversationWith) startConversationWith(p.name, p.photo, false, p.id);
        };
        return h('button', {
          key: p.id,
          type: 'button',
          className: 'flex items-center gap-2 p-2 pr-3 bg-card rounded-full border border-border text-left',
          onClick: open,
          'aria-label': p.handle ? ('Open @' + p.handle) : ('Message ' + p.name),
        },
          Avatar ? h(Avatar, { src: p.photo, name: p.name, size: 28, rounded: 'full' }) : null,
          h('span', { className: 'text-xs font-semibold text-foreground' }, p.name),
          p.handle ? h('span', { className: 'text-xs text-muted-foreground' }, '@' + p.handle) : null);
      })),
      (hasMore || expanded) ? h('div', { className: 'mt-2 flex gap-2' },
        hasMore ? h('button', {
          type: 'button',
          className: 'text-xs font-semibold text-gold-dark hover:underline min-h-[44px] px-1',
          onClick: seeMore,
          disabled: loadingMore,
          'aria-busy': loadingMore || undefined,
        }, loadingMore ? COPY.loadingMore : COPY.seeMore) : null,
        expanded ? h('button', {
          type: 'button',
          className: 'text-xs font-semibold text-muted-foreground hover:underline min-h-[44px] px-1',
          onClick: showFewer,
        }, COPY.showFewer) : null) : null);
  }

  window.CCPeopleAttending = { MAX, COPY, loadPeople };
  window.PeopleAttending = PeopleAttending;
})();
