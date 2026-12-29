// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — changing a post that is up (migration 219): its title, its story and its day.
//  ------------------------------------------------------------------
//  A new one is written in the share box (me-identity.tsx), which Me and the portal's Social section have. The photos of a post stay as
//  they went up. Styles: the portal's pieces (assets/map-v2.css, 4p). Public: window.PostsComposer.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState } = React;

interface Post { id: string; title?: string; body?: string; date?: string }
interface Words { title: string; body: string; date: string }

function Form({ post, onSave, onCancel }: { post: Post; onSave: (form: Words, done: (ok: boolean) => void) => void; onCancel: () => void }) {
  const W = window.MapV2Strings.portal.social.edit;
  // what is written and not saved yet stays when the form closes (store.tsx); Cancel and Save let it go
  const [f, setF, forget] = window.useKept('post:' + post.id, () => ({ title: post.title || '', body: post.body || '', date: String(post.date || '').slice(0, 10) }));
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const up = (k: keyof Words, v: string) => setF((s: Words) => ({ ...s, [k]: v }));
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !f.title.trim() || !f.body.trim()) return;
    setSaving(true);
    setFailed(false);
    onSave({ title: f.title.trim(), body: f.body.trim(), date: f.date }, (ok) => { setSaving(false); setFailed(!ok); if (ok) forget(); });
  };
  const field = (label: string, control: React.ReactNode) => h('label', { 'data-mv2': 'portal-field' }, h('span', null, label), control);
  return h('form', { 'data-posts-composer': '', 'data-mv2': 'portal-stack', onSubmit: save },
    field(W.title, h('input', { type: 'text', value: f.title, maxLength: 200, onChange: (e: React.ChangeEvent<HTMLInputElement>) => up('title', e.target.value) })),
    field(W.story, h('textarea', { value: f.body, rows: 5, maxLength: 5000, onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => up('body', e.target.value) })),
    field(W.day, h('input', { type: 'date', value: f.date, onChange: (e: React.ChangeEvent<HTMLInputElement>) => up('date', e.target.value) })),
    failed ? h('p', { role: 'alert', 'data-mv2': 'portal-error' }, W.failed) : null,
    h('div', { 'data-mv2': 'cp-actions' },
      h('button', { type: 'submit', 'data-mv2': 'cp-action', 'data-primary': '', disabled: saving || !f.title.trim() || !f.body.trim(), 'data-posts-publish': '' }, saving ? W.saving : W.save),
      h('button', { type: 'button', 'data-mv2': 'cp-action', disabled: saving, onClick: () => { forget(); onCancel(); } }, W.cancel)));
}

export const PostsComposer = { Form };
window.PostsComposer = PostsComposer;
