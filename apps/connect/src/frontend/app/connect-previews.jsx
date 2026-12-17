// The listings Connect shows, as one flat list: events, places and Contributors, each with its category group and colour.
// (Explore, the quiet cards and the map search read it.) The old preview carousel, big preview, listing profile and action
// dialog lived here too: the Contributor's page (contributor-profile.jsx) is now the one profile, so they are gone.
(function () {
  function groupOf(item) {
    const X = window.MapV2Explore;
    if (X && X.groupOf) return X.groupOf({ category: item.category }) || '';
    return '';
  }
  function hexOf(item) {
    const C = window.ConnectChrome;
    return (C && C.groupHex && C.groupHex(item.category)) || '#7040b5';
  }
  function groupName(id) {
    const C = window.ConnectChrome;
    const g = C && C.GROUPS && C.GROUPS.find((x) => x.id === id);
    return g ? g.name : id;
  }

  function listingsFrom(app, group, query) {
    const q = (query || '').trim().toLowerCase();
    const events = (app.events || []).filter((e) => !window.DATA.isPastEvent(e));
    const rows = [];
    events.forEach((e) => rows.push({
      id: e.id, type: 'event', title: e.title, category: e.category, detail: e.description || '',
      location: e.location || '', when: [e.date, e.time].filter(Boolean).join(' · '),
      // the real instants (ISO), for "today / this weekend" (QA 2026-11-25, CCQA-0005); `when` stays the display text
      startsAt: e.startsAt || '', endsAt: e.endsAt || '',
      createdAt: e.createdAt || '', status: e.status || 'published',   // the quiet cards (connect-quiet.jsx)
      image: e.coverPhoto || '', online: !e.lat && !e.location, host: e.organizerName || '',
      hostId: e.organizerId, lat: e.lat, lng: e.lng,       website: e.website || '', phone: e.phone || '', email: e.email || '',
      connected: !!(app.connected && app.connected.has && app.connected.has(e.id)),
      connectCount: e.connectCount || 0, considerCount: e.considerCount || 0,
      gallery: e.gallery || e.photos || [],
    }));
    (app.places || []).forEach((p) => rows.push({
      id: p.id, type: 'place', title: p.name, category: p.category, volunteering: !!p.volunteeringEnabled, detail: p.description || p.about || '',
      location: p.address || p.location || '', when: p.hours || '', image: p.coverPhoto || '',
      host: p.organizerName || '', hostId: p.organizerId, lat: p.lat, lng: p.lng, website: p.website || '', phone: p.phone || '',
      email: p.email || '', openToCollaborate: !!p.openToCollaborate, gallery: p.gallery || p.photos || [],
      hours: p.hours || '', createdAt: p.createdAt || '',
    }));
    (app.contributors || []).forEach((c) => {
      if (c.lat == null && c.lng == null && !c.name) return;
      rows.push({
        id: c.id, type: 'contributor', title: c.name, category: c.category, kind: c.kind,
        detail: c.bio || '', location: c.location || '', when: c.kind || '',
        image: c.profilePhoto || c.coverPhoto || '', host: c.name, lat: c.lat, lng: c.lng,
        website: c.website || '', phone: c.phone || '', email: c.email || '',
        verified: !!c.verified, followers: c.followerCount || 0,
        openToCollaborate: !!c.openToCollaborate, slug: c.slug, createdAt: c.createdAt || '',
        gallery: c.gallery || c.photos || [],
      });
    });
    return rows.filter((i) => {
      const g = groupOf(i);
      const gok = !group || group === 'all' || g === group;
      const blob = (i.title + ' ' + (i.category || '') + ' ' + (i.detail || '')).toLowerCase();
      return gok && (!q || blob.indexOf(q) !== -1);
    }).map((i) => Object.assign({}, i, { color: hexOf(i), group: groupOf(i), groupLabel: groupName(groupOf(i)) }));
  }

  window.ConnectPreviews = { listingsFrom, groupOf, hexOf };
})();
