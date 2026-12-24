// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the Contributor portal's tools: the forms the owner of a listing fills in.
//  ------------------------------------------------------------------
//  The screen itself is portal.jsx (founder, 2026-12-23); it opens these inside its sections and pull-ups. A listing's own words,
//  pictures and details are changed on the page itself since 2026-12-24 (studio.jsx).
//  Public surface: window.PortalTools = { CoverPhotoManager, GALLERY_MAX, NewsPostForm, activityRow }.
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const F = React.Fragment;
  const { useState, useEffect } = React;
  const { cx, Button, MediaPicker, Field, Input, Textarea } = window.UI;
  const Icon = window.Icon;

  const timeAgo = (iso) => {
    if (!iso) return '';
    const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' hour' + (Math.floor(s / 3600) === 1 ? '' : 's') + ' ago';
    return Math.floor(s / 86400) + ' day' + (Math.floor(s / 86400) === 1 ? '' : 's') + ' ago';
  };

  // Real activity_log row → display row. Falls back to a readable generic
  // label for unrecognised actions; never invents data.
  const ACTIVITY_ICON = { event: ['Calendar', 'var(--accent-ink)'], place: ['MapPin', 'var(--info)'], broadcast: ['Radio', 'var(--accent-ink)'], volunteer: ['HandHeart', 'var(--ok)'], team: ['Users', 'var(--plum)'] };
  function activityRow(a) {
    const kind = (a.entity_type || '').toLowerCase();
    const [ic, c] = ACTIVITY_ICON[kind] || ['Activity', 'var(--accent-ink)'];
    const who = a.actor && a.actor.full_name ? a.actor.full_name + ' — ' : '';
    const label = String(a.action || 'activity').replace(/[._-]/g, ' ');
    return { icon: ic, color: c, text: who + label + (a.entity_type ? ' (' + a.entity_type + ')' : ''), time: timeAgo(a.created_at) };
  }

  // ── Cover photo manager — /api/contributor/cover-photos already existed,
  // fully built and tested (upload, caption, reorder, delete, 5-photo cap);
  // it just had no dashboard UI calling it. Saves eagerly on each action
  // (its own API, apart from the page's own save) so
  // there's nothing to lose by navigating away mid-edit.
  function CoverPhotoManager({ photos }) {
    const { addCoverPhoto, deleteCoverPhoto, updateCoverPhotoCaption } = window.useApp();
    const list = photos || [];
    const [uploading, setUploading] = useState(false);
    const [captions, setCaptions] = useState(() => list.map((p) => p.caption || ''));
    useEffect(() => setCaptions(list.map((p) => p.caption || '')), [photos]);
    const onFile = (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      setUploading(true);
      addCoverPhoto(file, '', () => setUploading(false));
    };
    return h('div', { className: 'space-y-2' },
      h('div', { className: 'flex gap-2.5 overflow-x-auto pb-1 -mx-1 px-1' },
        list.map((p, i) => h('div', { key: p.url + i, className: 'shrink-0 w-32' },
          h('div', { className: 'relative w-32 h-20 rounded-xl overflow-hidden border border-border bg-muted' },
            h('img', { src: p.url, className: 'w-full h-full object-cover' }),
            i === 0 && h('span', { className: 'absolute bottom-1 left-1 px-1.5 py-0.5 rounded-md bg-black/55 text-white text-[8px] font-bold' }, 'COVER'),
            h('button', { type: 'button', onClick: () => deleteCoverPhoto(i), className: 'absolute top-1 right-1 w-5 h-5 rounded-full bg-black/55 text-white flex items-center justify-center' }, h(Icon, { name: 'X', size: 10 }))),
          h('input', {
            value: captions[i] || '', placeholder: 'Caption…',
            onChange: (e) => setCaptions((c) => c.map((v, j) => (j === i ? e.target.value : v))),
            onBlur: (e) => { if (e.target.value !== (p.caption || '')) updateCoverPhotoCaption(i, e.target.value); },
            className: 'mt-1 w-full text-xs bg-transparent outline-none text-muted-foreground placeholder:text-muted-foreground/60 border-b border-transparent focus:border-gold/40',
          }))),
        list.length < 5 && h('label', { className: cx('shrink-0 w-32 h-20 rounded-xl border-2 border-dashed border-border flex flex-col items-center justify-center gap-1 cursor-pointer hover:border-gold/40 transition-colors', uploading && 'opacity-60 pointer-events-none') },
          h('input', { type: 'file', accept: 'image/*', className: 'hidden', onChange: onFile, disabled: uploading }),
          uploading
            ? h('span', { className: 'w-5 h-5 rounded-full border-2 border-gold border-t-transparent spin' })
            : h(F, null, h(Icon, { name: 'ImagePlus', size: 16, className: 'text-gold-dark' }), h('span', { className: 'text-xs font-bold text-muted-foreground' }, 'Add photo')))),
      h('p', { className: 'text-xs text-muted-foreground' }, 'The first photo is your public cover image. Up to 5.'));
  }

  // ── News — a contributor-authored update feed on their own public listing.
  // Distinct from the Broadcast tool above: broadcasts are a 24h map bubble
  // tied to one event/place; news posts are persistent stories/updates on the
  // contributor's own page, dated by the contributor (not just "now").
  function NewsPostForm({ initial, onSave, onCancel, editing, listings }) {
    // Migration 219/220: multi-photo + optional Moment (+ optional about place/event) via PostsComposer.
    if (window.PostsComposer) {
      return h(window.PostsComposer.Form, { initial, listings, onSave, onCancel, editing: !!editing });
    }
    const [f, setF] = useState({
      title: (initial && initial.title) || '',
      body: (initial && initial.body) || '',
      date: (initial && initial.date) || new Date().toISOString().slice(0, 10),
      image: (initial && initial.image) || '',
    });
    const [saving, setSaving] = useState(false);
    const up = (k, v) => setF((s) => ({ ...s, [k]: v }));
    const canSave = f.title.trim() && f.body.trim();
    const save = () => { if (!canSave || saving) return; setSaving(true); onSave(f, () => setSaving(false)); };
    return h('div', { className: 'space-y-4 fade-in' },
      h(Field, { label: 'Title', required: true }, h(Input, { value: f.title, onChange: (e) => up('title', e.target.value), placeholder: 'e.g. Our new outreach van is here!' })),
      h(Field, { label: 'Date', hint: 'Backdate a story or set it for later — this is what the feed sorts by.' }, h('input', { type: 'date', value: f.date, onChange: (e) => up('date', e.target.value), className: window.UI.inputCls })),
      h(Field, { label: 'Photo (optional)' }, h(MediaPicker, { value: f.image, onChange: (v) => up('image', v), aspect: '16/9', label: 'photo', scope: 'event-cover' })),
      h(Field, { label: 'Story', required: true }, h(Textarea, { value: f.body, rows: 4, onChange: (e) => up('body', e.target.value), placeholder: 'Share an update, a story, or what you’ve been up to…' })),
      h('div', { className: 'flex gap-2' },
        h(Button, { variant: 'outline', className: 'flex-1', onClick: onCancel }, 'Cancel'),
        h(Button, { variant: 'gold', className: 'flex-1', disabled: !canSave || saving, icon: 'Check', onClick: save }, saving ? 'Saving…' : 'Publish')));
  }

  // as many as the profile save keeps (api/contributor/profile)
  const GALLERY_MAX = 6;

  window.PortalTools = { CoverPhotoManager, GALLERY_MAX, NewsPostForm, activityRow };
})();
