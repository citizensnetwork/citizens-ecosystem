// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — what is counted on a listing (migrations 225 and 226): it was opened, one of its links was tapped, or its Updates were opened.
//  ------------------------------------------------------------------
//  One listener for the whole app. A page or panel that shows a listing marks its box with data-listing="event:<id>" (or place,
//  contributor); a tap on a link inside it is sorted by where the link goes: directions, a social platform, an e-mail address,
//  or the listing's own website. Nothing about the person is sent: the listing, the kind and the platform, and the server adds
//  the day. A Contributor's own taps on their own listing do not count, and one listing opened again within the same visit counts
//  once. Best effort: a failed count is dropped, never shown, and never in the way of the tap.
//
//  Shares go to /api/shares, which was there before this file and had no caller.
//
//  Public surface: window.CCTaps = { ENTITIES, KINDS, kindOf, parse, count, opened, shared, setOwner, attrs }.
//  Unit-tested in listingTaps.test.ts, which also holds ENTITIES and KINDS to the server's lists (src/lib/listingTaps.ts).
// ════════════════════════════════════════════════════════════════════
(function () {
  const ENTITIES = ['contributor', 'event', 'place'];
  const KINDS = ['open', 'directions', 'website', 'email', 'social', 'updates'];
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const DIRECTIONS = /^https:\/\/(www\.)?google\.com\/maps\/dir\//i;
  const seen = new Set();          // listings already counted as opened in this visit
  let mine = function () { return false; };

  /** The bare host of a link, without www. or m.; '' when it is not a web address. */
  function hostOf(href) {
    try { return new URL(href).hostname.replace(/^(www|m)\./, '').toLowerCase(); } catch (e) { return ''; }
  }

  /** The platform a link belongs to, read from the app's one platform table: the table's own link for a sample handle names the host. */
  function platformOf(host) {
    const D = window.DATA;
    const list = D && Array.isArray(D.SOCIAL_PLATFORMS) ? D.SOCIAL_PLATFORMS : [];
    const hit = list.find((p) => {
      const own = hostOf(p.urlFor(p.key === 'whatsapp' ? '27000000000' : 'sample'));
      return own && (host === own || host.endsWith('.' + own));
    });
    if (hit) return hit.key;
    return host === 'youtu.be' ? 'youtube' : '';
  }

  /** What a tap on this link is: { kind, platform } or null for a link that is not counted (a page of this app, a phone number). */
  function kindOf(href, here) {
    const t = String(href || '');
    if (/^mailto:/i.test(t)) return { kind: 'email', platform: '' };
    if (!/^https?:/i.test(t)) return null;
    if (DIRECTIONS.test(t)) return { kind: 'directions', platform: '' };
    const host = hostOf(t);
    if (!host || host === hostOf(here || '')) return null;
    const platform = platformOf(host);
    return platform ? { kind: 'social', platform } : { kind: 'website', platform: '' };
  }

  /** "event:<uuid>" → { type, id }; null for anything else (a demo listing has no uuid, so it is never counted). */
  function parse(value) {
    const at = String(value || '').indexOf(':');
    const type = String(value || '').slice(0, at);
    const id = String(value || '').slice(at + 1);
    return at > 0 && ENTITIES.indexOf(type) !== -1 && UUID.test(id) ? { type, id } : null;
  }

  function send(path, body) {
    const base = (window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || '';
    try {
      fetch(base + path, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {});
    } catch (e) { /* counting is best effort */ }
  }

  function count(type, id, kind, platform) {
    if (!parse(type + ':' + id) || KINDS.indexOf(kind) === -1 || mine(type, id)) return false;
    send('/api/listing-taps', kind === 'social'
      ? { entity_type: type, entity_id: id, kind, platform }
      : { entity_type: type, entity_id: id, kind });
    return true;
  }
  /**
   * A listing's page or panel came up. Once per listing in one visit, and a moment later: by then the app knows who is signed in, so
   * a Contributor's look at their own listing is never counted. `kind` 'updates': the event's Updates came up.
   */
  const SETTLE = 2000;
  function opened(type, id, kind) {
    const what = kind || 'open';
    const key = what + '|' + type + ':' + id;
    if (seen.has(key) || !parse(type + ':' + id)) return false;
    seen.add(key);
    setTimeout(() => count(type, id, what), SETTLE);
    return true;
  }
  function shared(type, id) {
    if (!parse(type + ':' + id)) return false;
    send('/api/shares', { entity_type: type, entity_id: id });
    return true;
  }
  /** fn(type, id) → true for a listing the signed-in person looks after. */
  function setOwner(fn) { mine = typeof fn === 'function' ? fn : function () { return false; }; }
  /** The attribute a box that shows a listing wears. */
  const attrs = (type, id) => ({ 'data-listing': type + ':' + id });

  function onClick(e) {
    const link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    const box = link && !link.closest('[data-preview]') && link.closest('[data-listing]');      // a listing shown to its owner while they change it
    const at = box && parse(box.getAttribute('data-listing'));
    const what = at && kindOf(link.href, window.location.href);
    if (what) count(at.type, at.id, what.kind, what.platform);
  }
  if (typeof document !== 'undefined') document.addEventListener('click', onClick, true);

  window.CCTaps = { ENTITIES, KINDS, kindOf, parse, count, opened, shared, setOwner, attrs };
})();
