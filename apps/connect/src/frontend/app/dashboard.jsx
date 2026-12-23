// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the Contributor portal's tools: the forms the owner of a listing fills in.
//  ------------------------------------------------------------------
//  The screen itself is portal.jsx (founder, 2026-12-23); it opens these inside its sections and pull-ups. What each one saves,
//  and every check it makes, is the same as before.
//  Public surface: window.PortalTools = { ProfileForm, NewsPostForm, NewsPostRow, activityRow }.
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const W = window.WORLD; // words and categories of this world (engine-world.js)
  const F = React.Fragment;
  const { useState, useEffect } = React;
  const { cx, Avatar, Button, MediaPicker, Field, Input, Textarea, Toggle } = window.UI;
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
  const ACTIVITY_ICON = { event: ['Calendar', '#836100'], place: ['MapPin', '#2563EB'], broadcast: ['Radio', '#836100'], volunteer: ['HandHeart', '#16A34A'], team: ['Users', '#7C3AED'] };
  function activityRow(a) {
    const kind = (a.entity_type || '').toLowerCase();
    const [ic, c] = ACTIVITY_ICON[kind] || ['Activity', '#836100'];
    const who = a.actor && a.actor.full_name ? a.actor.full_name + ' — ' : '';
    const label = String(a.action || 'activity').replace(/[._-]/g, ' ');
    return { icon: ic, color: c, text: who + label + (a.entity_type ? ' (' + a.entity_type + ')' : ''), time: timeAgo(a.created_at) };
  }

  // ── Gallery editor — up to `max` real uploads via the same signed-URL path
  // used everywhere else (never a raw browser Storage write). One picker that
  // always shows empty (never fed back as `value`) so it reads as "add
  // another" rather than "replace the last one".
  function GalleryEditor({ value, onChange, max = 6 }) {
    const gallery = value || [];
    return h('div', { className: 'space-y-2' },
      gallery.length > 0 && h('div', { className: 'grid grid-cols-3 gap-2' },
        gallery.map((g, i) => h('div', { key: i, className: 'relative aspect-square rounded-lg overflow-hidden group' },
          h('img', { src: g, className: 'w-full h-full object-cover' }),
          h('button', { type: 'button', onClick: () => onChange(gallery.filter((_, j) => j !== i)), className: 'absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/55 text-white flex items-center justify-center' }, h(Icon, { name: 'X', size: 10 }))))),
      gallery.length < max
        ? h(MediaPicker, { value: '', onChange: (url) => onChange([...gallery, url]), aspect: '3/1', label: 'a gallery photo', scope: 'event-cover' })
        : h('p', { className: 'text-[11px] text-muted-foreground text-center py-2' }, 'Maximum ' + max + ' photos.'));
  }

  // ── Cover photo manager — /api/contributor/cover-photos already existed,
  // fully built and tested (upload, caption, reorder, delete, 5-photo cap);
  // it just had no dashboard UI calling it. Saves eagerly on each action
  // (its own API, distinct from the batched "Save Profile" button below) so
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
            className: 'mt-1 w-full text-[10px] bg-transparent outline-none text-muted-foreground placeholder:text-muted-foreground/60 border-b border-transparent focus:border-gold/40',
          }))),
        list.length < 5 && h('label', { className: cx('shrink-0 w-32 h-20 rounded-xl border-2 border-dashed border-border flex flex-col items-center justify-center gap-1 cursor-pointer hover:border-gold/40 transition-colors', uploading && 'opacity-60 pointer-events-none') },
          h('input', { type: 'file', accept: 'image/*', className: 'hidden', onChange: onFile, disabled: uploading }),
          uploading
            ? h('span', { className: 'w-5 h-5 rounded-full border-2 border-gold border-t-transparent spin' })
            : h(F, null, h(Icon, { name: 'ImagePlus', size: 16, className: 'text-gold-dark' }), h('span', { className: 'text-[10px] font-bold text-muted-foreground' }, 'Add photo')))),
      h('p', { className: 'text-[11px] text-muted-foreground' }, 'The first photo is your public cover image. Up to 5.'));
  }

  // ── Profile form — the missing "edit later" surface. Every field here is
  // already accepted and validated by POST /api/contributor/profile; that
  // route just had no UI calling it after the one-time onboarding wizard.
  // `part` shows one half of the form ('basics': pictures and words; 'contact': where and how to reach them); without it, all of it.
  // Either way it saves the whole form, so nothing the other half holds is lost.
  function ProfileForm({ contributor, onSave, mode = 'owner', part }) {
    const { toast } = window.useApp();
    const locked = mode === 'viewer';
    const basics = part !== 'contact';
    const contact = part !== 'basics';
    const [f, setF] = useState({
      profilePhoto: contributor.profilePhoto || '',
      bio: contributor.bio || '',
      website: contributor.website || '',
      contactEmail: contributor.contactEmail || '',
      location: contributor.location || '',
      noFixedLocation: !!contributor.noFixedLocation,
      openToCollaborate: !!contributor.openToCollaborate,
      socials: contributor.socials || {},
      gallery: contributor.gallery || [],
      category: contributor.category || '',
    });
    const [saving, setSaving] = useState(false);
    const up = (k, v) => setF((s) => ({ ...s, [k]: v }));
    const ups = (k, v) => setF((s) => ({ ...s, socials: { ...s.socials, [k]: v } }));
    const setNoFixedLocation = (v) => setF((s) => ({ ...s, noFixedLocation: v, location: v ? '' : s.location }));
    const save = () => { if (saving) return; setSaving(true); onSave(f, () => setSaving(false)); };
    return h('div', { className: 'space-y-4 fade-in' },
      h('div', { className: 'bg-card rounded-2xl border border-border p-4 space-y-4' },
        basics && h('div', { className: 'flex gap-4 items-start' },
          h('div', { className: 'w-24 shrink-0' }, h(Field, { label: 'Logo' }, locked
            ? h(Avatar, { src: f.profilePhoto, name: contributor.name, size: 72, rounded: 'xl' })
            : h(MediaPicker, { value: f.profilePhoto, onChange: (v) => up('profilePhoto', v), aspect: '1/1', label: 'logo', scope: 'event-cover' }))),
          h('div', { className: 'flex-1 space-y-1' },
            h(Field, { label: 'Bio' }, h(Textarea, { value: f.bio, rows: 3, readOnly: locked, onChange: (e) => up('bio', e.target.value), placeholder: 'Tell citizens who you are…' })))),
        basics && mode === 'owner' && h(Field, { label: 'Cover photos', hint: 'Shown at the top of your public listing and on ' + W.term('discovery') + ' cards.' },
          h(CoverPhotoManager, { photos: contributor.coverPhotos })),
        basics && mode === 'editor' && h(Field, { label: 'Category', hint: 'Shown on the public listing.' },
          h(Input, { value: f.category, onChange: (e) => up('category', e.target.value), placeholder: 'e.g. Church' })),
        contact && h('div', { className: 'grid grid-cols-1 sm:grid-cols-2 gap-3' },
          h(Field, { label: 'Website' }, h(Input, { value: f.website, readOnly: locked, onChange: (e) => up('website', e.target.value), placeholder: 'yourministry.org' })),
          h(Field, { label: 'Public contact email', hint: 'Shown to ' + W.term('user', 'many').toLocaleLowerCase('en') + ' — different from your sign-in email.' }, h(Input, { type: 'email', value: f.contactEmail, readOnly: locked, onChange: (e) => up('contactEmail', e.target.value), placeholder: 'hello@yourministry.org' }))),
        contact && h('div', { className: 'grid grid-cols-1 sm:grid-cols-2 gap-3' },
          !f.noFixedLocation && h(Field, { label: 'Physical address' }, h(Input, { value: f.location, readOnly: locked, onChange: (e) => up('location', e.target.value), placeholder: 'Street, suburb, city' }))),
        contact && h(Toggle, {
          checked: f.noFixedLocation, onChange: locked ? () => {} : setNoFixedLocation,
          label: "No fixed physical location",
          desc: "We're online, mobile, or serve without a permanent office — no map pin.",
        }),
        !part && h(Toggle, {
          checked: f.openToCollaborate,
          onChange: locked ? () => {} : (v) => up('openToCollaborate', v),
          disabled: locked,
          label: window.MapV2Strings.sheet.collaborate,
          desc: window.MapV2Strings.sheet.collaborateHint,
        }),
        // #259: a Contributor with no fixed location says where they serve; it saves on its own button (owner or editor, never a viewer)
        contact && !locked && window.CCServing.offersPicker(f) && window.CCServing.isUuid(contributor.id)
          && h(window.ServingAreas.Editor, { contributorId: contributor.id, authedFetch: window.authedFetch, toast }),
        // Driven by window.DATA.SOCIAL_PLATFORMS so this form, the apply
        // wizard, the create-listing form and the public chips can never again
        // disagree about which channels exist. Each field takes a handle OR a
        // link — the server accepts both now, so typing "@ourchurch" into a
        // "…_url" column no longer 400s and takes the whole save with it.
        contact && h(Field, { label: 'Social media', hint: 'A link or just the handle — either works. Shown publicly on your listing.' },
          h('div', { className: 'grid grid-cols-1 sm:grid-cols-2 gap-2' },
            window.DATA.SOCIAL_PLATFORMS.map((p) => h('div', {
              key: p.key,
              className: 'flex items-center gap-2 px-3 py-2 bg-white/70 border border-border rounded-xl focus-within:border-gold/60',
            },
              h('span', { className: 'w-7 h-7 rounded-lg bg-accent flex items-center justify-center shrink-0' },
                h(Icon, { name: p.icon, size: 14, className: 'text-gold-dark' })),
              h('input', {
                value: f.socials[p.key] || '', onChange: (e) => ups(p.key, e.target.value), readOnly: locked,
                placeholder: p.placeholder || p.label, 'aria-label': p.label,
                className: 'flex-1 min-w-0 text-sm bg-transparent outline-none text-foreground placeholder:text-muted-foreground/70',
              }))))),
        basics && !locked && h(Field, { label: 'Gallery', hint: 'Shown on your public listing.' }, h(GalleryEditor, { value: f.gallery, onChange: (v) => up('gallery', v), max: 6 })),
        !locked && h(Button, { variant: 'gold', icon: 'Check', disabled: saving, onClick: save, className: 'w-full' }, saving ? 'Saving…' : 'Save Profile'),
        locked && h('p', { className: 'text-xs text-muted-foreground' }, 'You can view this listing. Only an editor or the owner can change it.')));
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
    return h('div', { className: 'bg-card rounded-2xl border border-border p-4 space-y-3 fade-in' },
      h(Field, { label: 'Title', required: true }, h(Input, { value: f.title, onChange: (e) => up('title', e.target.value), placeholder: 'e.g. Our new outreach van is here!' })),
      h(Field, { label: 'Date', hint: 'Backdate a story or set it for later — this is what the feed sorts by.' }, h('input', { type: 'date', value: f.date, onChange: (e) => up('date', e.target.value), className: window.UI.inputCls })),
      h(Field, { label: 'Photo (optional)' }, h(MediaPicker, { value: f.image, onChange: (v) => up('image', v), aspect: '16/9', label: 'photo', scope: 'event-cover' })),
      h(Field, { label: 'Story', required: true }, h(Textarea, { value: f.body, rows: 4, onChange: (e) => up('body', e.target.value), placeholder: 'Share an update, a story, or what you’ve been up to…' })),
      h('div', { className: 'flex gap-2' },
        h(Button, { variant: 'outline', className: 'flex-1', onClick: onCancel }, 'Cancel'),
        h(Button, { variant: 'gold', className: 'flex-1', disabled: !canSave || saving, icon: 'Check', onClick: save }, saving ? 'Saving…' : 'Publish')));
  }

  function NewsPostRow({ post, onEdit, onDelete, canEdit = true }) {
    const media = Array.isArray(post.media) && post.media.length
      ? post.media
      : (post.image ? [{ url: post.image, alt: '' }] : []);
    return h('div', { className: 'bg-card rounded-2xl border border-border p-4', 'data-posts-row': '' },
      h('div', { className: 'flex items-start justify-between gap-2 mb-1' },
        h('p', { className: 'text-sm font-bold text-foreground' }, post.title),
        h('span', { className: 'text-[10px] text-muted-foreground shrink-0' }, post.date ? new Date(post.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '')),
      post.momentLive && h('p', { className: 'text-[10px] font-bold text-gold-dark mb-1', 'data-moment-live': '' }, 'Moment live'),
      media.length === 1 && h('img', { src: media[0].url, alt: media[0].alt || '', className: 'w-full h-32 object-cover rounded-xl my-2' }),
      media.length > 1 && h('div', { className: 'grid grid-cols-3 gap-1 my-2' }, media.map((m, i) =>
        h('img', { key: i, src: m.url, alt: m.alt || '', className: 'w-full h-20 object-cover rounded-lg' }))),
      h('p', { className: 'text-xs text-muted-foreground leading-relaxed mb-3 line-clamp-3' }, post.body),
      canEdit && h('div', { className: 'flex gap-2' },
        h(Button, { variant: 'outline', size: 'sm', className: 'flex-1', icon: 'Pencil', onClick: onEdit }, 'Edit'),
        h(Button, { variant: 'outline', size: 'sm', className: 'flex-1', icon: 'Trash2', onClick: onDelete }, 'Remove')));
  }

  window.PortalTools = { ProfileForm, NewsPostForm, NewsPostRow, activityRow };
})();
