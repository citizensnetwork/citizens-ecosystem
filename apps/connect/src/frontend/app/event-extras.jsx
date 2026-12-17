// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the three optional lines on an event (migration 212, proposed):
//  the place it happens at, what it is for, and what to bring or prepare.
//
//  Pure helpers shared by the owner form, the store's save and the pages. The database trims, caps and checks these again
//  (a trigger), so these only keep the form honest and keep an edit from sending a column the database may not have yet:
//  a save carries a field ONLY when it differs from what the event already had.
// ════════════════════════════════════════════════════════════════════
(function () {
  const PURPOSE_MAX = 280;
  const BRING_MAX = 12;
  const BRING_ITEM_MAX = 80;
  // control and bidi-override characters: refused by the database too
  const BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;

  const oneLine = (v) => String(v == null ? '' : v).replace(BAD, '').replace(/\s+/g, ' ').trim();

  /** The purpose as saved: one plain line of at most 280 characters, '' when empty. */
  function cleanPurpose(v) {
    return oneLine(v).slice(0, PURPOSE_MAX);
  }

  /** The bring list as saved. Takes a list or a text with one item per line; trims, drops blanks and repeats, keeps 12 items of 80 characters. */
  function cleanBring(v) {
    const raw = Array.isArray(v) ? v : String(v == null ? '' : v).split(/\r?\n/);
    const out = [];
    raw.forEach((x) => {
      const item = oneLine(x).slice(0, BRING_ITEM_MAX);
      if (item && out.indexOf(item) === -1 && out.length < BRING_MAX) out.push(item);
    });
    return out;
  }

  const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

  /**
   * The columns to send for a save. `form` has placeId, purpose and bring (text or list); `existing` is the event as it was
   * (adaptEvent's placeId, purpose, bringItems) or undefined for a new one. A field that did not change is left out.
   */
  function rowFor(form, existing) {
    const prev = existing || {};
    const row = {};
    const purpose = cleanPurpose(form && form.purpose);
    if (purpose !== cleanPurpose(prev.purpose)) row.purpose = purpose || null;
    const place = String((form && form.placeId) || '');
    if (place !== String(prev.placeId || '')) row.place_id = place || null;
    const bring = cleanBring(form && form.bring);
    if (!sameList(bring, cleanBring(prev.bringItems))) row.bring_items = bring;
    return row;
  }

  /** What an event read from the API carries: the same three fields, cleaned. */
  function fromRow(r) {
    return {
      placeId: typeof (r && r.place_id) === 'string' ? r.place_id : '',
      purpose: cleanPurpose(r && r.purpose),
      bringItems: Array.isArray(r && r.bring_items) ? cleanBring(r.bring_items) : [],
    };
  }

  window.EventExtras = { PURPOSE_MAX, BRING_MAX, BRING_ITEM_MAX, cleanPurpose, cleanBring, rowFor, fromRow };
})();
