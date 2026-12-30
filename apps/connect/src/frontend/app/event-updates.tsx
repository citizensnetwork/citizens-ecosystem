// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — an event's Updates (founder, 2026-12-24; migration 226)
//  ------------------------------------------------------------------
//  What the organiser posts on an event: a few words and at most one photo, which people read, react to, comment on and share.
//
//    EventUpdates.useUpdates   the posts of one event, newest first, shared by the pieces below
//    EventUpdates.Strip        one line, drawn like "What to bring": in the pull-up it opens the frame under it, on the full
//                              page it leads to the Socials part. With no update it is drawn only for those who run the event
//    EventUpdates.Feed         the posts. `frame`: a fixed height with its own scroll (the pull-up). Without it: the first three,
//                              then "Show N more" (the full page and the portal)
//    EventUpdates.Composer     the form the organiser writes with; Feed opens it in a dialog
//
//  The words, the photo and the comments switch go through /api/events/<id>/updates, which also tells people. Reactions and
//  comments are the tables of migration 214 with the target 'event_update' (engagement.tsx). Row Level Security decides on every
//  read and write; what this file hides is only what would be refused. Every number is a count from the database. Text is plain
//  text. A listing with no real id (the demo without a database) has no updates.
//
//  Text: MapV2Strings.sheet.updates. Styles: assets/map-v2.css, 4v.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect, useCallback, useMemo, useRef } = React;
const Glyph = (props) => (window.Icon ? h(window.Icon, props) : null);
const S = () => window.MapV2Strings.sheet.updates;
const E = () => window.CCEngagement;
const TYPE = 'event_update';
const UPDATE_MAX = 1000;
const ALT_MAX = 300;
const SHOWN = 3;             // posts on the page before "Show N more"
const COMMENTS = 50;         // comments read at a time, newest first; shown oldest first
const COUNTED = 1000;        // the most comments one read may return
const FRESH_MS = 24 * 60 * 60 * 1000;
const LEFT_FROM = 100;       // the count of characters left appears for the last hundred

// ── pure helpers ──────────────────────────────────────────────────

const isReal = (id) => !!E() && E().isTarget(TYPE, id);
const ago = (iso) => (iso && window.MapV2Time ? window.MapV2Time.postedAgo(iso, Date.now()) || '' : '');
const isFresh = (iso, now: number) => { const t = Date.parse(iso || ''); return Number.isFinite(t) && now - t < FRESH_MS; };
const oneLine = (t) => String(t || '').replace(/\s+/g, ' ').trim();

function fromRow(r) {
  if (!r || typeof r.id !== 'string' || typeof r.body !== 'string') return null;
  return {
    id: r.id, body: r.body, image: window.UI.safeUrl(r.image_url || ''), alt: r.image_alt || '',
    commentsOpen: r.comments_open !== false, createdAt: r.created_at || '',
  };
}

/** runs: writes in the organiser's name (the owner, or an editor of their team). manages: may also take down what is there. */
function roleOn(app, ownerId) {
  const me = app && app.realUser && app.realUser.id;
  if (!me || !ownerId) return { runs: false, manages: false };
  const runs = window.DATA.isMine(app, ownerId) || (app.listingRole === 'editor' && app.activeContributorId === ownerId);
  return { runs, manages: runs || !!app.isAdmin };
}

/** { target id: { emoji: count } } from the public counts. */
function countsBy(rows) {
  const out = {};
  (Array.isArray(rows) ? rows : []).forEach((r) => {
    if (E().EMOJI.indexOf(r.emoji) === -1) return;
    (out[r.target_id] = out[r.target_id] || {})[r.emoji] = r.count;
  });
  return out;
}
const total = (counts) => Object.keys(counts || {}).reduce((n, k) => n + counts[k], 0);

// ── reads ─────────────────────────────────────────────────────────

const api = (eventId, id?: any) => '/api/events/' + encodeURIComponent(eventId) + '/updates' + (id ? '/' + encodeURIComponent(id) : '');

/** state: 'off' (nothing to read), 'loading', 'ready', 'error'. A changed `version` reads again. */
function useUpdates(eventId, version?: any) {
  const real = isReal(eventId);
  const [data, setData] = useState({ of: '', state: 'loading', rows: [] });
  const turn = useRef(0);
  const reload = useCallback(async () => {
    if (!real) return;
    const mine = ++turn.current;
    let next = { of: eventId, state: 'error', rows: [] };
    try {
      const r = await window.authedFetch(api(eventId));
      const j = r && r.ok ? await r.json() : null;
      if (j && Array.isArray(j.updates)) next = { of: eventId, state: 'ready', rows: j.updates.map(fromRow).filter(Boolean) };
    } catch (e) { /* the state says so */ }
    if (mine === turn.current) setData(next);
  }, [eventId, real]);
  useEffect(() => { reload(); return () => { turn.current += 1; }; }, [reload, version]);
  const change = useCallback((id, patch) => setData((d) => Object.assign({}, d, {
    rows: patch ? d.rows.map((u) => (u.id === id ? Object.assign({}, u, patch) : u)) : d.rows.filter((u) => u.id !== id),
  })), []);
  if (!real) return { state: 'off', rows: [], reload, change };
  return data.of === eventId ? { state: data.state, rows: data.rows, reload, change } : { state: 'loading', rows: [], reload, change };
}

/** The reactions and the comment counts of all posts, and whether this person is told about the event (null: they are not going). */
function useTalk(eventId, rows, me) {
  const ids = rows.map((u) => u.id).join(',');
  const [talk, setTalk] = useState({ counts: {}, mine: {}, comments: {} });
  const [told, setTold] = useState(null);
  useEffect(() => {
    const sb = window.CC_SUPABASE;
    if (!sb || !ids) return undefined;
    let live = true;
    const all = ids.split(',');
    const read = (table: string, cols: string) => sb.from(table).select<string, any>(cols).eq('target_type', TYPE).in('target_id', all);
    (async () => {
      try {
        const [counts, own, comments] = await Promise.all([
          read('content_reaction_counts', 'target_id, emoji, count'),
          me ? read('content_reactions', 'target_id, emoji').eq('user_id', me) : { data: [] },
          read('content_comments', 'target_id').limit(COUNTED),
        ]);
        if (!live) return;
        const said = {};
        (comments.data || []).forEach((c) => { said[c.target_id] = (said[c.target_id] || 0) + 1; });
        setTalk({ counts: countsBy(counts.data), mine: Object.fromEntries((own.data || []).map((r) => [r.target_id, r.emoji])), comments: said });
      } catch (e) { /* the posts read without them */ }
    })();
    return () => { live = false; };
  }, [ids, me]);
  useEffect(() => {
    const sb = window.CC_SUPABASE;
    setTold(null);
    if (!sb || !me || !isReal(eventId)) return undefined;
    let live = true;
    sb.from('rsvps').select('notify_updates').eq('event_id', eventId).eq('user_id', me).maybeSingle()
      .then(({ data }) => { if (live && data) setTold(data.notify_updates !== false); }, () => {});
    return () => { live = false; };
  }, [eventId, me]);
  const set = useCallback((id, patch) => setTalk((t) => {
    const next = Object.assign({}, t);
    Object.keys(patch).forEach((k) => { next[k] = Object.assign({}, t[k], { [id]: patch[k] }); });
    return next;
  }), []);
  return { talk, set, told, setTold };
}

// ── the strip ─────────────────────────────────────────────────────

/**
 * `open` (true or false): it opens the frame named by `controls`; without it the strip leads somewhere (the page's Socials).
 * onPress(open, element).
 */
function Strip({ updates, ownerId, open, controls, onPress }: { updates: any; ownerId: any; open?: boolean; controls?: string; onPress: Fn }) {
  const app = window.useApp();
  const T = S();
  const first = updates.rows[0];
  if (updates.state !== 'ready' || (!first && !roleOn(app, ownerId).runs)) return null;
  const folds = typeof open === 'boolean';
  return h('button', {
    type: 'button', 'data-mv2': 'pull-fact', 'data-fact': 'updates', 'data-updates': 'strip', 'data-folds': folds ? '' : undefined,
    'aria-expanded': folds ? String(open) : undefined, 'aria-controls': folds && open ? controls : undefined,
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => onPress(!open, e.currentTarget),
  },
    Glyph({ name: 'Megaphone', size: 18 }),
    h('span', { 'data-mv2': 'pull-fact-text' },
      h('b', null, T.title, first && isFresh(first.createdAt, Date.now()) ? h('i', { 'data-updates': 'new' }, T.fresh) : null),
      h('small', { 'data-updates': 'first' }, first ? T.first(ago(first.createdAt), oneLine(first.body)) : T.nothing)),
    Glyph({ name: folds ? 'ChevronDown' : 'ChevronRight', size: 16 }));
}

// ── one post ──────────────────────────────────────────────────────

/** A round button with "more" behind it: the lines of the dialog come from `lines`. */
function More({ label, title, lines, listing }: { label: string; title: string; lines: any; listing: string }) {
  const btn = useRef(null);
  const [open, setOpen] = useState(false);
  return h(React.Fragment, null,
    h('button', { type: 'button', ref: btn, 'data-updates': 'more', 'aria-label': label, 'aria-haspopup': 'dialog', onClick: () => setOpen(true) }, Glyph({ name: 'MoreHorizontal', size: 20 })),
    open ? h(window.ListingActions.Dialog, { title, listing, actions: lines, returnFocus: btn.current, onClose: () => setOpen(false) }) : null);
}

const toast = (app, words: string, ok?: boolean) => { if (app.toast) app.toast(words, ok ? 'gold' : 'red'); };

function Comment({ c, post, host, me, manages, onDelete, onReport }: { c: any; post: any; host: any; me: any; manages: any; onDelete: Fn; onReport: any }) {
  const T = S();
  const isHost = c.user_id === host.id;
  const own = !!me && c.user_id === me;
  const name = own && !isHost ? T.you : c.author_name || '';
  const lines = [
    (own || manages) && { key: 'delete', icon: 'Trash2', label: T.deleteComment, onClick: () => onDelete(c) },
    !own && { key: 'report', icon: 'Flag', label: T.reportComment, onClick: () => onReport({ type: 'comment', id: c.id }) },
  ].filter(Boolean);
  return h('li', { 'data-updates': 'comment', 'data-host': isHost ? '' : undefined },
    isHost ? h(window.UI.Avatar, { src: host.logo, name: host.name, size: 28, rounded: 'full', fit: host.fit })
      : h('span', { 'data-updates': 'initial', 'aria-hidden': 'true' }, (name[0] || '').toUpperCase()),
    h('div', null,
      h('div', { 'data-updates': 'top' }, h('b', null, name), isHost ? h('span', { 'data-updates': 'host' }, T.organiser) : null,
        h('time', { dateTime: c.created_at }, ago(c.created_at)),
        h(More, { label: T.commentMenu(name), title: T.commentTitle, lines, listing: 'update:' + post.id })),
      h('p', null, c.body)));
}

/** The comments of one post, oldest first, and the box to add one. */
function Thread({ post, host, app, manages, onCount, onReport, shift }: { post: any; host: any; app: any; manages: any; onCount: Fn; onReport: any; shift: Fn }) {
  const T = S();
  const G = window.MapV2Strings.sheet.engage;
  const sb = window.CC_SUPABASE;
  const me = app.realUser && app.realUser.id;
  const [rows, setRows] = useState(null);
  const [size, setSize] = useState(COMMENTS);
  const [failed, setFailed] = useState(false);
  const [text, setText, forgetText] = window.useKept('comment:' + post.id, '');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const COLS = 'id, user_id, body, author_name, created_at';

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { data, error } = await sb.from('content_comments').select(COLS).eq('target_type', TYPE).eq('target_id', post.id)
          .order('created_at', { ascending: false }).limit(size);
        if (error || !Array.isArray(data)) throw error || new Error('load');
        if (!live) return;
        setRows(data.slice().reverse());
        setFailed(false);
        if (data.length < size) onCount(data.length);   // all of them are here: the count beside the button is exact
      } catch (e) { if (live) { setFailed(true); setRows((r) => r || []); } }
    })();
    return () => { live = false; };
  }, [post.id, size]);

  const words = text.trim();
  const send = async (e) => {
    e.preventDefault();
    if (!me || !words || busy) return;
    setBusy(true);
    setNote('');
    try {
      const { data, error } = await sb.from('content_comments').insert({ target_type: TYPE, target_id: post.id, user_id: me, body: words.slice(0, E().BODY_MAX) }).select(COLS).single();
      if (error) throw error;
      setRows((r) => (r || []).concat(data));
      shift(1);
      setText('');
      forgetText();
    } catch (err) { setNote(err && err.code === '54000' ? G.slowDown : G.saveError); }
    setBusy(false);
  };
  const remove = async (c) => {
    try {
      const { error } = await sb.from('content_comments').delete().eq('id', c.id);
      if (error) throw error;
      setRows((r) => (r || []).filter((x) => x.id !== c.id));
      shift(-1);
      toast(app, T.deleted, true);
    } catch (err) { toast(app, T.failed); }
  };

  const list = rows || [];
  return h('div', { 'data-updates': 'thread', 'aria-busy': rows ? undefined : 'true' },
    rows && list.length >= size ? h('button', { type: 'button', 'data-updates': 'earlier', onClick: () => setSize(size + COMMENTS) }, T.earlier) : null,
    list.length ? h('ul', { role: 'list', 'aria-label': G.comments }, list.map((c) => h(Comment, { key: c.id, c, post, host, me, manages, onDelete: remove, onReport }))) : null,
    failed ? h('p', { 'data-updates': 'note' }, G.loadError) : null,
    rows && !list.length && !failed && post.commentsOpen ? h('p', { 'data-updates': 'note' }, G.none) : null,
    !post.commentsOpen ? h('p', { 'data-updates': 'note' }, T.commentsOff)
      : !me ? h('button', { type: 'button', 'data-updates': 'sign-in', onClick: () => app.showSignIn() }, T.signIn)
        : h('form', { 'data-updates': 'say', onSubmit: send },
          h('textarea', { rows: 1, maxLength: E().BODY_MAX, 'aria-label': G.compose, placeholder: G.compose, value: text, onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => setText(e.target.value) }),
          h('button', { type: 'submit', 'data-updates': 'go', disabled: busy || !words }, busy ? G.posting : G.post)),
    note ? h('p', { 'data-updates': 'note', role: 'status' }, note) : null);
}

function Post({ post, eventId, host, app, role, talk, onTalk, told, onTold, onChange, onReport }: { post: any; eventId: any; host: any; app: any; role: any; talk: any; onTalk: Fn; told: any; onTold: Fn; onChange: Fn; onReport: Fn }) {
  const T = S();
  const G = window.MapV2Strings.sheet.engage;
  const sb = window.CC_SUPABASE;
  const me = app.realUser && app.realUser.id;
  const [tray, setTray] = useState(false);
  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState(null);   // the button that opened it
  const busy = useRef(false);
  const reactBtn = useRef(null);
  const counts = talk.counts[post.id] || {};
  const mine = talk.mine[post.id] || null;
  const said = talk.comments[post.id] || 0;
  const sum = total(counts);
  const when = ago(post.createdAt);

  const pick = async (emoji: string) => {
    setTray(false);
    if (reactBtn.current) reactBtn.current.focus({ preventScroll: true });
    if (busy.current) return;
    busy.current = true;
    const step = E().applyReaction(counts, mine, emoji);
    onTalk(post.id, { counts: step.counts, mine: step.mine });
    try { await E().saveReaction(sb, TYPE, post.id, me, emoji, step.write); } catch (e) {
      onTalk(post.id, { counts, mine });
      toast(app, T.failed);
    }
    busy.current = false;
  };
  const send = (method: string, body?: any) => window.authedFetch(api(eventId, post.id), { method, body: body ? JSON.stringify(body) : undefined })
    .then((r) => !!(r && r.ok), () => false);
  const flip = async () => {
    const next = !post.commentsOpen;
    const ok = await send('PATCH', { comments_open: next });
    if (ok) onChange(post.id, { commentsOpen: next });
    toast(app, ok ? (next ? T.turnedOn : T.commentsOff) : T.failed, ok);
  };
  const remove = async () => {
    if (!window.confirm(T.removeAsk)) return;
    const ok = await send('DELETE');
    if (ok) onChange(post.id, null);
    toast(app, ok ? T.removed : T.failed, ok);
  };
  const tell = async () => {
    const next = !told;
    const ok = await window.authedFetch('/api/events/' + encodeURIComponent(eventId) + '/notify-preference', { method: 'POST', body: JSON.stringify({ notify_updates: next }) })
      .then((r) => !!(r && r.ok), () => false);
    if (ok) onTold(next);
    toast(app, ok ? (next ? T.loudDone : T.quietDone) : T.failed, ok);
  };
  const share = () => app.shareLink({ page: 'event', params: { id: eventId, update: post.id } });
  const lines = [
    { key: 'share', icon: 'Send', label: T.share, onClick: share },
    role.manages && { key: 'comments', icon: 'MessageCircle', label: post.commentsOpen ? T.turnOff : T.turnOn, onClick: flip },
    role.manages && { key: 'remove', icon: 'Trash2', label: T.remove, onClick: remove },
    !role.runs && told !== null && { key: 'told', icon: told ? 'BellOff' : 'Bell', label: told ? T.quiet : T.loud, onClick: tell },
    !role.runs && { key: 'report', icon: 'Flag', label: T.report, onClick: () => onReport({ type: TYPE, id: post.id }) },
  ].filter(Boolean);

  return h('article', { 'data-updates': 'post', 'data-update': post.id, 'data-open': open ? '' : undefined, tabIndex: -1, 'aria-label': T.post(when) },
    h('div', { 'data-updates': 'side' }, h(window.UI.Avatar, { src: host.logo, name: host.name, size: 40, rounded: 'full', fit: host.fit })),
    h('div', { 'data-updates': 'main' },
      h('div', { 'data-updates': 'top' }, h('b', null, host.name), h('time', { dateTime: post.createdAt }, when),
        h(More, { label: T.menu, title: T.menuTitle, lines, listing: 'update:' + post.id })),
      h('p', { 'data-updates': 'words' }, post.body),
      post.image ? h('button', { type: 'button', 'data-updates': 'photo', 'aria-label': T.openPhoto(post.alt), onClick: (e: React.MouseEvent<HTMLButtonElement>) => setPhoto(e.currentTarget) },
        h('img', { src: post.image, alt: '', loading: 'lazy', decoding: 'async' })) : null,
      h('div', { 'data-updates': 'do' },
        h('button', {
          type: 'button', ref: reactBtn, 'data-updates': 'react', 'data-mine': mine ? '' : undefined, 'aria-expanded': String(tray), 'aria-label': T.react(sum, mine && G.emoji[mine]),
          onClick: () => { if (!me) app.showSignIn(); else setTray(!tray); },
        }, mine ? h('span', { 'aria-hidden': 'true', 'data-updates': 'emoji' }, mine) : Glyph({ name: 'Heart', size: 20 }), sum > 0 ? h('span', { 'aria-hidden': 'true' }, sum) : null),
        h('button', { type: 'button', 'data-updates': 'talk', 'aria-expanded': String(open), 'aria-label': T.comments(said), onClick: () => setOpen(!open) },
          Glyph({ name: 'MessageCircle', size: 20 }), said > 0 ? h('span', { 'aria-hidden': 'true' }, said) : null),
        h('button', { type: 'button', 'data-updates': 'share', 'aria-label': T.share, onClick: share }, Glyph({ name: 'Send', size: 20 }))),
      tray ? h('div', { 'data-updates': 'tray', role: 'group', 'aria-label': T.choose }, E().EMOJI.map((e) => h('button', {
        key: e, type: 'button', 'data-emoji': e, 'aria-pressed': String(mine === e), 'aria-label': G.emoji[e], onClick: () => pick(e),
      }, h('span', { 'aria-hidden': 'true', 'data-updates': 'emoji' }, e)))) : null,
      sum > 0 && (open || tray) ? h('p', { 'data-updates': 'tally' }, E().EMOJI.filter((e) => counts[e] > 0).map((e) => h('span', { key: e, 'aria-label': G.reactLabel(G.emoji[e], counts[e]) }, e + ' ' + counts[e]))) : null),
    open ? h(Thread, {
      post, host, app, manages: role.manages, onReport, onCount: (n) => onTalk(post.id, { comments: n }), shift: (d) => onTalk(post.id, { comments: Math.max(0, said + d) }),
    }) : null,
    photo ? ReactDOM.createPortal(h(window.MapV2Gallery.Viewer, {
      images: [{ url: post.image, caption: post.alt }], index: 0, strings: window.MapV2Strings.sheet.gallery, returnFocus: photo, onIndex: () => {}, onClose: () => setPhoto(null),
    }), document.body) : null);
}

// ── writing one ───────────────────────────────────────────────────

/** Posts one update (also from Me, me-identity.tsx). Throws when the server did not take it. The photo is uploaded with the post, never before. */
async function send(eventId: string, form: { text: string; photo: File | null; alt: string }) {
  const PP = window.CCPlacePosts;
  const words: string = PP.cleanBody(form.text);
  const body: { body: string; image_url?: string; image_alt?: string } = { body: words };
  if (form.photo) {
    body.image_url = await window.uploadImage(form.photo, { scope: 'event-update', entityId: eventId });
    body.image_alt = PP.cleanAlt(form.alt);
  }
  const r = await window.authedFetch(api(eventId), { method: 'POST', body: JSON.stringify(body) });
  const j = r && r.ok ? await r.json() : null;
  if (!j || !j.update) throw new Error('post');
  return { words, update: fromRow(j.update), told: Number(j.told) || 0 };
}

/** onPosted(update) after the server has it. The photo is uploaded with the post, never before. */
function Composer({ eventId, onPosted }: { eventId: any; onPosted: Fn }) {
  const app = window.useApp();
  const T = S();
  const PP = window.CCPlacePosts;             // one set of rules for a photo in a post
  const ev = app.findEvent(eventId);
  // not posted yet, and not lost when the form closes (store.tsx)
  const [text, setText, forgetText] = window.useKept('update:' + eventId, '');
  const [photo, setPhoto, forgetPhoto] = window.useKept('update-photo:' + eventId, null);
  const [alt, setAlt, forgetAlt] = window.useKept('update-alt:' + eventId, '');
  const [thumb, setThumb] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const file = useRef(null);
  useEffect(() => {
    if (!photo || typeof URL === 'undefined' || !URL.createObjectURL) { setThumb(''); return undefined; }
    const url = URL.createObjectURL(photo);
    setThumb(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  const choose = async (e) => {
    const picked = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!picked) return;
    const f = await window.CCPhoto.shrink(picked);      // a phone's photo, small enough to send, before its size is judged
    const bad = PP.photoProblem(f);
    setNote(bad);
    if (!bad) setPhoto(f);
  };
  const words = PP.cleanBody(text);
  const ready = !!words && (!photo || !!PP.cleanAlt(alt));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setNote('');
    try {
      const done = await send(eventId, { text, photo, alt });
      setText('');
      setPhoto(null);
      setAlt('');
      [forgetText, forgetPhoto, forgetAlt].forEach((forget) => forget());
      if (app.noteUpdate) app.noteUpdate(eventId, words);
      toast(app, T.posted(done.told), true);
      setBusy(false);
      if (onPosted) onPosted(done.update);
      return;
    } catch (err) { setNote(T.failed); }
    setBusy(false);
  };
  const left = UPDATE_MAX - text.length;
  const known = ev ? window.DATA.eventCounts(ev) : null;   // only the organiser is given these
  const onMap = !!ev && (ev.visibility || 'public') === 'public' && typeof ev.lat === 'number';
  return h('form', { 'data-updates': 'form', onSubmit: submit },
    h('textarea', { rows: 5, maxLength: UPDATE_MAX, 'aria-label': T.body, placeholder: T.placeholder, value: text, onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => setText(e.target.value) }),
    left <= LEFT_FROM ? h('p', { 'data-updates': 'note', 'aria-live': 'polite' }, T.left(left)) : null,
    photo ? h('div', { 'data-updates': 'attach' },
      thumb ? h('img', { src: thumb, alt: '' }) : null,
      h('label', null, h('span', null, T.photoAlt), h('input', { type: 'text', maxLength: ALT_MAX, value: alt, required: true, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setAlt(e.target.value) })),
      h('p', { 'data-updates': 'note' }, T.photoWhy + ' ' + T.photoConsent)) : null,
    h('input', { ref: file, type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true, 'aria-label': T.photo, onChange: choose }),
    h('button', { type: 'button', 'data-updates': 'plain', disabled: busy, onClick: () => { if (photo) { setPhoto(null); setAlt(''); } else file.current.click(); } },
      Glyph({ name: photo ? 'X' : 'Camera', size: 16 }), photo ? T.photoOff : T.photo),
    h('p', { 'data-updates': 'told' }, Glyph({ name: 'Bell', size: 18 }), h('span', null, [known ? T.told(known.connected, known.considering) : T.toldAll, T.unless, onMap && T.onMap, T.stays].filter(Boolean).join(' '))),
    note ? h('p', { 'data-updates': 'note', role: 'alert' }, note) : null,
    h('button', { type: 'submit', 'data-updates': 'go', disabled: busy || !ready }, busy ? T.sending : T.send));
}

// ── the posts together ────────────────────────────────────────────

/**
 * updates   what useUpdates returned; without it the feed reads its own (`version` reads again)
 * frame     a fixed height with its own scroll, and onFull: the button under it
 * focusId   a post someone was sent a link to: it is shown, scrolled to and focused
 * listOnly  the form already stands above it (the portal): no line that opens one, and nothing at all while there is no post
 */
function Feed({ eventId, ownerId, updates, version, frame, id, onFull, focusId, listOnly }: { eventId: any; ownerId: any; updates?: any; version?: number; frame?: boolean; id?: string; onFull?: any; focusId?: any; listOnly?: boolean }) {
  const app = window.useApp();
  const T = S();
  const own = useUpdates(updates ? '' : eventId, version);
  const u = updates || own;
  const me = app.realUser && app.realUser.id;
  const role = roleOn(app, ownerId);
  const { talk, set, told, setTold } = useTalk(eventId, u.rows, me);
  const [all, setAll] = useState(false);
  const [writing, setWriting] = useState(null);   // the button that opened the form
  const [report, setReport] = useState(null);     // { type, id }
  const root = useRef(null);
  const ev = app.findEvent(eventId);
  const host = useMemo(() => {
    const c = (app.contributors || []).find((x) => x.id === ownerId);
    return { id: ownerId, name: (c && c.name) || (ev && ev.organizerName) || T.organiser, logo: c && c.profilePhoto, fit: c && window.UI.logoFit(c.kind) };
  }, [app.contributors, ownerId, ev]);

  const any = u.state === 'ready' && u.rows.length > 0;
  useEffect(() => { if (any && window.CCTaps && !app.preview) window.CCTaps.opened('event', eventId, 'updates'); }, [any, eventId]);

  const wanted = focusId && u.state === 'ready' ? u.rows.findIndex((x) => x.id === focusId) : -1;
  useEffect(() => {
    if (!focusId || u.state !== 'ready') return;
    if (wanted === -1) { if (app.toast) app.toast(T.gone, 'gold'); return; }
    const el = root.current && root.current.querySelector("[data-update='" + focusId + "']");
    if (!el) return;
    if (el.scrollIntoView) el.scrollIntoView({ block: 'center' });
    el.focus({ preventScroll: true });
  }, [focusId, u.state]);

  if (u.state === 'off' || u.state === 'loading') return null;
  if (u.state === 'error') {
    return h('div', { 'data-updates': 'error' }, h('p', { 'data-updates': 'note' }, T.loadError), h('button', { type: 'button', 'data-updates': 'plain', onClick: u.reload }, T.again));
  }
  if (!any && (listOnly || !role.runs)) return null;

  const ask = (what) => { if (window.CCReport.signedIn(app)) setReport(what); else app.showSignIn(); };
  const change = (pid, patch) => { u.change(pid, patch); if (!patch && app.noteUpdate && u.rows[0] && u.rows[0].id === pid) app.noteUpdate(eventId, null); };
  const shown = frame || all || wanted >= SHOWN ? u.rows : u.rows.slice(0, SHOWN);
  const rest = u.rows.length - shown.length;
  const list = [
    role.runs && !listOnly ? h('button', { key: 'write', type: 'button', 'data-updates': 'ask', 'aria-haspopup': 'dialog', onClick: (e: React.MouseEvent<HTMLButtonElement>) => setWriting(e.currentTarget) },
      h(window.UI.Avatar, { src: host.logo, name: host.name, size: 40, rounded: 'full', fit: host.fit }), h('span', null, T.ask), h('b', { 'aria-hidden': 'true' }, T.write)) : null,
  ].concat(shown.map((post) => h(Post, { key: post.id, post, eventId, host, app, role, talk, onTalk: set, told, onTold: setTold, onChange: change, onReport: ask })));
  return h('div', { ref: root, id, 'data-updates': 'feed', 'data-frame': frame ? '' : undefined, 'data-more': frame && u.rows.length > 1 ? '' : undefined },
    frame ? h('div', { 'data-updates': 'scroll', tabIndex: 0, role: 'region', 'aria-label': T.frame(host.name) }, list) : h('div', { 'data-updates': 'list' }, list),
    frame && onFull ? h('button', { type: 'button', 'data-updates': 'all', onClick: onFull }, T.fullPage(u.rows.length), Glyph({ name: 'ChevronRight', size: 16 })) : null,
    !frame && rest > 0 ? h('button', { type: 'button', 'data-updates': 'all', onClick: () => setAll(true) }, T.more(rest)) : null,
    writing ? h(window.ListingActions.Dialog, { title: T.newTitle, listing: 'event:' + eventId, returnFocus: writing, onClose: () => setWriting(null) },
      h(Composer, { eventId, onPosted: () => { setWriting(null); u.reload(); } })) : null,
    report ? ReactDOM.createPortal(h(window.CCReport.Dialog, {
      targetType: report.type, targetId: report.id, strings: window.MapV2Strings.report, returnFocus: null, onClose: () => setReport(null),
      onSent: (words) => { if (app.toast) app.toast(words || window.MapV2Strings.report.thanks, 'gold'); setReport(null); },
    }), document.body) : null);
}

export const EventUpdates = { useUpdates, Strip, Feed, Composer, send, roleOn, isFresh, UPDATE_MAX, ALT_MAX };
window.EventUpdates = EventUpdates;
