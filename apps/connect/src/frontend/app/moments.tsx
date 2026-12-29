// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Moments (tracker P2-05, ADAPTED; mig 188 + citizen parity 207).
//  ------------------------------------------------------------------
//  What is up now, for the screens that list it (the portal). They are written in the share box (me-identity.tsx) and drawn by the
//  portal's own rows; every call goes through window.CCMoments (moments-lib.tsx), whose rules the database enforces again.
//    MomentsBox.useMine    somebody's own live notes, or their organisation's
//    MomentsBox.takeDown   one of them, taken down, and said so
//  What is never shown (tracker Q4 / D19 superseded 2026-12-17): a countdown, a time left, who or how many saw a note.
//  Public surface: window.MomentsBox.
// ════════════════════════════════════════════════════════════════════
const { useState, useEffect, useCallback, useMemo } = React;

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

export const MomentsBox = { useMine, takeDown };
window.MomentsBox = MomentsBox;
