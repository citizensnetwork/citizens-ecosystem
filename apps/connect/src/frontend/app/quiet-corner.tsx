// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the quiet corner (founder's notes, 2026-12-26)
//  ------------------------------------------------------------------
//  The last thing on Me, and on any page that wants the same foot: settings, what was saved, and one line to suggest something.
//
//    window.QuietCorner.Corner    the block. A page says what each line opens; a line without a handler is not drawn. Lines of the
//                                 page's own (children) stand between Saved and Suggest something.
//    window.QuietCorner.Suggest   the form behind "Suggest something". The page puts it on a sheet of its own.
//    window.QuietCorner.Inbox     Admin overview: what people suggested, each to be marked as done or left.
//
//  A suggestion goes to /api/suggestions (ten a day each, signed in or not), which only an admin can read. Whoever was signed in
//  hears back when it is answered.
//  Words: MapV2Strings.quietCorner. Styles: assets/connect-shell.css, "The quiet corner".
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect, useCallback } = React;
const W = () => window.MapV2Strings.quietCorner;

const WORDS_MIN = 10;      // the same limits as the route
const WORDS_MAX = 2000;
const TITLE = 80;

interface Said { toast: (words: string, tone?: string) => void }
interface Suggestion { id: string; title: string; body: string; tier?: string | null; page_url?: string | null; user?: { full_name?: string | null } | null }

function Line({ icon, title, sub, hook, onClick }: { icon: string; title: string; sub?: string; hook: Record<string, string>; onClick: () => void }) {
  return h('button', Object.assign({ type: 'button' as const, className: 'me-row', onClick }, hook),
    h('span', { className: 'me-row-icon', 'aria-hidden': 'true' }, h(window.Icon, { name: icon, size: 18 })),
    h('span', null, h('b', null, title), sub ? h('small', null, sub) : null));
}

function Corner({ onSettings, onSaved, onSuggest, children }: { onSettings?: () => void; onSaved?: () => void; onSuggest?: () => void; children?: React.ReactNode }) {
  const T = W();
  return h('section', { className: 'quiet-corner', 'data-me': 'quiet', 'aria-label': T.title },
    h('h2', null, T.title),
    onSettings ? h(Line, { icon: 'Settings', title: T.settings, sub: T.settingsWhy, onClick: onSettings, hook: { 'data-space': 'settings' } }) : null,
    onSaved ? h(Line, { icon: 'Bookmark', title: T.saved, sub: T.savedWhy, onClick: onSaved, hook: { 'data-space': 'saved' } }) : null,
    children,
    onSuggest ? h(Line, { icon: 'Lightbulb', title: T.suggest, onClick: onSuggest, hook: { 'data-space': 'suggest' } }) : null);
}

function Suggest({ app, onDone }: { app: Said; onDone: () => void }) {
  const T = W();
  const [words, setWords, forget] = window.useKept('suggest', '');      // not lost when the sheet closes
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const said = String(words).trim();
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (said.length < WORDS_MIN) { setNote(T.more); return; }
    setBusy(true);
    setNote('');
    try {
      const first = said.split('\n')[0].trim();
      const res: Response = await window.authedFetch('/api/suggestions', {
        method: 'POST',
        // the end keeps it apart from the needs people vote on, which are told by their address (migration 131)
        body: JSON.stringify({ title: (first.length > 2 ? first : said).slice(0, TITLE), body: said, page_url: window.location.origin + window.location.pathname + '#suggestion' }),
      });
      if (res.ok) { forget(); app.toast(T.thanks, 'gold'); onDone(); return; }
      setNote(res.status === 429 ? T.enough : T.failed);
    } catch (err) { setNote(T.failed); }
    setBusy(false);
  };
  return h('form', { className: 'quiet-suggest', noValidate: true, 'data-suggest': '', onSubmit: send },
    h('textarea', { rows: 4, value: words, maxLength: WORDS_MAX, placeholder: T.hint, 'aria-label': T.suggest, onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => { setNote(''); setWords(e.target.value); } }),
    note ? h('p', { role: 'alert' }, note) : null,
    h('button', { type: 'submit', className: 'me-spot-do', 'data-lead': '', disabled: busy }, busy ? T.sending : T.send));
}

/** Nothing is drawn while nothing waits. A need that people vote on (it has a tier) is answered on its own board. */
function Inbox({ app }: { app: Said }) {
  const T = W();
  const [list, setList] = useState<Suggestion[]>([]);
  const [busy, setBusy] = useState('');
  const load = useCallback(async () => {
    try {
      const res: Response = await window.authedFetch('/api/suggestions?status=open');
      const got: { suggestions?: Suggestion[] } = res.ok ? await res.json() : {};
      setList((got.suggestions || []).filter((s) => !s.tier && !/\/community$/.test(s.page_url || '')));
    } catch (e) { setList([]); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const answer = async (s: Suggestion, status: 'actioned' | 'declined') => {
    setBusy(s.id);
    try {
      const res: Response = await window.authedFetch('/api/suggestions/' + s.id, { method: 'PATCH', body: JSON.stringify({ status }) });
      if (!res.ok) throw new Error(String(res.status));
      await load();
    } catch (e) { app.toast(T.failed, 'red'); }
    setBusy('');
  };
  if (!list.length) return null;
  return h('section', { className: 'px-4 sm:px-5 py-4 space-y-3', 'data-suggestions': '' },
    h('h3', { className: 'text-foreground text-base font-semibold' }, T.inbox),
    h('ul', { className: 'space-y-2', role: 'list' }, list.map((s) => h('li', { key: s.id, className: 'p-3 rounded-xl bg-card border border-border', 'data-suggestion': s.id },
      h('p', { className: 'text-sm text-foreground whitespace-pre-line' }, s.body),
      h('p', { className: 'text-xs text-muted-foreground mt-1' }, (s.user && s.user.full_name) || T.someone),
      h('div', { className: 'flex gap-2 mt-2' },
        h(window.UI.Button, { type: 'button', size: 'sm', disabled: busy === s.id, onClick: () => answer(s, 'actioned') }, T.done),
        h(window.UI.Button, { type: 'button', size: 'sm', variant: 'outline', disabled: busy === s.id, onClick: () => answer(s, 'declined') }, T.notNow))))));
}

export const QuietCorner = { Corner, Suggest, Inbox };
window.QuietCorner = QuietCorner;
