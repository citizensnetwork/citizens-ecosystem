// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the updates of one event (founder, 2026-12-23: "past and current events … editable, updatable")
//
//    window.EventUpdates({ eventId, canRemove, version, toast, Wrap })
//
//  Read by the event's page (everyone) and by the portal's event pull-up (the organiser, who can remove one). Text is rendered
//  as text. Styles: assets/map-v2.css.
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const { useState, useEffect, useCallback } = React;

  /** The updates an event's organiser posted. Everyone reads them on the event page; the organiser removes one here. */
  function EventUpdates({ eventId, canRemove, version, toast, Wrap }) {
    const [rows, setRows] = useState([]);
    const E = window.MapV2Strings.portal.event;
    const load = useCallback(() => window.authedFetch('/api/events/' + encodeURIComponent(eventId) + '/updates')
      .then((r) => (r.ok ? r.json() : null)).then((j) => setRows((j && Array.isArray(j.updates) && j.updates) || [])).catch(() => {}), [eventId]);
    useEffect(() => { load(); }, [load, version]);
    if (!rows.length) return null;
    const remove = async (u) => {
      const r = await window.authedFetch('/api/events/' + encodeURIComponent(eventId) + '/updates/' + encodeURIComponent(u.id), { method: 'DELETE' }).catch(() => null);
      toast(r && r.ok ? E.updateRemoved : E.updateFailed, r && r.ok ? 'gold' : 'red');
      load();
    };
    const list = h('ul', { 'data-mv2': 'cp-notes', role: 'list', 'data-event-updates': '' }, rows.map((u) => h('li', { key: u.id, 'data-mv2': 'post' },
      h('span', { 'data-mv2': 'post-body' }, u.body),
      h('div', { 'data-mv2': 'moment-foot' }, h('span', { 'data-mv2': 'row-meta' }, window.MapV2Time ? window.MapV2Time.postedAgo(u.created_at, Date.now()) : ''),
        canRemove ? h('button', { type: 'button', 'data-mv2': 'portal-link', onClick: () => remove(u) }, E.remove) : null))));
    return Wrap ? h(Wrap, null, list) : h('div', { 'data-mv2': 'portal-group' }, h('h3', { 'data-mv2': 'cp-h' }, E.updates), list);
  }

  window.EventUpdates = EventUpdates;
})();
