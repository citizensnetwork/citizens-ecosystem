// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Moments (tracker P2-05, ADAPTED; mig 188 + citizen parity 207).
//  ------------------------------------------------------------------
//  PURE ON THEIR PROPS (the Supabase client, the person's id and the toast are passed in), so a test can mount them against a stand-in
//  client and the portal / Me just place them:
//    MomentsBox  the form: up to 280 characters and one optional picture, and under it the author's own live notes with "Take down".
//                The ONLY mention of time is "This clears itself after a day."
//    MomentsBox.useMine   those live notes, for a screen that shows them itself (`own`): in the portal each is a row with a menu
//  What it never shows (tracker Q4 / D19 superseded 2026-12-17): a countdown, a time left, who or how many saw a note.
//  The unread avatar ring is drawn elsewhere (Explore / profile / card), not inside this box.
//  Every call goes through window.CCMoments (moments-lib.tsx), whose rules the database enforces again.
//  Any signed-in person may post as themselves (mig 207); a Contributor posts for their organisation in the portal.
//
//  Styles: the portal's pieces (assets/map-v2.css, 4p). Public surface: window.MomentsBox.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect, useCallback, useMemo } = React;
const { MediaPicker } = window.UI;

export interface MomentRow { id: string; body: string; image_url: string | null; created_at: string; expires_at: string; news_post_id?: string | null }
type Client = typeof window.CC_SUPABASE;
type Toast = (message: string, kind?: string) => void;
interface Mine { list: MomentRow[]; status: 'loading' | 'ok' | 'error'; reload: () => Promise<void> }

/** Somebody's own live notes, or their organisation's, newest first. */
function useMine(sb: Client, me: string, contributorId?: string): Mine {
  const [st, setSt] = useState<{ list: MomentRow[]; status: Mine['status'] }>({ list: [], status: 'loading' });
  const who = useMemo(() => (contributorId ? { contributorId } : me), [contributorId, me]);
  const reload = useCallback(async () => {
    if (!sb || !me) { setSt({ list: [], status: 'ok' }); return; }
    try { setSt({ list: await window.CCMoments.listMine(sb, who), status: 'ok' }); } catch (e) { setSt({ list: [], status: 'error' }); }
  }, [sb, me, who]);
  useEffect(() => { reload(); }, [reload]);
  return { list: st.list, status: st.status, reload };
}

/** Take one down and say so. True when it is gone. */
async function takeDown(sb: Client, id: string, toast: Toast) {
  try { await window.CCMoments.takeDown(sb, id); } catch (e) { toast('We could not take that down. Please try again.', 'red'); return false; }
  toast('Note taken down.', 'gold');
  return true;
}

/**
 * sb          the signed-in Supabase client (window.CC_SUPABASE); without it the box says to sign in
 * me          the signed-in person's id: the note is their own
 * contributorId  optional: the organisation the note is posted for instead
 * own         optional: useMine(), when the screen shows the notes that are up itself
 * start       optional: words to begin with, when nothing is written yet
 * toast       (message, kind) => void
 * onChanged   optional: called after a note is posted or taken down, so a cached copy of the public page can be dropped
 */
function MomentsBox({ sb, me, contributorId, own, start, toast, onChanged }: { sb: Client; me: string; contributorId?: string; own?: Mine; start?: string; toast: Toast; onChanged?: () => void }) {
  const M = window.CCMoments;
  const read = useMine(own ? undefined : sb, me, contributorId);
  const mine = own || read;
  const [text, setText, forgetText] = window.useKept('moment:' + (contributorId || me), start || '');
  const [image, setImage, forgetImage] = window.useKept('moment-photo:' + (contributorId || me), '');
  const [busy, setBusy] = useState('');        // 'post' | the id being taken down
  const [adding, setAdding] = useState(false);  // the photo is on its way: the note waits for it

  if (!sb || !me) return h('p', { 'data-moments-box': '' }, 'Sign in to post a note.');

  const used = M.size(M.clean(text));
  const verdict = M.check(text);
  const full = mine.list.length >= M.MAX_LIVE;
  const over = used > M.MAX_CHARS;
  const changed = async () => { await mine.reload(); if (onChanged) onChanged(); };

  const post = async () => {
    if (verdict !== 'ok' || full || busy || adding) return;
    setBusy('post');
    try {
      const r = await M.post(sb, contributorId ? { contributorId } : me, text, image);
      if (r.status === 'posted') {
        toast('Your note is up. It clears itself after a day.', 'gold');
        setText(''); setImage(''); forgetText(); forgetImage();
        await changed();
      } else if (r.status === 'limit') {
        toast('You already have ' + M.MAX_LIVE + ' notes up. Take one down to post another.', 'red');
        await mine.reload();
      } else if (r.status === 'not_allowed') {
        toast('We could not post your note. Please sign in again and try once more.', 'red');
      } else {
        toast(r.status === 'too_long' ? 'That note is too long.' : 'Write something first.', 'red');
      }
    } catch (e) {
      toast('We could not post your note. Please try again.', 'red');
    }
    setBusy('');
  };
  const down = async (m: MomentRow) => { setBusy(m.id); if (await takeDown(sb, m.id, toast)) await changed(); setBusy(''); };

  return h('div', { 'data-moments-box': '', 'data-mv2': 'portal-stack' },
    full
      ? h('p', { 'data-moments-full': '' }, 'You have ' + M.MAX_LIVE + ' notes up. Take one down to post another.')
      : h('div', { 'data-mv2': 'portal-stack' },
          h('label', { 'data-mv2': 'portal-field' }, h('span', null, 'Note'),
            h('textarea', { value: text, rows: 3, 'data-moments-text': '', 'aria-label': 'Your note for today', 'aria-describedby': 'moments-count', onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => setText(e.target.value), placeholder: 'e.g. Tonight’s prayer walk starts at the north gate.' })),
          h('small', { id: 'moments-count', 'data-moments-count': over ? 'over' : 'ok', 'data-mv2': over ? 'portal-error' : undefined },
            over ? (used - M.MAX_CHARS) + ' too many' : (M.MAX_CHARS - used) + ' left'),
          h('div', { 'data-mv2': 'portal-group' }, h('h3', { 'data-mv2': 'cp-h' }, 'Photo, if you like'), h(MediaPicker, { value: image, onChange: setImage, onBusy: setAdding, aspect: '16/9', label: 'photo', scope: 'event-cover' })),
          h('small', null, 'This clears itself after a day.'),
          h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-primary': '', 'data-moments-post': '', disabled: verdict !== 'ok' || !!busy || adding, onClick: post }, busy === 'post' ? 'Posting…' : adding ? 'Adding your photo…' : 'Post')),
    mine.status === 'loading' ? h('p', { role: 'status', 'data-mv2': 'portal-empty' }, 'Loading your notes…') : null,
    mine.status === 'error' ? h('p', { role: 'alert', 'data-mv2': 'portal-error' }, 'We could not load your notes. Close this and open it again.') : null,
    !own && mine.list.length ? h('ul', { 'data-moments-list': '', role: 'list', 'data-mv2': 'portal-list' },
      mine.list.map((m) => h('li', { key: m.id, 'data-moment-row': m.id, 'data-mv2': 'portal-card' },
        m.image_url && window.UI.safeUrl(m.image_url) ? h('img', { src: m.image_url, alt: '', loading: 'lazy' }) : null,
        h('p', { 'data-moment-body': '', className: 'whitespace-pre-line break-words' }, m.body),
        h('div', { 'data-mv2': 'cp-actions' },
          h('small', null, window.MapV2Time ? window.MapV2Time.postedAgo(m.created_at, Date.now()) : ''),
          h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-moment-takedown': m.id, disabled: busy === m.id,
            'aria-label': 'Take down the note: ' + m.body.slice(0, 40), onClick: () => down(m) }, 'Take down'))))) : null);
}
MomentsBox.useMine = useMine;
MomentsBox.takeDown = takeDown;

window.MomentsBox = MomentsBox;
export { MomentsBox };
