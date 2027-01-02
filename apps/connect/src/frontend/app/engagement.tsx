// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Reactions and comments (migrations 214 and 226)
//  ------------------------------------------------------------------
//  One row of five fixed reactions and one comment thread, under a news post
//  and under an event's "What to bring" list; the thread alone is also the talk in a Let's room (lets-room.tsx, migration 231). An event's updates draw their
//  own (event-updates.tsx) on the same tables, with the helpers from here.
//  The database is the wall:
//  Row Level Security decides who may read and write (a person acts only as
//  themselves, only on something they can already see); this file only asks
//  and paints. Comments are plain text, React escapes them, and an author
//  shows by first name only.
//
//  Public surface: window.CCEngagement = { Engagement, Reactions, Comments, EMOJI, isTarget, applyReaction, saveReaction, canDelete, BODY_MAX }.
//  Text: MapV2Strings.sheet.engage. Styles: assets/map-v2.css (tokens only).
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect, useCallback } = React;

const EMOJI = ['🙏', '❤️', '🎉', '🙌', '🔥'];
const TYPES = ['news_post', 'event_bring', 'event_update', 'lets_week'];
const BODY_MAX = 500;
const PAGE = 50;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Demo data has no real ids, and the tables only know uuids: nothing to react to.
function isTarget(type: string, id) {
  return TYPES.indexOf(type) !== -1 && typeof id === 'string' && UUID_RE.test(id);
}

// The next counts and "mine" when a person taps an emoji: the same one takes theirs back,
// another one moves their reaction. Returns the write to send as well.
function applyReaction(counts, mine, tapped) {
  const next = Object.assign({}, counts);
  const dec = (e) => { if (e && next[e] > 0) next[e] -= 1; if (e && next[e] === 0) delete next[e]; };
  if (mine === tapped) {
    dec(mine);
    return { counts: next, mine: null, write: 'delete' };
  }
  dec(mine);
  next[tapped] = (next[tapped] || 0) + 1;
  return { counts: next, mine: tapped, write: mine ? 'update' : 'insert' };
}

// Sends the write applyReaction asked for. Throws when the database refuses it, so the caller can put the screen back.
async function saveReaction(sb, type: string, id, me, emoji, write: string) {
  const mine = (q) => q.eq('target_type', type).eq('target_id', id).eq('user_id', me);
  const table = sb.from('content_reactions');
  const res = await (write === 'delete' ? mine(table.delete())
    : write === 'update' ? mine(table.update({ emoji }))
      : table.insert({ target_type: type, target_id: id, user_id: me, emoji }));
  if (res && res.error) throw res.error;
}

// The author, the owner of the post or event, and an admin may delete (the database says the same).
function canDelete(comment, me, ownerId, isAdmin: boolean) {
  if (!comment || !me) return false;
  return comment.user_id === me || (!!ownerId && ownerId === me) || !!isAdmin;
}

function S() { return window.MapV2Strings.sheet.engage; }

function Reactions({ type, id, app }: { type: any; id: any; app: any }) {
  const sb = window.CC_SUPABASE;
  const me = app.realUser && app.realUser.id;
  const [counts, setCounts] = useState({});
  const [mine, setMine] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { data } = await sb.from('content_reaction_counts').select('emoji, count').eq('target_type', type).eq('target_id', id);
        if (live && Array.isArray(data)) setCounts(Object.fromEntries(data.filter((r) => EMOJI.indexOf(r.emoji) !== -1).map((r) => [r.emoji, r.count])));
        if (me) {
          const own = await sb.from('content_reactions').select('emoji').eq('target_type', type).eq('target_id', id).eq('user_id', me).maybeSingle();
          if (live && own && own.data && EMOJI.indexOf(own.data.emoji) !== -1) setMine(own.data.emoji);
        }
      } catch (e) { /* reactions are optional */ }
    })();
    return () => { live = false; };
  }, [type, id, me]);

  const tap = async (emoji: string) => {
    if (!me) { setNote(S().signInToReact); if (app.showSignIn) app.showSignIn(); return; }
    if (busy) return;
    setNote('');
    const before = { counts, mine };
    const step = applyReaction(counts, mine, emoji);
    setCounts(step.counts);
    setMine(step.mine);
    setBusy(true);
    try {
      await saveReaction(sb, type, id, me, emoji, step.write);
    } catch (e) {
      setCounts(before.counts);
      setMine(before.mine);
      setNote(S().saveError);
    }
    setBusy(false);
  };

  const T = S();
  return h('div', { 'data-engage': 'reactions' },
    h('div', { role: 'group', 'aria-label': T.reactions, 'data-engage': 'chips' },
      EMOJI.map((e) => h('button', {
        key: e, type: 'button', 'data-engage': 'react', 'data-emoji': e,
        'aria-pressed': mine === e ? 'true' : 'false',
        'aria-label': T.reactLabel(T.emoji[e], counts[e] || 0),
        onClick: () => tap(e),
      }, h('span', { 'aria-hidden': 'true' }, e), counts[e] > 0 ? h('span', { 'aria-hidden': 'true', 'data-engage': 'count' }, counts[e]) : null))),
    note ? h('p', { 'data-engage': 'note', role: 'status' }, note) : null);
}

/** `gate`: what stands where the words are written while this person may not write yet. `refresh`: another number reads the comments again. */
function Comments({ type, id, ownerId, app, gate, refresh }: { type: any; id: any; ownerId: any; app: any; gate?: React.ReactNode; refresh?: number }) {
  const sb = window.CC_SUPABASE;
  const me = app.realUser && app.realUser.id;
  const isAdmin = !!app.isAdmin;
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    try {
      const { data, error } = await sb.from('content_comments').select('id, user_id, body, author_name, created_at')
        .eq('target_type', type).eq('target_id', id).order('created_at', { ascending: false }).limit(PAGE);
      if (error || !Array.isArray(data)) throw error || new Error('load');
      setRows(data);
      setFailed(false);
    } catch (e) {
      setFailed(true);
      setRows((r) => r || []);
    }
  }, [type, id]);
  useEffect(() => { load(); }, [load, refresh]);

  const T = S();
  const clean = text.trim();
  const submit = async (e) => {
    e.preventDefault();
    if (!me || !clean || busy) return;
    setBusy(true);
    setNote('');
    try {
      const { data, error } = await sb.from('content_comments').insert({ target_type: type, target_id: id, user_id: me, body: clean.slice(0, BODY_MAX) })
        .select('id, user_id, body, author_name, created_at').single();
      if (error) throw error;
      setRows((r) => [data].concat(r || []));
      setText('');
    } catch (err) {
      setNote(err && err.code === '54000' ? T.slowDown : T.saveError);
    }
    setBusy(false);
  };
  const remove = async (c) => {
    const before = rows;
    setRows((r) => (r || []).filter((x) => x.id !== c.id));
    try {
      const { error } = await sb.from('content_comments').delete().eq('id', c.id);
      if (error) throw error;
    } catch (err) {
      setRows(before);
      setNote(T.saveError);
    }
  };

  const list = rows || [];
  const Report = window.CCReport && window.CCReport.Action;
  return h('div', { 'data-engage': 'comments' },
    h('h3', { 'data-engage': 'comments-title' }, T.comments, list.length ? h('span', null, ' · ' + T.commentCount(list.length)) : null),
    gate || (me
      ? h('form', { 'data-engage': 'compose', onSubmit: submit },
        h('textarea', {
          'aria-label': T.compose, placeholder: T.compose, value: text, rows: 2, maxLength: BODY_MAX,
          onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => setText(e.target.value),
        }),
        h('div', { 'data-engage': 'compose-foot' },
          h('span', { 'data-engage': 'left', 'aria-live': 'off' }, text.length > BODY_MAX - 100 ? T.left(BODY_MAX - text.length) : ''),
          h('button', { type: 'submit', 'data-engage': 'post', disabled: busy || !clean }, busy ? T.posting : T.post)))
      : h('button', { type: 'button', 'data-engage': 'sign-in', onClick: () => { if (app.showSignIn) app.showSignIn(); } }, T.signInToComment)),
    note ? h('p', { 'data-engage': 'note', role: 'status' }, note) : null,
    failed ? h('p', { 'data-engage': 'note' }, T.loadError) : null,
    rows && !list.length && !failed ? h('p', { 'data-engage': 'none' }, T.none) : null,
    list.length ? h('ul', { 'data-engage': 'list' }, list.map((c) => {
      const ago = window.MapV2Time ? window.MapV2Time.postedAgo(c.created_at, Date.now()) : '';
      return h('li', { key: c.id, 'data-engage': 'comment' },
        h('div', { 'data-engage': 'comment-head' },
          h('strong', null, c.author_name || ''),
          ago ? h('time', { dateTime: c.created_at }, ago) : null),
        h('p', { 'data-engage': 'comment-body' }, c.body),
        h('div', { 'data-engage': 'comment-foot' },
          canDelete(c, me, ownerId, isAdmin)
            ? h('button', { type: 'button', 'data-engage': 'delete', 'aria-label': T.removeLabel(c.author_name || ''), onClick: () => remove(c) }, T.remove)
            : null,
          Report ? h(Report, { targetType: 'comment', targetId: c.id, ownerId: c.user_id, variant: 'sheet' }) : null));
    })) : null);
}

function Engagement({ type, id, ownerId }: { type: string; id: any; ownerId: any }) {
  const app = window.useApp ? window.useApp() : {};
  if (!isTarget(type, id) || !window.CC_SUPABASE || !window.MapV2Strings) return null;
  return h('section', { 'data-engage': 'root', 'aria-label': S().comments },
    h(Reactions, { type, id, app }),
    h(Comments, { type, id, ownerId, app }));
}

export const CCEngagement = { Engagement, Reactions, Comments, EMOJI, isTarget, applyReaction, saveReaction, canDelete, BODY_MAX };
window.CCEngagement = CCEngagement;
