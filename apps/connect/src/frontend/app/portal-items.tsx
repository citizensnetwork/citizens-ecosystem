// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the smaller items of the Contributor portal, each a row that opens its own menu (founder, 2026-12-26).
//  ------------------------------------------------------------------
//    Moments     the ones that are up now
//    Posts       written by the Contributor
//    Services    what this person offers for events (services.tsx)
//    Visitors    what people posted about a place, answered one by one
//    Found       what Automatic updates found, answered one by one (automation.tsx)
//    The spot    "Catch us here" while it runs (pop-ups.tsx)
//    Chats, helpers, hosts, notes from the Citizens team, and a place's posts from visitors
//
//  Every menu has the one order of portal-kit.tsx. An entry is there only when it does something for this person now, and each of them
//  goes through what the rest of the app uses: nothing here talks to a table of its own. A menu whose item has gone closes by itself
//  (portal.tsx), so nothing here closes one after taking its item away.
//
//  Words: MapV2Strings.portal. Styles: assets/map-v2.css, "Contributor portal". Public surface: window.PortalItems.
// ════════════════════════════════════════════════════════════════════
import type { MomentRow } from './moments';
import type { Service } from './services';

const h = React.createElement;
const { useState } = React;
const S = () => window.MapV2Strings.portal;
const { Row, Menu } = window.PortalKit;

type App = ReturnType<typeof window.useApp>;
type VisitorPost = NonNullable<ReturnType<typeof window.CCPlacePosts.fromRow>>;
type Mine<T> = { list: T[]; reload: () => Promise<void> };
export interface Post { id: string; title: string; body: string; image?: string; media?: { url: string }[]; date?: string }
export interface Chat { id: string; participantId: string; participantName: string; participantPhoto?: string; lastMessage: string; unread: number; muted?: boolean }
export interface Helper { id: string; name: string; photo?: string; message?: string; status: string; userId?: string; createdAt?: string; eventId?: string; placeId?: string; isTeam?: boolean }
export interface Listing { id: string; title?: string; name?: string; startsAt?: string }
export interface Note { id: string; kind?: string; title?: string; body?: string; time?: string; read?: boolean; convId?: string }
export interface Found { id: string; kind: 'event' | 'news' | 'profile'; source_url?: string; payload: { title?: string; body?: string; description?: string; value?: string; field?: string; start?: string; location?: string } }

/** What the portal hands every row and menu (portal.tsx). */
export interface Ctx {
  app: App;
  contributor: { id: string; name: string; slug?: string; kind?: string; profilePhoto?: string };
  contributorId: string;
  canEdit: boolean;
  isOwner: boolean;
  events: Listing[];
  places: Listing[];
  open: (id: string, of?: unknown) => void;
  close: () => void;
  /** Report something to the Connect team: type is one the server takes (api/reports). */
  report: (type: string, id: string) => void;
  /** Start writing a Moment with these words; what was already being written stays. */
  sayMoment: (words: string) => void;
  momentUp: () => void;
  /** Drop the copy of the public page the map keeps. */
  forget: () => void;
  moments: Mine<MomentRow>;
  services: ReturnType<typeof window.CCServices.useMine>;
  visitorPosts: { waiting: VisitorPost[]; showing: VisitorPost[]; busy: boolean; act: (post: VisitorPost, action: 'approve' | 'decline') => Promise<void> };
  auto: { pending: Found[]; busy: boolean; publish: (s: Found) => Promise<boolean>; dismiss: (id: string) => Promise<boolean> };
  pops: ReturnType<typeof window.PopUps.useMine>;
}

const picture = (src?: string) => { const url = window.UI.safeUrl(src || ''); return url ? h('span', { 'data-mv2': 'portal-pic' }, h(window.UI.SmartImage, { src: url, alt: '', className: 'w-full h-full' })) : null; };
const face = (src: string | undefined, name: string) => h(window.UI.Avatar, { src, name, size: 40, rounded: 'full' });
const ago = (iso: string) => window.MapV2Time.postedAgo(iso, Date.now()) || '';
const shot = (src?: string | null) => { const url = window.UI.safeUrl(src || ''); return url ? h('img', { 'data-mv2': 'portal-shot', src: url, alt: '' }) : null; };
const Words = ({ children }: { children?: React.ReactNode }) => h('p', { 'data-mv2': 'portal-note', className: 'whitespace-pre-line' }, children);
const myPage = (ctx: Ctx) => ctx.app.shareLink({ page: 'profile', params: { id: ctx.contributorId } });

// ── what the Contributor says ─────────────────────────────────────

/** The first line of some words, short enough for a title, cut between two words. */
const TITLE = 60;
function titleFrom(words: string) {
  const line = words.trim().split('\n')[0].trim();
  if (line.length <= TITLE) return line;
  const cut = line.slice(0, TITLE);
  return cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : TITLE) + '\u2026';
}

const MomentLine = ({ m, ctx }: { m: MomentRow; ctx: Ctx }) => h(Row, {
  icon: 'Sparkles', media: picture(m.image_url || ''), title: titleFrom(m.body), sub: ago(m.created_at), menu: true, hook: { 'data-moment-row': m.id }, onClick: () => ctx.open('moment', m.id),
});
function MomentMenu({ m, ctx }: { m: MomentRow; ctx: Ctx }) {
  const T = S().social;
  const [busy, setBusy] = useState(false);
  const keep = () => {
    if (busy) return;
    setBusy(true);
    ctx.app.createNewsPost({ title: titleFrom(m.body), body: m.body, image: m.image_url || undefined }, (ok: boolean) => { setBusy(false); if (ok) { ctx.forget(); ctx.close(); } });
  };
  const down = async () => { if (await window.MomentsBox.takeDown(window.CC_SUPABASE, m.id, ctx.app.toast)) { ctx.forget(); await ctx.moments.reload(); } };
  return h(Menu, {
    hook: { 'data-moment': m.id }, show: h('div', { 'data-mv2': 'portal-group' }, shot(m.image_url), h(Words, null, m.body)),
    groups: [{ title: S().event.tell, rows: [
      { icon: 'Share2', title: S().share, sub: T.shareMomentWhy, onClick: () => myPage(ctx) },
      m.news_post_id ? null : { icon: 'PenSquare', title: T.keepMoment, sub: T.keepMomentWhy, onClick: keep }] }],
    end: { label: T.downMoment, ask: T.downSure, yes: T.downYes, no: S().event.keep, onYes: down },
  });
}

const PostLine = ({ post, ctx }: { post: Post; ctx: Ctx }) => h(Row, {
  icon: 'PenSquare', media: picture(post.image || ((post.media || [])[0] || { url: '' }).url), title: post.title, menu: true, hook: { 'data-post': post.id }, onClick: () => ctx.open('postMenu', post.id),
  sub: post.date ? new Date(post.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '',
});
function PostMenu({ post, ctx }: { post: Post; ctx: Ctx }) {
  const T = S().social;
  const M = window.CCMoments;
  const [busy, setBusy] = useState(false);
  const up = ctx.moments.list.some((m) => m.news_post_id === post.id);
  const full = ctx.moments.list.length >= M.MAX_LIVE;
  const asMoment = async () => {
    if (busy) return;
    if (full) { ctx.app.toast(T.momentsFull(M.MAX_LIVE), 'gold'); return; }
    setBusy(true);
    let ok = false;
    try { ok = (await M.post(window.CC_SUPABASE, { contributorId: ctx.contributorId }, Array.from(post.title).slice(0, M.MAX_CHARS).join(''), post.image, post.id)).status === 'posted'; } catch (e) { /* the message says so */ }
    setBusy(false);
    ctx.app.toast(ok ? T.momentUp : S().people.failed, ok ? 'gold' : 'red');
    if (ok) { ctx.forget(); await ctx.moments.reload(); }
  };
  return h(Menu, {
    hook: { 'data-post-menu': post.id }, show: h('div', { 'data-mv2': 'portal-group' }, shot(post.image), h(Words, null, post.body)),
    tiles: [
      ctx.canEdit ? { icon: 'Pencil', label: S().event.edit, primary: true, onClick: () => ctx.open('post', post.id) } : null,
      { icon: 'Eye', label: T.seePost, onClick: () => ctx.app.go('profile', { id: ctx.contributorId, part: 'socials' }) },
      { icon: 'Share2', label: S().event.share, onClick: () => myPage(ctx) }],
    groups: ctx.isOwner ? [{ title: S().event.tell, rows: [up ? null : { icon: 'Sparkles', title: T.postMoment, sub: T.momentWhy, onClick: asMoment }] }] : [],
    end: ctx.canEdit ? { label: T.removePost, ask: T.removeSure, yes: T.removeYes, no: S().event.keep, onYes: () => ctx.app.deleteNewsPost(post.id) } : null,
  });
}

// ── services ──────────────────────────────────────────────────────

const ServiceLine = ({ s, ctx }: { s: Service; ctx: Ctx }) => h(Row, {
  icon: 'HandHeart', title: s.headline, sub: window.CCServices.lineOf(s), tag: s.status === 'live' ? '' : window.CCServices.statusWord(s), menu: true,
  hook: { 'data-service': s.id }, onClick: () => ctx.open('service', s.id),
});
function ServiceMenu({ s, ctx }: { s: Service; ctx: Ctx }) {
  const T = S().service;
  const off = s.status === 'paused';
  return h(Menu, {
    hook: { 'data-service-menu': s.id, 'data-status': s.status },
    show: h('div', { 'data-mv2': 'portal-group' }, h('p', null, window.CCServices.lineOf(s)), s.details ? h(Words, null, s.details) : null, s.status === 'review' ? h('small', null, window.CCServices.STR.reviewHint) : null),
    tiles: [{ icon: 'Pencil', label: S().event.edit, primary: true, onClick: () => ctx.open('serviceForm', s.id) }],
    groups: [{ title: S().event.change, rows: [off ? null : { icon: 'EyeOff', title: T.pause, sub: T.pauseWhy, onClick: () => ctx.services.show([s], false) }] }],
    main: off ? { icon: 'RotateCcw', label: T.again, onClick: () => ctx.services.show([s], true) } : null,
    end: { label: T.remove, ask: T.removeSure, yes: T.removeYes, no: S().event.keep, onYes: () => ctx.services.remove(s) },
  });
}

// ── what waits for an answer ──────────────────────────────────────

const VisitLine = ({ v, ctx }: { v: VisitorPost; ctx: Ctx }) => h(Row, {
  icon: 'Image', media: picture(v.image), title: v.status === 'pending' ? S().today.visitorPost(v.placeName) : v.name, sub: v.body || S().today.visitorPostWhy, menu: true,
  hook: { 'data-waiting': v.status === 'pending' ? 'posts' : undefined, 'data-visit': v.id }, onClick: () => ctx.open('visit', v.id),
});
function VisitMenu({ v, ctx }: { v: VisitorPost; ctx: Ctx }) {
  const T = S().visit;
  const waits = v.status === 'pending';
  const answer = (action: 'approve' | 'decline') => { ctx.visitorPosts.act(v, action); };
  return h(Menu, {
    hook: { 'data-visit-menu': v.id, 'data-status': v.status },
    show: h('div', { 'data-mv2': 'portal-group' }, h('p', { 'data-mv2': 'cp-meta' }, h('span', null, T.by(v.name)), h('span', null, v.placeName), h('span', null, ago(v.createdAt))),
      v.image ? h('img', { 'data-mv2': 'portal-shot', src: v.image, alt: v.alt }) : null, h(Words, null, v.body)),
    two: ctx.canEdit && waits ? [{ label: T.show, primary: true, onClick: () => answer('approve') }, { label: T.leave, onClick: () => answer('decline') }] : undefined,
    groups: [{ title: S().menu.more, rows: [
      { icon: 'MapPin', title: T.place, sub: v.placeName, onClick: () => ctx.app.go('place', { id: v.placeId }) },
      { icon: 'Flag', title: T.report, onClick: () => ctx.report('place_post', v.id) }] }],
    end: ctx.canEdit && !waits ? { label: T.down, ask: T.downSure, yes: T.downYes, no: S().event.keep, onYes: () => answer('decline') } : null,
  });
}
/** One place's posts from visitors: what waits, and what shows on its page now. */
function VisitsPull({ placeId, ctx }: { placeId: string; ctx: Ctx }) {
  const T = S().visit;
  const here = (list: VisitorPost[]) => list.filter((v) => v.placeId === placeId);
  const block = (title: string, list: VisitorPost[]) => (list.length ? h('div', { 'data-mv2': 'portal-group' }, h('h3', { 'data-mv2': 'cp-h' }, title), h('div', { 'data-mv2': 'portal-list' }, list.map((v) => h(VisitLine, { key: v.id, v, ctx })))) : null);
  const [waiting, showing] = [here(ctx.visitorPosts.waiting), here(ctx.visitorPosts.showing)];
  return h('div', { 'data-mv2': 'portal-stack', 'data-visits': placeId },
    waiting.length || showing.length ? null : h('p', { 'data-mv2': 'portal-empty' }, T.none), block(S().today.waiting, waiting), block(T.showing, showing));
}

const A = () => window.CC_AUTOMATION_HELPERS;
const FOUND_ICON = { event: 'CalendarDays', news: 'PenSquare', profile: 'User' };
const factsOf = (s: Found) => (s.kind === 'event' ? [s.payload.start ? window.MapV2Time.dateLine(s.payload.start) : '', s.payload.location || ''].filter(Boolean) : []);
const FoundLine = ({ s, ctx }: { s: Found; ctx: Ctx }) => h(Row, {
  icon: FOUND_ICON[s.kind], title: A().suggestionTitle(s), sub: factsOf(s).join(', ') || S().found.from(A().sourceDomain(s.source_url || '')), menu: true,
  hook: { 'data-found': s.id }, onClick: () => ctx.open('found', s.id),
});
function FoundMenu({ s, ctx }: { s: Found; ctx: Ctx }) {
  const T = S().found;
  const p = s.payload;
  const words = s.kind === 'profile' ? p.value : s.kind === 'news' ? p.body : p.description;
  const facts = factsOf(s);
  const from = window.UI.safeUrl(s.source_url || '');
  return h(Menu, {
    hook: { 'data-found-menu': s.id },
    show: h('div', { 'data-mv2': 'portal-group' }, facts.length ? h('p', { 'data-mv2': 'cp-meta' }, facts.map((f) => h('span', { key: f }, f))) : null, words ? h(Words, null, words) : null),
    two: !ctx.canEdit ? undefined : [{ label: T.use[s.kind], primary: true, onClick: () => { ctx.auto.publish(s); } }, { label: T.skip, onClick: () => { ctx.auto.dismiss(s.id); } }],
    groups: [{ title: S().menu.more, rows: [
      ctx.canEdit ? { icon: 'Pencil', title: T.change, onClick: () => ctx.open('foundEdit', s.id) } : null,
      from ? { icon: 'Link', title: T.where, sub: A().sourceDomain(from), onClick: () => { window.open(from, '_blank', 'noopener,noreferrer'); } } : null,
      ctx.canEdit ? { icon: 'SlidersHorizontal', title: T.choose, onClick: () => ctx.open('automatic') } : null] }],
  });
}

// ── "Catch us here", while it runs ────────────────────────────────

function SpotMenu({ ctx }: { ctx: Ctx }) {
  const T = window.MapV2Strings.popUp;
  const p = ctx.pops.popUp;
  if (!p) return null;
  const until = T.hereUntil(window.CCPopUps.clock(p.endsAt));
  const off = async () => {
    const r = await window.CCPopUps.end(window.CC_SUPABASE, p.id);
    ctx.app.toast(r.ok ? T.off : T.reasons.other, r.ok ? 'green' : 'red');
    await ctx.pops.reload();
  };
  return h(Menu, {
    hook: { 'data-spot-menu': p.id }, show: h('div', { 'data-mv2': 'portal-group' }, h('p', null, until), p.spot ? h('p', { 'data-mv2': 'spot-where' }, p.spot) : null),
    groups: ctx.canEdit ? [
      { title: S().event.change, rows: [
        { icon: 'MapPin', title: T.moved, sub: p.spot, onClick: () => ctx.open('popup') },
        { icon: 'Clock', title: T.finish, sub: window.CCPopUps.clock(p.endsAt), onClick: () => ctx.open('popup') }] },
      { title: S().event.tell, rows: [
        ctx.isOwner ? { icon: 'Sparkles', title: T.moment, sub: S().social.momentWhy, onClick: () => ctx.sayMoment([until, p.spot].filter(Boolean).join('. ')) } : null,
        p.hidden ? null : { icon: 'Share2', title: T.share, sub: T.shareWhy, onClick: () => myPage(ctx) }] }] : [],
    end: ctx.canEdit ? { label: T.switchOff, ask: T.offSure, yes: T.offYes, no: S().event.keep, onYes: off } : null,
  });
}

// ── people ────────────────────────────────────────────────────────

const ChatLine = ({ chat, ctx }: { chat: Chat; ctx: Ctx }) => h(Row, {
  title: chat.participantName, sub: chat.lastMessage, count: chat.unread, menu: true, hook: { 'data-waiting': chat.unread ? 'messages' : undefined }, onClick: () => ctx.open('chat', chat.id), media: face(chat.participantPhoto, chat.participantName),
});
function ChatMenu({ chat, ctx }: { chat: Chat; ctx: Ctx }) {
  const T = S().people;
  const { app } = ctx;
  const theirs = app.contributors.find((c: { id: string }) => c.id === chat.participantId);
  return h(Menu, {
    hook: { 'data-chat': chat.id }, show: h(Words, null, chat.lastMessage),
    tiles: [{ icon: 'MessageCircle', label: T.open, primary: true, onClick: () => { ctx.close(); app.openMessagesPanel(chat.id); } },
      chat.unread ? { icon: 'Check', label: T.markRead, onClick: () => app.openConversation(chat.id) } : null],
    groups: [{ title: S().menu.who, rows: [
      theirs ? { icon: 'User', title: T.profile, onClick: () => app.go('profile', { id: theirs.id }) } : null,
      chat.muted ? { icon: 'BellRing', title: T.unmute, onClick: () => app.unmuteConversation(chat.id) } : { icon: 'BellOff', title: T.mute, sub: T.muteWhy, onClick: () => app.muteConversation(chat.id) },
      { icon: 'Flag', title: T.reportChat, sub: T.reportWhy, onClick: () => ctx.report('conversation', chat.id) }] }],
    end: chat.participantId ? { label: T.block, ask: T.blockSure, yes: T.blockYes, no: T.blockNo, onYes: () => app.blockUser(chat.participantId, chat.id, true) } : null,
  });
}

const askedFor = (v: Helper, ctx: Ctx) => {
  const at = v.isTeam ? undefined : ctx.events.find((e) => e.id === v.eventId) || ctx.places.find((p) => p.id === v.placeId);
  return v.isTeam ? S().people.wantsTeam : S().people.servesAt((at && (at.title || at.name)) || ctx.contributor.name);
};
const HelperLine = ({ v, ctx }: { v: Helper; ctx: Ctx }) => h(Row, {
  title: v.name, sub: askedFor(v, ctx), menu: true, hook: { 'data-waiting': v.status === 'pending' ? 'helpers' : undefined, 'data-helper': v.id }, onClick: () => ctx.open('helper', v.id), media: face(v.photo, v.name),
});
function HelperMenu({ v, ctx }: { v: Helper; ctx: Ctx }) {
  const T = S().people;
  const { app } = ctx;
  const waits = v.status === 'pending';
  const answer = (how: string) => { ctx.close(); app.reviewVolunteer(v.id, how); };
  return h(Menu, {
    hook: { 'data-application': v.id, 'data-status': v.status },
    show: h('div', { 'data-mv2': 'portal-group' }, h('p', null, askedFor(v, ctx)), v.message ? h(Words, null, v.message) : null, v.createdAt ? h('small', null, ago(v.createdAt)) : null),
    two: waits ? [{ label: T.accept, primary: true, onClick: () => answer('approved') }, { label: T.decline, onClick: () => answer('declined') }] : undefined,
    groups: [{ title: waits ? S().menu.before : S().menu.reach, rows: [
      v.userId ? { icon: 'MessageCircle', title: waits ? T.ask : window.MapV2Strings.sheet.message, onClick: () => app.startConversationWith(v.name, v.photo, false, v.userId) } : null] }],
  });
}
/** Everyone who offered: who waits, who serves, and who asked to join the team. */
function HelpersPull({ ctx }: { ctx: Ctx }) {
  const T = S().people;
  const all = (ctx.app.volunteerApps || []) as Helper[];
  const block = (title: string, list: Helper[]) => (list.length ? h('div', { 'data-mv2': 'portal-group' }, h('h3', { 'data-mv2': 'cp-h' }, title), h('div', { 'data-mv2': 'portal-list' }, list.map((v) => h(HelperLine, { key: v.id, v, ctx })))) : null);
  const waiting = all.filter((v) => v.status === 'pending');
  const serving = all.filter((v) => v.status === 'approved');
  return h('div', { 'data-mv2': 'portal-stack', 'data-helpers': '' },
    waiting.length || serving.length ? null : h('p', { 'data-mv2': 'portal-empty' }, T.noneYet),
    block(S().today.waiting, waiting), block(T.serving, serving.filter((v) => !v.isTeam)), block(T.joined, serving.filter((v) => v.isTeam)));
}

// ── notes from the Citizens team ──────────────────────────────────

const NOTES = ['contributor_approved', 'contributor_rejected', 'admin_elevation_request', 'admin_on_behalf_action', 'spam_flag', 'broadcast_flood', 'contributor_type_change_request'];
const notesOf = (app: App) => ((app.notifications || []) as Note[]).filter((n) => !!n.kind && NOTES.indexOf(n.kind) !== -1);
const NoteLine = ({ n, ctx }: { n: Note; ctx: Ctx }) => h(Row, {
  icon: 'ShieldCheck', title: n.title, sub: n.body || n.time, tag: n.read ? '' : S().people.fresh, menu: true, hook: { 'data-note': n.id }, onClick: () => ctx.open('note', n.id),
});
function NoteMenu({ n, ctx }: { n: Note; ctx: Ctx }) {
  const T = S().people;
  const convId = n.convId;
  return h(Menu, {
    show: h('div', { 'data-mv2': 'portal-group' }, n.body ? h(Words, null, n.body) : null, n.time ? h('small', null, n.time) : null),
    groups: [{ title: S().menu.answer, rows: [
      convId ? { icon: 'MessageCircle', title: T.open, onClick: () => { ctx.close(); ctx.app.openMessagesPanel(convId); } } : null,
      n.read ? null : { icon: 'Check', title: T.markRead, onClick: () => ctx.app.readNotification(n.id) }] }],
  });
}
/** The inbox: every conversation, then the notes from the Citizens team. Who wants to help and what was found wait under Today. */
function InboxPull({ ctx }: { ctx: Ctx }) {
  const T = S().people;
  const chats = (ctx.app.conversations || []) as Chat[];
  const notes = notesOf(ctx.app);
  return h('div', { 'data-mv2': 'portal-stack', 'data-inbox': 'root' },
    h('div', { 'data-mv2': 'portal-group', 'data-inbox': 'messages' }, h('h3', { 'data-mv2': 'cp-h' }, T.messages),
      chats.length ? h('div', { 'data-mv2': 'portal-list' }, chats.map((chat) => h(ChatLine, { key: chat.id, chat, ctx }))) : h('p', { 'data-mv2': 'portal-empty' }, T.noMessages)),
    h('div', { 'data-mv2': 'portal-group', 'data-inbox': 'ops' }, h('h3', { 'data-mv2': 'cp-h' }, T.notes), h('small', null, T.notesWhy),
      notes.length ? h('div', { 'data-mv2': 'portal-list' }, notes.map((n) => h(NoteLine, { key: n.id, n, ctx }))) : h('p', { 'data-mv2': 'portal-empty' }, T.noNotes)));
}

export const PortalItems = {
  titleFrom, notesOf, MomentLine, MomentMenu, PostLine, PostMenu, ServiceLine, ServiceMenu, VisitLine, VisitMenu, VisitsPull, FoundLine, FoundMenu, SpotMenu, ChatLine, ChatMenu, HelperLine, HelperMenu, HelpersPull, NoteMenu, InboxPull,
};
window.PortalItems = PortalItems;
