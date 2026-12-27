// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — a week's Let's and its room (founder, 2026-12-27; migration 231)
//  ------------------------------------------------------------------
//  Let's is a weekly thing. Connect picks a few activities each week, they take turns, and anybody can add their own. Each one has a
//  room for its week: who is in and who isn't, comments, polls, share and invite. A new week is a new room.
//
//    useRooms      this week's rooms, the activities that aren't on this week, and my own answers
//    Rows          thin rows: the activity, how many are in, and "I'm in". The last row can start a new one
//    StartOwn      the sheet that makes a community activity
//    Room          /lets/<slug>. Comments in the middle, polls at the side (on a phone they slide in from the side)
//
//  The database is the wall (RLS): anybody reads a room, commenting, asking and voting need "I'm in", and names come from lets_people,
//  which knows who may be seen. Comments are engagement.tsx's own. Pieces: do-kit.tsx. Styles: connect-shell.css, "Do". Text: MapV2Strings.lets.room.
// ════════════════════════════════════════════════════════════════════
import type { Gathering, Store } from './do-kit';

const h = React.createElement;
const { useState, useEffect, useRef, useCallback } = React;
const K = window.DoKit;
const S = () => window.MapV2Strings.lets;
const useApp = (): Store => window.useApp();
const FACES = 5;
const LISTED = 60;           // community rooms asked for at once, the fullest first
const OPTIONS_MAX = 6;       // answers a poll takes (lets_polls)
const LIMIT = '54000';       // the database's "that is enough for now"

export interface Activity {
  id: string; slug: string; source: string; words: string; line: string; steps: string[]; meet: string | null; category: string; icon: string;
  status: string; created_by: string | null; author_name: string | null;
}
export interface RoomRow { id: string; coming: number; closes: string; activity: Activity }
interface Person { id: string; name: string; photo: string; handle: string }
interface Poll { id: string; created_by: string; author_name: string; question: string; options: string[]; tally: number[] }
type Answer = boolean | null;

const ACTIVITY = 'id, slug, source, words, line, steps, meet, category, icon, status, created_by, author_name';
const titleOf = (a: Activity) => S().kindTitle(a.words);
const until = (closes: string) => S().room.until(new Date(Date.parse(closes) - 1).toLocaleDateString('en-ZA', { weekday: 'long' }));

// ── what is on this week ──────────────────────────────────────────

interface Week { rooms: RoomRow[]; others: Activity[]; mine: Record<string, boolean>; state: 'loading' | 'ready' | 'error' }
function useRooms() {
  const app = useApp();
  const me = app.realUser ? app.realUser.id : '';
  const [week, setWeek] = useState<Week>({ rooms: [], others: [], mine: {}, state: 'loading' });
  const load = useCallback(async () => {
    const sb = window.CC_SUPABASE;
    if (!sb) { setWeek({ rooms: [], others: [], mine: {}, state: 'ready' }); return; }
    try {
      const [weeks, own, answers] = await Promise.all([
        sb.from('lets_weeks').select('id, coming_count, closes_at, activity:lets_activities!inner(' + ACTIVITY + ')').gt('closes_at', new Date().toISOString())
          .eq('lets_activities.status', 'open').order('coming_count', { ascending: false }).limit(LISTED),
        sb.from('lets_activities').select(ACTIVITY).eq('source', 'connect').eq('status', 'open').order('position'),
        me ? sb.from('lets_answers').select('week_id, coming').eq('user_id', me) : Promise.resolve({ data: [], error: null }),
      ]);
      if (weeks.error || own.error) throw weeks.error || own.error;
      const rooms = (weeks.data as unknown as { id: string; coming_count: number; closes_at: string; activity: Activity }[])
        .map((w) => ({ id: w.id, coming: w.coming_count, closes: w.closes_at, activity: w.activity }));
      const on = new Set(rooms.map((r) => r.activity.slug));
      const all = own.data as unknown as Activity[];
      window.LETS.learn(all.concat(rooms.map((r) => r.activity)));
      const mine: Record<string, boolean> = {};
      ((answers.data || []) as { week_id: string; coming: boolean }[]).forEach((a) => { mine[a.week_id] = a.coming; });
      setWeek({ rooms, others: all.filter((a) => !on.has(a.slug)), mine, state: 'ready' });
    } catch { setWeek((w) => Object.assign({}, w, { state: 'error' })); }
  }, [me]);
  useEffect(() => { load(); }, [load]);

  /** In, not this time, or no answer. The screen moves first and goes back when it could not be saved. */
  const answer = useCallback(async (room: RoomRow, next: Answer) => {
    if (!app.authed || !me) { app.showSignIn(); return; }
    const had = Object.prototype.hasOwnProperty.call(week.mine, room.id);
    const was: Answer = had ? week.mine[room.id] : null;
    if (was === next) return;
    const show = (value: Answer, by: number) => setWeek((w) => {
      const mine = Object.assign({}, w.mine);
      if (value === null) delete mine[room.id]; else mine[room.id] = value;
      return Object.assign({}, w, { mine, rooms: w.rooms.map((r) => (r.id === room.id ? Object.assign({}, r, { coming: Math.max(0, r.coming + by) }) : r)) });
    });
    const by = (next === true ? 1 : 0) - (was === true ? 1 : 0);
    show(next, by);
    const table = window.CC_SUPABASE.from('lets_answers');
    const { error } = next === null ? await table.delete().eq('week_id', room.id).eq('user_id', me)
      : had ? await table.update({ coming: next }).eq('week_id', room.id).eq('user_id', me)
        : await table.insert({ week_id: room.id, user_id: me, coming: next });
    if (error) { show(was, -by); app.toast(S().room.notSaved, 'red'); }
  }, [app, me, week.mine]);
  return Object.assign({}, week, { answer, again: load });
}
type Rooms = ReturnType<typeof useRooms>;

// ── thin rows ─────────────────────────────────────────────────────

/** `add`: the last row, a plus that starts one of your own. */
function Rows({ rooms, week, add, label }: { rooms: RoomRow[]; week: Rooms; add?: () => void; label: string }) {
  const app = useApp();
  const W = S();
  const R = W.room;
  return h('ul', { 'data-mv2': 'room-rows', 'aria-label': label },
    rooms.map((r) => {
      const a = r.activity;
      const mine = week.mine[r.id] === true;
      return h('li', { key: r.id, 'data-room': a.slug },
        h('button', { type: 'button', 'data-mv2': 'room-open', onClick: () => app.go('lets', { slug: a.slug }) },
          h(K.Glyph, { name: a.icon, size: 20 }),
          h('span', null, h('b', null, a.words), h('small', null, a.source === 'community' && a.author_name ? W.by(a.author_name) + ', ' + R.count(r.coming) : R.count(r.coming)))),
        h('button', { type: 'button', 'data-mv2': 'do-pill', 'data-small': '', 'aria-pressed': mine ? 'true' : 'false', 'aria-label': (mine ? W.youreIn : W.imIn) + ': ' + titleOf(a), onClick: () => week.answer(r, mine ? null : true) },
          mine ? W.youreIn : W.imIn));
    }),
    add ? h('li', { 'data-room': 'new' }, h('button', { type: 'button', 'data-mv2': 'room-open', onClick: add }, h(K.Glyph, { name: 'Plus', size: 20 }), h('span', null, h('b', null, R.own), h('small', null, R.ownSub)))) : null);
}

// ── one of your own ───────────────────────────────────────────────

const EMPTY = { words: '', line: '', meet: '', category: '', icon: window.LETS.ICONS[0] };
function StartOwn({ onClose, onMade }: { onClose: () => void; onMade: () => void }) {
  const app = useApp();
  const W = S();
  const R = W.room;
  const [f, setF, forget] = window.useKept('lets:own', EMPTY);
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const set = (more: Partial<typeof EMPTY>) => setF(Object.assign({}, f, more));
  const words = f.words.replace(/\s+/g, ' ').trim().replace(/^let['\u2019]s\s+/i, '');
  const line = f.line.replace(/\s+/g, ' ').trim();
  const meet = f.meet.replace(/\s+/g, ' ').trim();
  const wrong = words.length < 2 ? R.wrongWords : line.length < 5 ? R.wrongLine : !f.category ? R.wrongKind : meet && meet.length < 3 ? R.wrongMeet : '';
  const send = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setAsked(true);
    setNote('');
    if (wrong || busy || !app.realUser) return;
    setBusy(true);
    const { data, error } = await window.CC_SUPABASE.from('lets_activities')
      .insert({ words, line, meet: meet || null, category: f.category, icon: f.icon, created_by: app.realUser.id }).select('slug').single();
    setBusy(false);
    if (error || !data) { setNote(error && error.code === LIMIT ? R.ownLimit : R.notSaved); return; }
    forget();
    onMade();
    onClose();
    app.go('lets', { slug: String(data.slug) });
  };
  const field = (label: string, value: string, hint: string, max: number, put: (v: string) => void) => h('label', { 'data-mv2': 'do-field' }, label,
    h('input', { type: 'text', placeholder: hint, maxLength: max, value, onChange: (e: React.ChangeEvent<HTMLInputElement>) => put(e.target.value) }));
  const said = asked && wrong ? wrong : note;
  return h(K.Sheet, { title: R.own, why: R.ownWhy, onClose },
    h('form', { 'data-mv2': 'do-form', onSubmit: send },
      field(R.words, f.words, R.wordsHint, 40, (v) => set({ words: v })),
      field(R.line, f.line, R.lineHint, 140, (v) => set({ line: v })),
      field(R.meet, f.meet, R.meetHint, 140, (v) => set({ meet: v })),
      h('div', { 'data-mv2': 'do-chips', role: 'group', 'aria-label': W.kind }, window.DATA.EVENT_CATEGORIES.map((c) => h('button', {
        key: c.id, type: 'button', 'data-mv2': 'do-pill', 'aria-pressed': f.category === c.id ? 'true' : 'false', onClick: () => set({ category: c.id }),
      }, c.short))),
      h('div', { 'data-mv2': 'room-icons', role: 'group', 'aria-label': R.icon }, window.LETS.ICONS.map((name, i) => h('button', {
        key: name, type: 'button', 'aria-label': R.iconNo(i + 1), 'aria-pressed': f.icon === name ? 'true' : 'false', onClick: () => set({ icon: name }),
      }, h(K.Glyph, { name, size: 20 })))),
      said ? h('p', { role: 'alert', 'data-mv2': 'do-note' }, said) : null,
      h('button', { type: 'submit', 'data-mv2': 'do-gold', disabled: busy }, busy ? W.sending : R.ownGo)));
}

// ── who is in ─────────────────────────────────────────────────────

async function peopleOf(room: string, coming: boolean, offset: number): Promise<{ list: Person[]; more: boolean }> {
  const { data, error } = await window.CC_SUPABASE.rpc('lets_people', { p_week: room, p_coming: coming, p_offset: offset });
  if (error || !Array.isArray(data)) return { list: [], more: false };
  return { list: (data as { id: string; display_name: string; avatar_url: string | null; handle: string | null }[]).map((p) => ({ id: p.id, name: p.display_name, photo: p.avatar_url || '', handle: p.handle || '' })), more: data.length === 20 };
}
/** Everyone who let themselves be seen, in or not this time. Some choose not to be seen, so the total can be more than the names. */
function WhoSheet({ room, onClose }: { room: RoomRow; onClose: () => void }) {
  const app = useApp();
  const W = S();
  const R = W.room;
  const [coming, setComing] = useState(true);
  const [got, setGot] = useState<{ list: Person[]; more: boolean } | null>(null);
  useEffect(() => {
    let on = true;
    setGot(null);
    peopleOf(room.id, coming, 0).then((r) => { if (on) setGot(r); });
    return () => { on = false; };
  }, [room.id, coming]);
  const next = async () => { if (!got) return; const r = await peopleOf(room.id, coming, got.list.length); setGot({ list: got.list.concat(r.list), more: r.more }); };
  return h(K.Sheet, { title: R.who, why: R.whoWhy, onClose },
    h('div', { 'data-mv2': 'room-answer', role: 'group', 'aria-label': R.who }, [true, false].map((v) => h('button', { key: String(v), type: 'button', 'aria-pressed': coming === v ? 'true' : 'false', onClick: () => setComing(v) }, v ? R.isIn : R.isOut))),
    got && !got.list.length ? h('p', { 'data-mv2': 'do-note' }, coming ? R.nobodyIn : R.nobodyOut) : null,
    h('ul', { 'data-mv2': 'room-people' }, (got ? got.list : []).map((p) => h('li', { key: p.id }, h('button', { type: 'button', disabled: !p.handle, onClick: () => { onClose(); app.go('profile', { handle: p.handle }); } },
      h(window.UI.Avatar, { src: p.photo, name: p.name, size: 36 }), h('b', null, p.name))))),
    got && got.more ? h('button', { type: 'button', 'data-mv2': 'do-link', 'data-centre': '', onClick: next }, R.more) : null);
}
function Who({ room, mine }: { room: RoomRow; mine: Answer }) {
  const app = useApp();
  const W = S();
  const R = W.room;
  const [faces, setFaces] = useState<Person[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let on = true;
    if (app.authed) peopleOf(room.id, true, 0).then((r) => { if (on) setFaces(r.list); });
    return () => { on = false; };
  }, [room.id, room.coming, app.authed]);
  return h('div', { 'data-mv2': 'room-who' },
    faces.length ? h('span', { 'data-mv2': 'do-faces', 'aria-hidden': 'true' }, faces.slice(0, FACES).map((p) => h(window.UI.Avatar, { key: p.id, src: p.photo, name: p.name, size: 28 }))) : null,
    h('button', { type: 'button', 'data-mv2': 'do-link', onClick: () => { if (app.authed) setOpen(true); else app.showSignIn(); } }, app.authed ? R.count(room.coming) : room.coming ? R.count(room.coming) + '. ' + W.seeWho : W.seeWho),
    mine === true && app.authed && !faces.some((p) => app.realUser && p.id === app.realUser.id) && faces.length < room.coming ? h('small', null, R.hidden) : null,
    open ? h(WhoSheet, { room, onClose: () => setOpen(false) }) : null);
}

// ── invite ────────────────────────────────────────────────────────

/** Friends get a message with the way in, from the person who invites them. Everybody else gets the link. */
function InviteSheet({ activity, onClose }: { activity: Activity; onClose: () => void }) {
  const app = useApp();
  const R = S().room;
  const [sent, setSent] = useState<Record<string, 'busy' | 'sent' | 'no'>>({});
  const to = { page: 'lets', params: { slug: activity.slug } };
  const send = async (p: Store['citizenFriends'][number]) => {
    const native = !!(window.CapCore && window.CapCore.isNativePlatform && window.CapCore.isNativePlatform());
    const url = window.CC_ROUTES.publicUrl('/lets/' + activity.slug, { native, webOrigin: window.location.origin }) || '';
    setSent((s) => Object.assign({}, s, { [p.id]: 'busy' }));
    const ok = await app.writeMessage({ id: p.id, name: p.name, photo: p.profilePhoto, isOrg: false }, R.inviteWords(titleOf(activity)) + ' ' + url, '');
    setSent((s) => Object.assign({}, s, { [p.id]: ok ? 'sent' : 'no' }));
  };
  const friends = app.citizenFriends || [];
  return h(K.Sheet, { title: R.invite, why: friends.length ? R.inviteWhy : R.noFriends, onClose },
    h('ul', { 'data-mv2': 'room-people' }, friends.map((p) => h('li', { key: p.id }, h('span', null, h(window.UI.Avatar, { src: p.profilePhoto, name: p.name, size: 36 }), h('b', null, p.name)),
      h('button', { type: 'button', 'data-mv2': 'do-pill', 'data-small': '', disabled: sent[p.id] === 'busy' || sent[p.id] === 'sent', 'aria-label': R.inviteOne(p.name), onClick: () => send(p) },
        sent[p.id] === 'sent' ? R.invited : sent[p.id] === 'no' ? S().retry : R.invite)))),
    h('button', { type: 'button', 'data-mv2': 'do-gold', onClick: () => app.shareLink(to) }, R.link));
}

// ── polls: thin strips at the side, a plus under the last ─────────

function NewPoll({ room, onDone }: { room: string; onDone: (made: boolean) => void }) {
  const app = useApp();
  const W = S();
  const R = W.room;
  const [f, setF, forget] = window.useKept('lets:poll:' + room, { question: '', options: ['', ''] });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const question = f.question.replace(/\s+/g, ' ').trim();
  const options = f.options.map((o) => o.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const same = new Set(options.map((o) => o.toLowerCase())).size !== options.length;
  const send = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy || !app.realUser) return;
    if (question.length < 5 || options.length < 2 || same) { setNote(same ? R.pollSame : R.pollShort); return; }
    setBusy(true);
    const { error } = await window.CC_SUPABASE.from('lets_polls').insert({ week_id: room, created_by: app.realUser.id, question, options });
    setBusy(false);
    if (error) { setNote(error.code === LIMIT ? R.pollLimit : R.notSaved); return; }
    forget();
    onDone(true);
  };
  return h('form', { 'data-mv2': 'do-form', 'data-poll': 'new', onSubmit: send },
    h('label', { 'data-mv2': 'do-field' }, R.ask, h('input', { type: 'text', maxLength: 140, placeholder: R.askHint, value: f.question, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF(Object.assign({}, f, { question: e.target.value })) })),
    f.options.map((o, i) => h('label', { key: i, 'data-mv2': 'do-field' }, R.option(i + 1),
      h('input', { type: 'text', maxLength: 60, value: o, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF(Object.assign({}, f, { options: f.options.map((x, n) => (n === i ? e.target.value : x)) })) }))),
    f.options.length < OPTIONS_MAX ? h('button', { type: 'button', 'data-mv2': 'do-link', onClick: () => setF(Object.assign({}, f, { options: f.options.concat('') })) }, R.addOption) : null,
    note ? h('p', { role: 'alert', 'data-mv2': 'do-note' }, note) : null,
    h('div', { 'data-mv2': 'room-two' },
      h('button', { type: 'button', 'data-mv2': 'do-pill', onClick: () => { forget(); onDone(false); } }, R.cancel),
      h('button', { type: 'submit', 'data-mv2': 'do-gold', disabled: busy }, busy ? W.sending : R.askGo)));
}
interface Polls { list: Poll[]; votes: Record<string, number>; failed: boolean; load: () => void }
function usePolls(room: string, tick: number): Polls {
  const app = useApp();
  const me = app.realUser ? app.realUser.id : '';
  const [got, setGot] = useState<{ list: Poll[]; votes: Record<string, number>; failed: boolean }>({ list: [], votes: {}, failed: false });
  const load = useCallback(async () => {
    const sb = window.CC_SUPABASE;
    const { data, error } = await sb.from('lets_polls').select('id, created_by, author_name, question, options, tally').eq('week_id', room).order('created_at');
    if (error || !data) { setGot((g) => Object.assign({}, g, { failed: true })); return; }
    const list = data as unknown as Poll[];
    const votes: Record<string, number> = {};
    if (me && list.length) {
      const own = await sb.from('lets_poll_votes').select('poll_id, choice').eq('user_id', me).in('poll_id', list.map((p) => p.id));
      ((own.data || []) as { poll_id: string; choice: number }[]).forEach((v) => { votes[v.poll_id] = v.choice; });
    }
    setGot({ list, votes, failed: false });
  }, [room, me]);
  useEffect(() => { load(); }, [load, tick]);
  return Object.assign({}, got, { load });
}
/** `join`: they have to be in first. Pressing anything here then asks for that. */
function PollList({ room, polls, joined, join, makerId }: { room: string; polls: Polls; joined: boolean; join: () => void; makerId: string | null }) {
  const app = useApp();
  const W = S();
  const R = W.room;
  const me = app.realUser ? app.realUser.id : '';
  const [open, setOpen] = useState('');
  const vote = async (p: Poll, choice: number) => {
    if (!joined) { join(); return; }
    const was = polls.votes[p.id];
    const table = window.CC_SUPABASE.from('lets_poll_votes');
    const { error } = was === choice ? await table.delete().eq('poll_id', p.id).eq('user_id', me)
      : was ? await table.update({ choice }).eq('poll_id', p.id).eq('user_id', me) : await table.insert({ poll_id: p.id, user_id: me, choice });
    if (error) app.toast(R.notSaved, 'red');
    polls.load();
  };
  const remove = async (p: Poll) => {
    const { error } = await window.CC_SUPABASE.from('lets_polls').delete().eq('id', p.id);
    if (error) app.toast(R.notSaved, 'red');
    polls.load();
  };
  const Report = window.CCReport && window.CCReport.Action;
  return h('div', { 'data-mv2': 'room-polls' },
    polls.failed ? h('button', { type: 'button', 'data-mv2': 'do-link', onClick: polls.load }, W.retry) : null,
    h('ul', { 'data-mv2': 'room-rows' }, polls.list.map((p) => {
      const on = open === p.id;
      const all = p.tally.reduce((a, b) => a + b, 0);
      return h('li', { key: p.id, 'data-poll': p.id, 'data-open': on ? '' : undefined },
        h('button', { type: 'button', 'data-mv2': 'room-open', 'aria-expanded': on ? 'true' : 'false', onClick: () => setOpen(on ? '' : p.id) },
          h('span', null, h('b', null, p.question), h('small', null, R.votes(all) + (polls.votes[p.id] ? ', ' + R.voted : ''))), h(K.Glyph, { name: 'ChevronDown', size: 18 })),
        on ? h('div', { 'data-mv2': 'room-poll' },
          p.options.map((words, i) => {
            const n = p.tally[i] || 0;
            const mine = polls.votes[p.id] === i + 1;
            return h('button', { key: words, type: 'button', 'data-mv2': 'room-choice', 'aria-pressed': mine ? 'true' : 'false', onClick: () => vote(p, i + 1) },
              h('i', { 'aria-hidden': 'true', style: { width: (all ? (n / all) * 100 : 0) + '%' } }), h('span', null, words), h('small', null, n));
          }),
          h('div', { 'data-mv2': 'room-foot' }, h('small', null, W.askedBy(p.author_name)),
            me && (p.created_by === me || makerId === me || app.isAdmin) ? h('button', { type: 'button', 'data-mv2': 'do-link', onClick: () => remove(p) }, R.remove) : null,
            Report ? h(Report, { targetType: 'lets_poll', targetId: p.id, ownerId: p.created_by, variant: 'sheet' }) : null)) : null);
    }),
      open === 'new' ? h('li', { 'data-open': '' }, h(NewPoll, { room, onDone: (made: boolean) => { setOpen(''); if (made) polls.load(); } }))
        : h('li', null, h('button', { type: 'button', 'data-mv2': 'room-open', onClick: () => { if (joined) setOpen('new'); else join(); } }, h(K.Glyph, { name: 'Plus', size: 18 }), h('span', null, h('b', null, R.newPoll), polls.list.length ? null : h('small', null, R.noPolls))))));
}

// ── the room ──────────────────────────────────────────────────────

/** New comments and polls ask to be read again, as soon as the database says there are any. */
function useLive(room: string) {
  const [comments, setComments] = useState(0);
  const [polls, setPolls] = useState(0);
  useEffect(() => {
    const sb = window.CC_SUPABASE;
    if (!sb || !room || typeof sb.channel !== 'function') return undefined;
    const channel = sb.channel('lets:' + room)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'content_comments', filter: 'target_id=eq.' + room }, () => setComments((n) => n + 1))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lets_polls', filter: 'week_id=eq.' + room }, () => setPolls((n) => n + 1))
      .subscribe();
    return () => { sb.removeChannel(channel); };
  }, [room]);
  return { comments, polls };
}

function Room({ slug, gatherings }: { slug: string; gatherings: Gathering[] }) {
  const app = useApp();
  const W = S();
  const R = W.room;
  const week = useRooms();
  const wide = window.ConnectChrome.useWide();
  const [sheet, setSheet] = useState<'' | 'invite' | 'polls' | 'start'>('');
  const top = useRef<HTMLDivElement>(null);
  const room = week.rooms.find((r) => r.activity.slug === slug) || null;
  const live = useLive(room ? room.id : '');
  const activity = room ? room.activity : week.others.find((a) => a.slug === slug) || null;
  const back = h('button', { type: 'button', 'data-mv2': 'do-back', onClick: () => app.go('lets') }, h(K.Glyph, { name: 'ChevronLeft', size: 18 }), W.title);
  const shell = (...inside: React.ReactNode[]) => h('div', { 'data-screen': 'lets', 'data-room-page': slug, 'data-mv2': 'do' }, h('div', { 'data-mv2': 'do-scroll', id: 'main-scroll' }, ...inside));
  if (!activity) {
    return shell(h('header', { 'data-mv2': 'room-top', 'data-colour': 'clay' }, back,
      week.state === 'loading' ? h('p', { role: 'status' }, R.loading)
        : h(React.Fragment, null, h('h1', null, week.state === 'error' ? R.failed : R.gone), h('p', null, week.state === 'error' ? null : R.goneWhy),
          h('button', { type: 'button', 'data-mv2': 'do-gold', onClick: () => { if (week.state === 'error') week.again(); else app.go('lets'); } }, week.state === 'error' ? W.retry : R.see))));
  }
  const mine: Answer = room && Object.prototype.hasOwnProperty.call(week.mine, room.id) ? week.mine[room.id] : null;
  const joined = mine === true;
  const join = () => { if (!app.authed) { app.showSignIn(); return; } app.toast(R.first, 'gold'); if (top.current) top.current.scrollIntoView({ block: 'start' }); };
  const maker = !!(app.realUser && activity.created_by === app.realUser.id && activity.source === 'community');
  const near = gatherings.filter((e) => e.letsStarter === slug);
  const close = async () => {
    const { error } = await window.CC_SUPABASE.from('lets_activities').update({ status: 'closed' }).eq('id', activity.id);
    if (error) { app.toast(R.notSaved, 'red'); return; }
    app.go('lets');
  };
  const Report = window.CCReport && window.CCReport.Action;
  return shell(
    h('header', { ref: top, 'data-mv2': 'room-top', 'data-colour': activity.source === 'community' ? 'green' : 'clay' }, back,
      h('h1', null, titleOf(activity)), h('p', null, activity.line),
      h('div', { 'data-mv2': 'do-tags' }, [activity.source === 'community' ? (activity.author_name ? W.by(activity.author_name) : W.community) : R.byConnect, room ? until(room.closes) : R.notNow, activity.meet || ''].filter(Boolean).map((words) => h('span', { key: words }, words))),
      room ? h(React.Fragment, null,
        h('div', { 'data-mv2': 'room-answer', role: 'group', 'aria-label': R.areYou },
          h('button', { type: 'button', 'aria-pressed': joined ? 'true' : 'false', onClick: () => week.answer(room, joined ? null : true) }, W.imIn),
          h('button', { type: 'button', 'aria-pressed': mine === false ? 'true' : 'false', onClick: () => week.answer(room, mine === false ? null : false) }, R.notThis)),
        h(Who, { room, mine }),
        h('div', { 'data-mv2': 'room-ways' },
          h('button', { type: 'button', 'data-mv2': 'do-pill', 'data-small': '', onClick: () => { if (app.authed) setSheet('invite'); else app.showSignIn(); } }, h(K.Glyph, { name: 'UserPlus', size: 16 }), R.invite),
          h('button', { type: 'button', 'data-mv2': 'do-pill', 'data-small': '', onClick: () => app.shareLink({ page: 'lets', params: { slug } }) }, h(K.Glyph, { name: 'Share2', size: 16 }), R.share),
          wide ? null : h('button', { type: 'button', 'data-mv2': 'do-pill', 'data-small': '', 'aria-haspopup': 'dialog', onClick: () => setSheet('polls') }, h(K.Glyph, { name: 'ChartColumn', size: 16 }), R.polls))) : null),
    h('div', { 'data-mv2': 'room-body', 'data-wide': wide && room ? '' : undefined },
      h('div', { 'data-mv2': 'room-main' },
        activity.steps.length ? h(K.More, { title: R.how }, h(K.Steps, { list: activity.steps })) : null,
        h('section', { 'aria-labelledby': 'room-near', 'data-mv2': 'do-part', 'data-part': 'near' },
          h(K.Head, { id: 'room-near', title: R.near, sub: near.length ? undefined : R.nearNone }),
          near.length ? h('div', { 'data-mv2': 'do-lines' }, window.LETS.oncePerSeries(near).map((e) => h(K.Line, { key: e.id, hook: e.id, icon: 'MapPin', title: e.title, sub: [W.at(window.MapV2Time.dateLine(e.startsAt || e.date)), (e.location || '').split(',')[0].trim()].filter(Boolean).join(', '), onClick: () => app.go('event', { id: e.id }) }))) : null,
          h('button', { type: 'button', 'data-mv2': 'do-link', 'data-centre': '', onClick: () => setSheet('start') }, R.host)),
        room ? h(window.CCEngagement.Comments, {
          key: room.id, type: 'lets_week', id: room.id, ownerId: activity.created_by, app, refresh: live.comments,
          gate: joined || !app.authed ? null : h('p', { 'data-mv2': 'do-note' }, R.gate),
        }) : null,
        maker && activity.status === 'open' ? h('button', { type: 'button', 'data-mv2': 'do-link', 'data-centre': '', onClick: close }, R.close)
          : activity.source === 'community' && Report ? h('div', { 'data-mv2': 'room-foot' }, h(Report, { targetType: 'lets_activity', targetId: activity.id, ownerId: activity.created_by, variant: 'sheet' })) : null),
      room && (wide || sheet === 'polls') ? h(PollSide, { room, wide, tick: live.polls, joined, join: () => { setSheet(''); join(); }, makerId: activity.created_by, onClose: () => setSheet('') }) : null),
    sheet === 'invite' ? h(InviteSheet, { activity, onClose: () => setSheet('') }) : null,
    sheet === 'start' ? h(window.LetsKindSheet, { activity, on: near, onClose: () => setSheet('') }) : null);
}
function PollSide({ room, wide, tick, joined, join, makerId, onClose }: { room: RoomRow; wide: boolean; tick: number; joined: boolean; join: () => void; makerId: string | null; onClose: () => void }) {
  const R = S().room;
  const polls = usePolls(room.id, tick);
  const list = h(PollList, { room: room.id, polls, joined, join, makerId });
  return wide ? h('aside', { 'data-mv2': 'room-side', 'aria-labelledby': 'room-polls' }, h(K.Head, { id: 'room-polls', title: R.polls, sub: R.pollsWhy }), list)
    : h(K.Sheet, { title: R.polls, why: R.pollsWhy, side: true, onClose }, list);
}

export const LetsRooms = { useRooms, Rows, StartOwn, Room };
window.LetsRooms = LetsRooms;
