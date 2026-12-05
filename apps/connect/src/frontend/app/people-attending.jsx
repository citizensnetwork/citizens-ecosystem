// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — People attending (Slice A step 4)
//  ------------------------------------------------------------------
//  Discoverable citizens attending one event. The database decides who
//  may be listed (people_attending_event); this file only asks and paints.
//  Public surface: window.PeopleAttending, window.CCPeopleAttending.
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const { useState, useEffect } = React;
  const MAX = 20;
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const COPY = {
    title: 'People attending',
    emptyHint: 'Citizens who opt in to People attending appear here.',
  };

  async function loadPeople(sb, eventId) {
    if (!sb || typeof eventId !== 'string' || !UUID_RE.test(eventId)) return { ok: false, people: [] };
    try {
      const { data, error } = await sb.rpc('people_attending_event', { p_event: eventId });
      if (error || !Array.isArray(data)) return { ok: false, people: [] };
      const people = data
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
      return { ok: true, people };
    } catch (e) {
      return { ok: false, people: [] };
    }
  }

  function PeopleAttending({ sb, eventId, go, startConversationWith }) {
    const Avatar = window.UI && window.UI.Avatar;
    const [people, setPeople] = useState([]);
    const [ready, setReady] = useState(false);
    useEffect(() => {
      let active = true;
      setReady(false);
      (async () => {
        const res = await loadPeople(sb || window.CC_SUPABASE, eventId);
        if (!active) return;
        setPeople(res.people || []);
        setReady(true);
      })();
      return () => { active = false; };
    }, [sb, eventId]);

    if (!ready || !people.length) return null;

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
          p.handle ? h('span', { className: 'text-[10px] text-muted-foreground' }, '@' + p.handle) : null);
      })));
  }

  window.CCPeopleAttending = { MAX, COPY, loadPeople };
  window.PeopleAttending = PeopleAttending;
})();
