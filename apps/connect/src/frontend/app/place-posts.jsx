// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Visitor posts on a Place (migration 223)
//  ------------------------------------------------------------------
//  A signed-in person shares a short note, with one optional photo, on a Place. It waits until the Place's owner approves it
//  (founder, 2026-12-22); only then does anybody else see it.
//
//    window.CCPlacePosts.Section      the Place page: approved posts, one's own waiting ones, and the form
//    window.CCPlacePosts.useWaiting   the Dashboard: what waits for this Contributor, and what already shows
//    window.CCPlacePosts.Approvals    the Dashboard's Suggestions tab: Approve, Decline, Take down
//    window.CCPlacePosts.WaitingLine  the Dashboard's Overview: "2 visitor posts wait for you"
//
//  The database is the wall (Row Level Security): a waiting post is readable only by its author, the Place's owner and team
//  and an admin, the status is set by the database, and only decide_place_post() changes it. This file only asks and paints.
//  Before migration 223 is applied the table is missing: the form shows as a preview and does not save, and the Dashboard
//  shows nothing. On a demo listing anybody can try the form and nothing is sent, because nobody looks after that account. Text is rendered as text. Styles: the comment styles of assets/map-v2.css ([data-engage]) and utilities.
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const { useState, useEffect, useCallback, useRef } = React;

  const BODY_MIN = 3;
  const BODY_MAX = 1000;
  const ALT_MAX = 300;
  const SHOWN = 20;
  const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  const PHOTO_MAX = 5 * 1024 * 1024;
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  // eslint-disable-next-line no-control-regex
  const BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;

  const STR = {
    title: 'From visitors',
    share: 'Share something about this place',
    shareOwn: 'Post on this page',
    hint: 'A short note or a photo, like a thank-you or how a visit went. The owner approves it before it shows.',
    hintOwn: 'You look after this place, so your post shows straight away.',
    preview: 'A preview: you can fill in the form, but it saves only once posts on places go live.',
    previewSave: 'Not saved: posts on places are not live yet.',
    demo: 'This is a demo listing: you can try the form, but nothing is sent.',
    demoSave: 'Not sent: this is a demo listing.',
    body: 'Your post',
    left: (n) => n + ' characters left',
    photoAdd: 'Add a photo',
    photoRemove: 'Remove photo',
    photoAlt: 'Describe the photo',
    photoType: 'Use a JPEG, PNG or WebP photo.',
    photoSize: 'Use a photo smaller than 5 MB.',
    photoConsent: 'Only share a photo if the people in it are happy with that.',
    send: 'Send for approval',
    sendOwn: 'Post',
    sending: 'Sending…',
    cancel: 'Cancel',
    sent: 'Sent. It shows once the owner approves it.',
    posted: 'Your post is up.',
    failed: 'That did not work. Try again.',
    waitingLimit: 'You already have 3 posts waiting here. Wait for an answer first.',
    dailyLimit: 'That is enough posts for one day. Try again tomorrow.',
    notAllowed: 'You cannot post on this place.',
    waiting: 'Waiting for approval',
    declined: 'Not shown',
    remove: 'Delete',
    removeAsk: 'Delete this post?',
    removed: 'The post is deleted.',
    queueTitle: 'Visitor posts',
    queueLead: 'People shared these about your places. A post shows on the place’s page only once you approve it.',
    approve: 'Approve',
    decline: 'Decline',
    takeDown: 'Take down',
    approved: 'Approved. It shows on the place’s page now.',
    declinedToast: 'Declined. It does not show.',
    takenDown: 'Taken down.',
    about: (name) => 'About ' + name,
    showing: 'Showing now',
    line: (n) => (n === 1 ? '1 visitor post waits for you' : n + ' visitor posts wait for you'),
    lineSub: 'Approve or decline what people shared about your places.',
  };

  // ── pure helpers ──────────────────────────────────────────────────

  const isUuid = (v) => typeof v === 'string' && UUID_RE.test(v);

  /** The text as the database keeps it: no control or direction-override characters, trimmed, at most 1000 characters. */
  function cleanBody(t) {
    return String(t == null ? '' : t).replace(/\r\n?/g, '\n').replace(BAD, '').trim().slice(0, BODY_MAX);
  }
  /** A photo's description: one line, at most 300 characters. */
  function cleanAlt(t) {
    return String(t == null ? '' : t).replace(/[\t\r\n]+/g, ' ').replace(BAD, '').trim().slice(0, ALT_MAX);
  }
  /** '' when the photo may be sent, else what is wrong with it. */
  function photoProblem(file) {
    if (!file) return '';
    if (PHOTO_TYPES.indexOf(file.type) === -1) return STR.photoType;
    return file.size > PHOTO_MAX ? STR.photoSize : '';
  }
  /** Ready to send: some words, and a description for a photo. */
  function ready(form) {
    return cleanBody(form && form.body).length >= BODY_MIN && (!form.photo || cleanAlt(form.alt).length > 0);
  }
  /** The plain sentence for a refused insert (the database's own words are codes). */
  function reasonFor(err) {
    const m = String((err && err.message) || '');
    if (/place_post_waiting_limit/.test(m)) return STR.waitingLimit;
    if (/place_post_daily_limit/.test(m)) return STR.dailyLimit;
    if (/place_post_not_allowed/.test(m)) return STR.notAllowed;
    return STR.failed;
  }
  const missingTable = (err) => !!err && (err.code === '42P01' || err.code === 'PGRST205' || err.code === 'PGRST200'
    || (/place_posts/.test(String(err.message || '')) && /does not exist|schema cache|relationship/.test(String(err.message || ''))));

  function fromRow(r) {
    if (!r || typeof r.id !== 'string') return null;
    return {
      id: r.id, placeId: r.place_id, authorId: r.author_id, name: r.author_name || '',
      body: typeof r.body === 'string' ? r.body : '',
      image: window.UI && window.UI.safeUrl ? window.UI.safeUrl(r.image_url || '') : '',
      alt: typeof r.image_alt === 'string' ? r.image_alt : '',
      status: r.status || 'pending', createdAt: r.created_at || '',
      placeName: r.place && typeof r.place.name === 'string' ? r.place.name : '',
    };
  }
  const rows = (data) => (Array.isArray(data) ? data.map(fromRow).filter(Boolean) : []);

  /** May this person decide on (and so post straight onto) this place? The database checks the same again. */
  function looksAfter(app, ownerId) {
    const me = app && app.realUser && app.realUser.id;
    if (!me) return false;
    return me === ownerId || !!app.isAdmin || (app.listingRole === 'editor' && !!ownerId && app.activeContributorId === ownerId);
  }

  // ── reads and writes ──────────────────────────────────────────────

  const COLS = 'id, place_id, author_id, author_name, body, image_url, image_alt, status, created_at';

  /** What this person sees on the page: the approved posts, then their own that wait or were declined. */
  async function listForPlace(sb, placeId, me) {
    const shown = await sb.from('place_posts').select(COLS).eq('place_id', placeId).eq('status', 'approved')
      .order('created_at', { ascending: false }).limit(SHOWN);
    if (shown.error) { if (missingTable(shown.error)) return { missing: true, shown: [], mine: [] }; throw shown.error; }
    let mine = [];
    if (me) {
      const own = await sb.from('place_posts').select(COLS).eq('place_id', placeId).eq('author_id', me).neq('status', 'approved')
        .order('created_at', { ascending: false }).limit(SHOWN);
      if (!own.error) mine = rows(own.data);
    }
    return { missing: false, shown: rows(shown.data), mine };
  }

  /** Posts on this Contributor's places in one status, oldest waiting first, newest showing first. */
  async function listForOwner(sb, ownerId, status) {
    const { data, error } = await sb.from('place_posts').select(COLS + ', place:places!inner(id, name, created_by)')
      .eq('place.created_by', ownerId).eq('status', status).order('created_at', { ascending: status === 'pending' }).limit(50);
    if (error) { if (missingTable(error)) return []; throw error; }
    return rows(data);
  }

  async function send(sb, placeId, me, form) {
    const row = { place_id: placeId, author_id: me, body: cleanBody(form.body) };
    if (form.photo) {
      row.image_url = await window.uploadImage(form.photo, { scope: 'place-post', entityId: placeId });
      row.image_alt = cleanAlt(form.alt);
    }
    const { data, error } = await sb.from('place_posts').insert(row).select(COLS).single();
    if (error) throw error;
    return fromRow(data);
  }

  async function decide(sb, id, action) {
    const { data, error } = await sb.rpc('decide_place_post', { _id: id, _action: action });
    if (error) throw error;
    if (!data || data.success !== true) throw new Error((data && data.reason) || 'decide');
    return data.status;
  }

  async function removeOwn(sb, post) {
    const { error } = await sb.from('place_posts').delete().eq('id', post.id);
    if (error) throw error;
    // The photo sits in the author's own folder: take it along. A photo that stays behind is linked from nowhere.
    const at = post.image ? post.image.indexOf('/profile-media/') : -1;
    if (at !== -1 && sb.storage) {
      try { await sb.storage.from('profile-media').remove([post.image.slice(at + '/profile-media/'.length)]); } catch (e) { /* best effort */ }
    }
  }

  // ── pieces ────────────────────────────────────────────────────────

  const toast = (app, text, tone) => { if (app && app.toast) app.toast(text, tone || 'gold'); };
  const ago = (iso) => (iso && window.MapV2Time ? window.MapV2Time.postedAgo(iso, Date.now()) : '');

  function PostBody({ post, tag }) {
    const when = ago(post.createdAt);
    return h(React.Fragment, null,
      h('div', { 'data-engage': 'comment-head' },
        h('strong', null, post.name),
        when ? h('time', { dateTime: post.createdAt }, when) : null,
        tag ? h('span', { 'data-pp': 'tag', className: 'px-2 py-0.5 rounded-full bg-accent text-gold-dark text-[11px] font-semibold' }, tag) : null),
      h('p', { 'data-engage': 'comment-body' }, post.body),
      post.image ? h('img', { src: post.image, alt: post.alt, loading: 'lazy', decoding: 'async', className: 'w-full max-h-80 object-cover rounded-2xl' }) : null);
  }

  function Compose({ own, trial, busy, note, onSend, onCancel }) {
    const [form, setForm] = useState({ body: '', photo: null, alt: '' });
    const [thumb, setThumb] = useState('');
    const [problem, setProblem] = useState('');
    const file = useRef(null);
    const up = (patch) => setForm((f) => Object.assign({}, f, patch));
    useEffect(() => {
      if (!form.photo || typeof URL === 'undefined' || !URL.createObjectURL) { setThumb(''); return undefined; }
      const url = URL.createObjectURL(form.photo);
      setThumb(url);
      return () => URL.revokeObjectURL(url);
    }, [form.photo]);
    const pick = (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      const bad = photoProblem(f);
      setProblem(bad);
      if (!bad) up({ photo: f });
    };
    const submit = (e) => { e.preventDefault(); if (!busy && ready(form)) onSend(form); };
    const left = BODY_MAX - form.body.length;
    return h('form', { 'data-engage': 'compose', 'data-pp': 'form', onSubmit: submit },
      h('p', { 'data-engage': 'note' }, own ? STR.hintOwn : STR.hint),
      trial ? h('p', { 'data-engage': 'note', 'data-pp': 'preview' }, trial) : null,
      h('textarea', { 'aria-label': STR.body, rows: 3, maxLength: BODY_MAX, value: form.body, onChange: (e) => up({ body: e.target.value }) }),
      h('input', { ref: file, type: 'file', accept: PHOTO_TYPES.join(','), className: 'hidden', 'aria-label': STR.photoAdd, tabIndex: -1, onChange: pick }),
      form.photo ? h('div', { className: 'flex items-start gap-3', 'data-pp': 'photo' },
        thumb ? h('img', { src: thumb, alt: '', className: 'w-20 h-20 object-cover rounded-xl shrink-0' }) : null,
        h('div', { className: 'flex-1 min-w-0 space-y-2' },
          h('input', { type: 'text', className: window.UI.inputCls, 'aria-label': STR.photoAlt, placeholder: STR.photoAlt, maxLength: ALT_MAX, value: form.alt, onChange: (e) => up({ alt: e.target.value }) }),
          h('p', { 'data-engage': 'note' }, STR.photoConsent),
          h('button', { type: 'button', 'data-engage': 'delete', onClick: () => up({ photo: null, alt: '' }) }, STR.photoRemove)))
        : h('button', { type: 'button', 'data-engage': 'sign-in', onClick: () => file.current && file.current.click() }, STR.photoAdd),
      problem || note ? h('p', { 'data-engage': 'note', role: 'alert' }, problem || note) : null,
      h('div', { 'data-engage': 'compose-foot' },
        h('span', { 'data-engage': 'left' }, left <= 100 ? STR.left(left) : ''),
        h('div', { className: 'flex gap-2' },
          h('button', { type: 'button', 'data-engage': 'delete', disabled: busy, onClick: onCancel }, STR.cancel),
          h('button', { type: 'submit', 'data-engage': 'post', disabled: busy || !ready(form) }, busy ? STR.sending : own ? STR.sendOwn : STR.send))));
  }

  // ── the Place page ────────────────────────────────────────────────

  // Defined once: a wrapper made inside Section would be a new component on every render, and the form would lose its text
  function Plain({ children }) { return h('section', null, children); }

  /** `closed` (a cancelled place): approved posts still show, nobody can add one. `demo`: the form opens and sends nothing. */
  function Section({ placeId, ownerId, closed, demo, Wrap }) {
    const app = window.useApp ? window.useApp() : {};
    const sb = window.CC_SUPABASE;
    const me = (app.realUser && app.realUser.id) || '';
    const [data, setData] = useState({ state: 'loading', shown: [], mine: [] });
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState('');

    const load = useCallback(async () => {
      if (!sb || !isUuid(placeId)) { setData({ state: 'off', shown: [], mine: [] }); return; }
      try {
        const r = await listForPlace(sb, placeId, me);
        setData({ state: r.missing ? 'preview' : 'ready', shown: r.shown, mine: r.mine });
      } catch (e) { setData({ state: 'error', shown: [], mine: [] }); }
    }, [placeId, me]);   // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { setOpen(false); setNote(''); load(); }, [load]);

    const canAdd = !closed && (data.state === 'ready' || data.state === 'preview');
    if (!canAdd && !data.shown.length && !data.mine.length) return null;

    const own = looksAfter(app, ownerId);
    // A trial saves nothing, so a guest may open the form too
    const trial = demo ? STR.demo : data.state === 'preview' ? STR.preview : '';
    const start = () => {
      if (!me && !trial) { if (app.showSignIn) app.showSignIn(); return; }
      setNote('');
      setOpen(true);
    };
    const submit = async (form) => {
      if (trial) { toast(app, demo ? STR.demoSave : STR.previewSave); return; }
      setBusy(true);
      setNote('');
      try {
        const post = await send(sb, placeId, me, form);
        setData((d) => (post.status === 'approved'
          ? Object.assign({}, d, { shown: [post].concat(d.shown) })
          : Object.assign({}, d, { mine: [post].concat(d.mine) })));
        setOpen(false);
        toast(app, post.status === 'approved' ? STR.posted : STR.sent);
      } catch (e) { setNote(reasonFor(e)); }
      setBusy(false);
    };
    const remove = async (post) => {
      if (typeof window.confirm === 'function' && !window.confirm(STR.removeAsk)) return;
      try {
        await removeOwn(sb, post);
        const keep = (list) => list.filter((p) => p.id !== post.id);
        setData((d) => Object.assign({}, d, { shown: keep(d.shown), mine: keep(d.mine) }));
        toast(app, STR.removed);
      } catch (e) { toast(app, STR.failed, 'error'); }
    };

    const Report = window.CCReport && window.CCReport.Action;
    const item = (post, tag) => h('li', { key: post.id, 'data-engage': 'comment', 'data-pp': 'post', 'data-status': post.status },
      h(PostBody, { post, tag }),
      h('div', { 'data-engage': 'comment-foot' },
        me && (post.authorId === me || app.isAdmin) ? h('button', { type: 'button', 'data-engage': 'delete', onClick: () => remove(post) }, STR.remove) : null,
        Report && post.status === 'approved' ? h(Report, { targetType: 'place_post', targetId: post.id, ownerId: post.authorId }) : null));

    return h(Wrap || Plain, { id: 'visitor-posts', title: STR.title },
      data.mine.length || data.shown.length ? h('ul', { 'data-engage': 'list', role: 'list' },
        data.mine.map((p) => item(p, p.status === 'declined' ? STR.declined : STR.waiting)),
        data.shown.map((p) => item(p))) : null,
      !canAdd ? null : open
        ? h(Compose, { own, trial, busy, note, onSend: submit, onCancel: () => setOpen(false) })
        : h('button', { type: 'button', 'data-engage': 'sign-in', 'data-pp': 'open', onClick: start }, own ? STR.shareOwn : STR.share));
  }

  // ── the Dashboard ─────────────────────────────────────────────────

  function useWaiting(ownerId) {
    const app = window.useApp ? window.useApp() : {};
    const sb = window.CC_SUPABASE;
    const signedIn = !!app.realUser;
    const [waiting, setWaiting] = useState([]);
    const [showing, setShowing] = useState([]);
    const [busy, setBusy] = useState(false);
    const load = useCallback(async () => {
      if (!sb || !signedIn || !isUuid(ownerId)) { setWaiting([]); setShowing([]); return; }
      try {
        const [w, s] = await Promise.all([listForOwner(sb, ownerId, 'pending'), listForOwner(sb, ownerId, 'approved')]);
        setWaiting(w);
        setShowing(s);
      } catch (e) { /* the rest of the Dashboard does not depend on this */ }
    }, [ownerId, signedIn]);   // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { load(); }, [load]);
    const act = async (post, action) => {
      if (busy) return;
      setBusy(true);
      try {
        await decide(sb, post.id, action);
        toast(app, action === 'approve' ? STR.approved : post.status === 'approved' ? STR.takenDown : STR.declinedToast);
      } catch (e) { toast(app, STR.failed, 'error'); }
      await load();
      setBusy(false);
    };
    return { waiting, showing, busy, act };
  }

  function Approvals({ posts, canEdit }) {
    const { Button } = window.UI;
    if (!posts || (!posts.waiting.length && !posts.showing.length)) return null;
    const row = (post, buttons) => h('li', { key: post.id, className: 'bg-card rounded-2xl border border-border p-4 space-y-2', 'data-pp': 'row', 'data-status': post.status },
      h('p', { className: 'text-xs text-muted-foreground' }, STR.about(post.placeName)),
      h(PostBody, { post }),
      canEdit ? h('div', { className: 'flex gap-2 pt-1' }, buttons) : null);
    const btn = (label, variant, icon, post, action) => h(Button, { key: action, variant, size: 'sm', icon, className: 'min-h-[44px]', disabled: posts.busy, onClick: () => posts.act(post, action) }, label);
    return h('section', { className: 'space-y-3 mb-6', 'data-pp': 'approvals', 'aria-label': STR.queueTitle },
      h('div', null,
        h('h3', { className: 'text-foreground text-base' }, STR.queueTitle),
        h('p', { className: 'text-xs text-muted-foreground leading-relaxed' }, STR.queueLead)),
      posts.waiting.length ? h('ul', { className: 'space-y-3', role: 'list' }, posts.waiting.map((p) => row(p, [
        btn(STR.approve, 'primary', 'Check', p, 'approve'), btn(STR.decline, 'outline', 'X', p, 'decline')]))) : null,
      posts.showing.length ? h('details', { 'data-pp': 'showing' },
        h('summary', { className: 'min-h-[44px] flex items-center text-xs font-bold text-muted-foreground cursor-pointer' }, STR.showing + ' (' + posts.showing.length + ')'),
        h('ul', { className: 'space-y-3', role: 'list' }, posts.showing.map((p) => row(p, [btn(STR.takeDown, 'outline', 'X', p, 'decline')])))) : null);
  }

  function WaitingLine({ count, onOpen }) {
    if (!count) return null;
    return h('button', { type: 'button', onClick: onOpen, 'data-pp': 'waiting-line', className: 'w-full flex items-center gap-3 p-4 bg-card rounded-2xl border border-gold/40 text-left' },
      h('div', { className: 'flex-1' },
        h('p', { className: 'text-sm font-bold text-foreground' }, STR.line(count)),
        h('p', { className: 'text-xs text-muted-foreground' }, STR.lineSub)),
      window.Icon ? h(window.Icon, { name: 'ChevronRight', size: 16, className: 'text-gold' }) : null);
  }

  window.CCPlacePosts = {
    STR, Section, useWaiting, Approvals, WaitingLine,
    cleanBody, cleanAlt, photoProblem, ready, reasonFor, fromRow, looksAfter, missingTable, BODY_MAX,
  };
})();
