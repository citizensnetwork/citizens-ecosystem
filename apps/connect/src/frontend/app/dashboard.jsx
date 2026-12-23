// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Contributor Dashboard
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const W = window.WORLD; // words and categories of this world (engine-world.js)
  const F = React.Fragment;
  const { useState, useEffect } = React;
  const { cx, Avatar, logoFit, SmartImage, Button, Segmented, Empty, MediaPicker, Field, Input, Textarea, Toggle } = window.UI;
  const Icon = window.Icon;

  // Build the last-7-days series from the real analytics API response
  // ({ rsvps: [{date,value}], views: [{date,value}] }) — days with no row are 0.
  function buildWeek(series) {
    const byDay = {}; const keys = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      byDay[key] = { day: d.toLocaleDateString('en-GB', { weekday: 'short' }), connects: 0, views: 0 };
      keys.push(key);
    }
    ((series && series.rsvps) || []).forEach((r) => { if (byDay[r.date]) byDay[r.date].connects += r.value; });
    ((series && series.views) || []).forEach((r) => { if (byDay[r.date]) byDay[r.date].views += r.value; });
    return keys.map((k) => byDay[k]);
  }

  const timeAgo = (iso) => {
    if (!iso) return '';
    const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' hour' + (Math.floor(s / 3600) === 1 ? '' : 's') + ' ago';
    return Math.floor(s / 86400) + ' day' + (Math.floor(s / 86400) === 1 ? '' : 's') + ' ago';
  };

  function BarChart({ week }) {
    // No real series yet → an honest zeroed week (correct day labels, no bars),
    // never fabricated traffic.
    const data = week || buildWeek(null);
    const max = Math.max(1, ...data.map((d) => Math.max(d.views, d.connects)));
    return h('div', { className: 'flex items-end justify-between gap-2 h-36 pt-2' },
      data.map((d, i) => h('div', { key: i, className: 'flex-1 flex flex-col items-center gap-1.5 h-full justify-end' },
        h('div', { className: 'w-full flex items-end justify-center gap-0.5 flex-1' },
          h('div', { className: 'w-1/2 rounded-t-md bg-gold transition-all', style: { height: (d.connects / max * 100) + '%' }, title: d.connects + ' connects' }),
          h('div', { className: 'w-1/2 rounded-t-md bg-gold-light transition-all', style: { height: (d.views / max * 100) + '%' }, title: d.views + ' views' })),
        h('span', { className: 'text-[9px] text-muted-foreground font-medium' }, d.day))));
  }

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

  function StatCard({ label, value, color }) {
    return h('div', { className: 'bg-card rounded-2xl p-3 border border-border text-center' },
      h('p', { className: 'text-xl font-bold', style: { color } }, value),
      h('p', { className: 'text-[10px] text-muted-foreground leading-tight mt-0.5' }, label));
  }

  function EventManageCard({ ev, onView, onEdit, onBroadcast, onToggleStatus, canEdit = true, isOwner = true }) {
    const cat = window.DATA.getEventCategory(ev.category);
    const cancelled = ev.status === 'cancelled';
    // P2-09: the organiser's co-host panel opens under the card
    const app = window.useApp();
    const [coOpen, setCoOpen] = useState(false);
    return h('div', { 'data-manage-card': ev.id, 'data-status': ev.status || 'published', className: cx('bg-card rounded-2xl border border-border overflow-hidden', cancelled && 'opacity-60') },
      h('div', { className: 'relative h-28' },
        h(SmartImage, { src: ev.coverPhoto, cat, label: 'Event', alt: ev.title, className: 'w-full h-full' }),
        h('div', { className: 'absolute inset-0 bg-gradient-to-t from-black/65 to-transparent' }),
        cancelled
          ? h('div', { className: 'absolute top-2 left-2 flex items-center gap-1 bg-neutral-800/90 px-2 py-0.5 rounded-full' },
              h('span', { className: 'text-[9px] font-bold text-white tracking-wide' }, 'CANCELLED'))
          : ev.isLive && h('div', { className: 'absolute top-2 left-2 flex items-center gap-1 bg-red-500 px-2 py-0.5 rounded-full' },
              h('span', { className: 'w-1.5 h-1.5 bg-white rounded-full', style: { animation: 'pinPulse 1.4s infinite' } }), h('span', { className: 'text-[9px] font-bold text-white' }, 'LIVE')),
        ev.broadcast && h('div', { className: 'absolute top-2 right-2 flex items-center gap-1 glass-strong px-2 py-0.5 rounded-full' },
          h(Icon, { name: 'Radio', size: 10, className: 'text-gold-dark' }), h('span', { className: 'text-[9px] font-bold text-gold-dark' }, 'Broadcasting')),
        h('div', { className: 'absolute bottom-2 left-3 right-3 flex items-end justify-between gap-2' },
          h('p', { className: 'text-white text-xs font-bold drop-shadow truncate' }, ev.title),
          cat && h('span', { className: 'text-[9px] font-bold text-white px-1.5 py-0.5 rounded shrink-0', style: { background: cat.hex } }, cat.short))),
      h('div', { className: 'p-3' },
        h('div', { className: 'flex items-center gap-4 mb-3 text-xs text-muted-foreground flex-wrap' },
          h(Stat, { icon: 'Users', text: ev.connectCount + ' connected' }),
          h(Stat, { icon: 'Star', text: ev.considerCount + ' considering' }),
          h(Stat, { icon: 'Calendar', text: new Date(ev.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) })),
        h('div', { className: 'flex gap-2 flex-wrap' },
          h(Button, { variant: 'outline', size: 'sm', className: 'flex-1', icon: 'Eye', onClick: onView }, 'View'),
          canEdit && h(Button, { variant: 'outline', size: 'sm', className: 'flex-1', icon: 'Pencil', onClick: onEdit }, 'Edit'),
          isOwner && h(Button, { variant: 'soft', size: 'sm', className: 'flex-1', icon: 'Radio', onClick: onBroadcast }, 'Broadcast'),
          canEdit && h(Button, { variant: 'outline', size: 'sm', className: 'flex-1', icon: cancelled ? 'RotateCcw' : 'Ban', onClick: onToggleStatus }, cancelled ? 'Restore' : 'Cancel'),
          // P2-09: a cancelled event is not hosted any more, so nobody is invited to it.
          // Co-hosts stay with the owner.
          isOwner && !cancelled && h('button', { type: 'button', 'data-cohosts-toggle': ev.id, 'aria-expanded': coOpen, onClick: () => setCoOpen((o) => !o),
            className: 'flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-card text-xs font-bold text-foreground hover:bg-accent/60' },
            h(Icon, { name: 'Users', size: 14 }), 'Co-hosts'))),
      isOwner && !cancelled && coOpen && h(window.CohostPanel, { sb: window.CC_SUPABASE, event: ev, contributors: app.contributors, selfId: app.user.id, toast: app.toast }));
  }
  const Stat = ({ icon, text }) => h('div', { className: 'flex items-center gap-1.5' }, h(Icon, { name: icon, size: 11, className: 'text-gold' }), h('span', null, text));

  function PlaceManageRow({ p, onView, onEdit, onToggleStatus, canEdit = true }) {
    const cancelled = p.status === 'cancelled';
    return h('div', { 'data-manage-card': p.id, 'data-status': p.status || 'published', className: cx('flex items-center gap-3 p-3 bg-card rounded-2xl border border-border', cancelled && 'opacity-60') },
      h(Avatar, { src: p.coverPhoto, name: p.name, size: 56, rounded: 'xl' }),
      h('div', { className: 'flex-1 min-w-0' },
        h('div', { className: 'flex items-center gap-1.5' },
          h('p', { className: 'text-sm font-bold text-foreground truncate' }, p.name),
          cancelled && h('span', { className: 'text-[9px] font-bold text-white bg-neutral-700 px-1.5 py-0.5 rounded shrink-0' }, 'CANCELLED')),
        h('p', { className: 'text-xs text-muted-foreground truncate flex items-center gap-1' }, h(Icon, { name: 'MapPin', size: 10 }), p.address),
        h('p', { className: 'text-xs text-gold-dark font-semibold' }, p.followerCount.toLocaleString() + ' followers')),
      canEdit && h('button', { onClick: onEdit, className: 'w-8 h-8 rounded-lg bg-muted flex items-center justify-center shrink-0', title: 'Edit' }, h(Icon, { name: 'Pencil', size: 14, className: 'text-muted-foreground' })),
      canEdit && h('button', { onClick: onToggleStatus, className: 'w-8 h-8 rounded-lg bg-muted flex items-center justify-center shrink-0', title: cancelled ? 'Restore' : 'Cancel' }, h(Icon, { name: cancelled ? 'RotateCcw' : 'Ban', size: 14, className: 'text-muted-foreground' })),
      h('button', { onClick: onView, className: 'w-8 h-8 rounded-lg bg-muted flex items-center justify-center shrink-0', title: 'View' }, h(Icon, { name: 'ChevronRight', size: 14, className: 'text-muted-foreground' })));
  }

  // ── Broadcast tool ──
  function BroadcastTool({ myEvents, myPlaces, preselect }) {
    const { sendBroadcast } = window.useApp();
    const [target, setTarget] = useState(preselect || '');
    const [text, setText] = useState('');
    const [sent, setSent] = useState(false);
    const send = () => {
      const isEvent = myEvents.some((e) => e.id === target);
      sendBroadcast(isEvent ? 'event' : 'place', target, text);
      setSent(true);
    };
    return h('div', { className: 'bg-card rounded-2xl border border-border p-4' },
      h('div', { className: 'flex items-center gap-2 mb-3' },
        h('div', { className: 'w-8 h-8 rounded-xl gold-gradient flex items-center justify-center' }, h(Icon, { name: 'Radio', size: 14, className: 'text-white' })),
        h('div', null,
          h('p', { className: 'text-sm font-bold text-foreground' }, 'Broadcast Update'),
          h('p', { className: 'text-xs text-muted-foreground' }, 'Notify all attendees, followers & considerers'))),
      sent
        ? h('div', { className: 'flex flex-col items-center py-4 text-center' },
            h(Icon, { name: 'CheckCircle2', size: 28, className: 'text-[#16A34A] mb-2' }),
            h('p', { className: 'text-sm font-bold text-foreground mb-0.5' }, 'Broadcast sent!'),
            h('p', { className: 'text-xs text-muted-foreground mb-3' }, 'A speech bubble is now live on the map for 24 hours.'),
            h(Button, { variant: 'outline', size: 'sm', onClick: () => { setSent(false); setText(''); setTarget(''); } }, 'Send another'))
        : h(F, null,
            h('select', { value: target, onChange: (e) => setTarget(e.target.value), className: window.UI.inputCls + ' mb-2 appearance-none' },
              h('option', { value: '' }, 'Select event / place…'),
              myEvents.map((e) => h('option', { key: e.id, value: e.id }, '🗓  ' + e.title)),
              myPlaces.map((p) => h('option', { key: p.id, value: p.id }, '📍  ' + p.name))),
            h('textarea', { value: text, onChange: (e) => setText(e.target.value), rows: 3, placeholder: 'Write your broadcast… (shows as a speech bubble above your map pin for 24h)', className: window.UI.inputCls + ' resize-none mb-3' }),
            h(Button, { variant: 'primary', className: 'w-full', disabled: !text || !target, icon: 'Send', onClick: send }, 'Send Broadcast')));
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

  // ── Profile tab — the missing "edit later" surface. Every field here is
  // already accepted and validated by POST /api/contributor/profile; that
  // route just had no UI calling it after the one-time onboarding wizard.
  function ProfileTab({ contributor, onSave, mode = 'owner' }) {
    const { toast } = window.useApp();
    const locked = mode === 'viewer';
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
        h('div', { className: 'flex gap-4 items-start' },
          h('div', { className: 'w-24 shrink-0' }, h(Field, { label: 'Logo' }, locked
            ? h(Avatar, { src: f.profilePhoto, name: contributor.name, size: 72, rounded: 'xl' })
            : h(MediaPicker, { value: f.profilePhoto, onChange: (v) => up('profilePhoto', v), aspect: '1/1', label: 'logo', scope: 'event-cover' }))),
          h('div', { className: 'flex-1 space-y-1' },
            h(Field, { label: 'Bio' }, h(Textarea, { value: f.bio, rows: 3, readOnly: locked, onChange: (e) => up('bio', e.target.value), placeholder: 'Tell citizens who you are…' })))),
        mode === 'owner' && h(Field, { label: 'Cover photos', hint: 'Shown at the top of your public listing and on ' + W.term('discovery') + ' cards.' },
          h(CoverPhotoManager, { photos: contributor.coverPhotos })),
        mode === 'editor' && h(Field, { label: 'Category', hint: 'Shown on the public listing.' },
          h(Input, { value: f.category, onChange: (e) => up('category', e.target.value), placeholder: 'e.g. Church' })),
        h('div', { className: 'grid grid-cols-1 sm:grid-cols-2 gap-3' },
          h(Field, { label: 'Website' }, h(Input, { value: f.website, readOnly: locked, onChange: (e) => up('website', e.target.value), placeholder: 'yourministry.org' })),
          h(Field, { label: 'Public contact email', hint: 'Shown to ' + W.term('user', 'many').toLocaleLowerCase('en') + ' — different from your sign-in email.' }, h(Input, { type: 'email', value: f.contactEmail, readOnly: locked, onChange: (e) => up('contactEmail', e.target.value), placeholder: 'hello@yourministry.org' }))),
        h('div', { className: 'grid grid-cols-1 sm:grid-cols-2 gap-3' },
          !f.noFixedLocation && h(Field, { label: 'Physical address' }, h(Input, { value: f.location, readOnly: locked, onChange: (e) => up('location', e.target.value), placeholder: 'Street, suburb, city' }))),
        h(Toggle, {
          checked: f.noFixedLocation, onChange: locked ? () => {} : setNoFixedLocation,
          label: "No fixed physical location",
          desc: "We're online, mobile, or serve without a permanent office — no map pin.",
        }),
        h(Toggle, {
          checked: f.openToCollaborate,
          onChange: locked ? () => {} : (v) => up('openToCollaborate', v),
          disabled: locked,
          label: window.MapV2Strings.sheet.collaborate,
          desc: window.MapV2Strings.sheet.collaborateHint,
        }),
        // #259: a Contributor with no fixed location says where they serve; it saves on its own button (owner or editor, never a viewer)
        !locked && window.CCServing.offersPicker(f) && window.CCServing.isUuid(contributor.id)
          && h(window.ServingAreas.Editor, { contributorId: contributor.id, authedFetch: window.authedFetch, toast }),
        // Driven by window.DATA.SOCIAL_PLATFORMS so this form, the apply
        // wizard, the create-listing form and the public chips can never again
        // disagree about which channels exist. Each field takes a handle OR a
        // link — the server accepts both now, so typing "@ourchurch" into a
        // "…_url" column no longer 400s and takes the whole save with it.
        h(Field, { label: 'Social media', hint: 'A link or just the handle — either works. Shown publicly on your listing.' },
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
        !locked && h(Field, { label: 'Gallery', hint: 'Shown on your public listing.' }, h(GalleryEditor, { value: f.gallery, onChange: (v) => up('gallery', v), max: 6 })),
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

  function DashboardPage() {
    const app = window.useApp();
    const {
      activeContributor, activeContributorId, ownEvents, ownPlaces, conversations, volunteerApps, contributorDash, openCreate, go,
      setEventStatus, setPlaceStatus, updateContributorProfile, newsPosts, createNewsPost, updateNewsPost, deleteNewsPost,
      realUser, toast,
    } = app;
    // The tab is part of the address (/dashboard/events), so a refresh keeps it and a
    // link can point at it. Replaced rather than pushed: the tabs are views of ONE
    // screen, so Back should leave the Dashboard, not step through every tab.
    const tab = window.CC_ROUTES.DASHBOARD_TABS.indexOf(app.nav.params.tab) !== -1 ? app.nav.params.tab : 'overview';
    const setTab = (t) => go('dashboard', t === 'overview' ? {} : { tab: t }, { replace: true, keepScroll: true });
    // Listing automation (automation.jsx): consent level, sources and the suggestions inbox.
    const auto = window.useAutomation(app);
    // What visitors shared about this Contributor's places and waits for a yes (place-posts.jsx, migration 223).
    const visitorPosts = window.CCPlacePosts.useWaiting(activeContributorId);
    const toDecide = auto.pending.length + visitorPosts.waiting.length;
    const [tool, setTool] = useState(null); // null | 'volunteer' | 'analytics'
    const [bcTarget, setBcTarget] = useState('');
    const [newsComposing, setNewsComposing] = useState(false);
    const [newsEditing, setNewsEditing] = useState(null);
    // Every status: a cancelled event or place stays listed here, with Restore, and
    // survives a reload (the public lists, and the map, carry published rows only).
    const myEvents = ownEvents;
    const myPlaces = ownPlaces;
    // The stat cards count what is live. A cancelled row is still listed below but
    // is no longer one of your events on the map, so it must not inflate the numbers.
    const isLive = (r) => (r.status || 'published') === 'published';
    const liveEvents = myEvents.filter(isLive);
    const livePlaces = myPlaces.filter(isLive);
    const myNews = newsPosts.filter((n) => n.contributorId === activeContributorId).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const listingRole = app.listingRole || 'owner';
    const canEdit = listingRole === 'owner' || listingRole === 'editor';
    const isOwnerUi = listingRole === 'owner';
    const dashTabs = ['overview', 'events', 'news', { value: 'suggestions', label: 'suggestions' + (toDecide ? ' (' + toDecide + ')' : '') }, 'profile'];
    if (isOwnerUi) {
      const inboxBadge = (conversations || []).reduce((n, c) => n + (c.unread || 0), 0)
        + ((volunteerApps || []).filter((v) => v.status === 'pending').length)
        + (auto.pending.length || 0);
      dashTabs.push({ value: 'messages', label: 'inbox' + (inboxBadge ? ' (' + inboxBadge + ')' : '') });
    }
    dashTabs.push('tools');
    const renderEventCard = (ev) => h(EventManageCard, {
      key: ev.id, ev, canEdit, isOwner: isOwnerUi, onView: () => go('event', { id: ev.id }), onEdit: () => openCreate('event', ev),
      onBroadcast: () => { setBcTarget(ev.id); setTab('tools'); },
      onToggleStatus: () => setEventStatus(ev.id, ev.status === 'cancelled' ? 'published' : 'cancelled'),
    });
    const totalConnects = liveEvents.reduce((a, e) => a + e.connectCount, 0);
    const totalConsider = liveEvents.reduce((a, e) => a + e.considerCount, 0);
    // Real-mode signals (null/undefined in demo → the mock placeholders show).
    const dash = contributorDash;
    const realWeek = dash && dash.week ? buildWeek(dash.week) : null;
    const realActivity = dash ? (dash.recentActivity || []).map(activityRow) : null;
    const followerCount = dash && dash.stats ? dash.stats.total_followers : activeContributor.followerCount;

    return h('div', { className: 'flex-1 flex flex-col overflow-hidden bg-background', 'data-screen': 'dashboard' },
      h('div', { className: 'px-4 sm:px-5 pt-5 pb-4 border-b border-border glass-strong shrink-0' },
        h('div', { className: 'flex items-center justify-between' },
          h('div', { className: 'flex items-center gap-3' },
            h(Avatar, { src: activeContributor.profilePhoto, name: activeContributor.name, size: 40, rounded: 'xl', ring: 'rgba(242,189,34,0.4)', fit: logoFit(activeContributor.kind) }),
            h('div', null,
              h('h2', { className: 'text-foreground leading-none text-xl' }, 'Dashboard'),
              h('p', { className: 'text-xs text-muted-foreground mt-0.5' }, activeContributor.name),
              listingRole === 'editor' && h('span', { className: 'inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-accent text-gold-dark' }, 'Editor'),
              listingRole === 'viewer' && h('span', { className: 'inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-muted text-muted-foreground' }, 'Viewer'),
              (app.teamListings || []).length > 0 && h('select', {
                'aria-label': 'Listing to manage',
                value: listingRole === 'owner' ? '' : activeContributorId,
                onChange: (e) => app.pickTeamListing && app.pickTeamListing(e.target.value || null),
                className: 'mt-1 max-w-[14rem] text-[11px] bg-transparent text-muted-foreground',
              },
                app.role === 'contributor' && h('option', { value: '' }, 'My listing'),
                (app.teamListings || []).map((t) => h('option', { key: t.id, value: t.id }, ((t.contributor && t.contributor.name) || 'Listing') + (t.role === 'viewer' ? ' (view)' : '')))))),
          h('div', { className: 'flex items-center gap-2' },
            h('button', { onClick: () => go('settings'), className: 'w-9 h-9 rounded-xl border border-border flex items-center justify-center text-muted-foreground hover:text-foreground' }, h(Icon, { name: 'Settings', size: 16 }))))),

      h('div', { id: 'main-scroll', className: 'flex-1 overflow-y-auto pb-28 md:pb-8' },
        h('div', { className: 'px-4 sm:px-5 py-4 grid grid-cols-4 gap-2' },
          h(StatCard, { label: 'Connected', value: totalConnects, color: '#836100' }),
          h(StatCard, { label: 'Considering', value: totalConsider, color: '#7C3AED' }),
          h(StatCard, { label: 'Events', value: liveEvents.length, color: '#16A34A' }),
          h(StatCard, { label: 'Places', value: livePlaces.length, color: '#2563EB' })),

        h('div', { className: 'px-4 sm:px-5 mb-4' }, h(Segmented, { options: dashTabs, value: tab, onChange: setTab })),

        h('div', { className: 'px-4 sm:px-5' },
          tab === 'overview' && h('div', { className: 'space-y-4 fade-in' },
            h(window.CCPlacePosts.WaitingLine, { count: visitorPosts.waiting.length, onOpen: () => setTab('suggestions') }),
            h('div', { className: 'bg-card rounded-2xl p-4 border border-border' },
              h('div', { className: 'flex items-center justify-between mb-1' },
                h('p', { className: 'text-sm font-bold text-foreground' }, "This Week's Activity")),
              h('div', { className: 'flex items-center gap-4 mb-2 text-[10px] text-muted-foreground' },
                h('span', { className: 'flex items-center gap-1' }, h('span', { className: 'w-2.5 h-2.5 rounded bg-gold' }), 'Connects'),
                h('span', { className: 'flex items-center gap-1' }, h('span', { className: 'w-2.5 h-2.5 rounded bg-gold-light' }), 'Views')),
              h(BarChart, { week: realWeek })),
            h('div', { className: 'bg-card rounded-2xl border border-border overflow-hidden' },
              h('div', { className: 'px-4 py-3 border-b border-border' }, h('p', { className: 'text-sm font-bold text-foreground' }, 'Recent Activity')),
              (realActivity && realActivity.length)
                ? realActivity.map((r, i) => h('div', { key: i, className: 'flex items-start gap-3 px-4 py-3 border-b border-border/50 last:border-b-0' },
                    h('div', { className: 'w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5', style: { background: r.color + '20', color: r.color } }, h(Icon, { name: r.icon, size: 13 })),
                    h('div', { className: 'flex-1 min-w-0' }, h('p', { className: 'text-xs text-foreground leading-snug capitalize' }, r.text), h('p', { className: 'text-[10px] text-muted-foreground mt-0.5' }, r.time))))
                : h('p', { className: 'px-4 py-6 text-xs text-muted-foreground text-center' }, 'No activity yet — it shows here as citizens connect with your work.')),
            h('button', { onClick: () => go('profile', { id: activeContributorId }), className: 'w-full flex items-center gap-3 p-4 bg-gradient-to-r from-[#FBF1CC] to-[#FCDD6C]/30 rounded-2xl border border-gold/30 hover:border-gold/60 transition-all' },
              h('div', { className: 'flex-1 text-left' },
                h('p', { className: 'text-sm font-bold text-gold-dark' }, 'View Public Profile'),
                h('p', { className: 'text-xs text-gold-dark/70' }, (followerCount || 0).toLocaleString() + ' followers' + (activeContributor.dominantNiche ? ' · ' + activeContributor.dominantNiche : ''))),
              h(Icon, { name: 'ChevronRight', size: 16, className: 'text-gold' }))),

          tab === 'events' && h('div', { className: 'space-y-4 fade-in' },
            canEdit && h('div', { className: 'grid grid-cols-2 gap-2' },
              h(Button, { variant: 'primary', icon: 'CalendarPlus', onClick: () => openCreate('event') }, 'Create Event'),
              h(Button, { variant: 'outline', icon: 'MapPin', onClick: () => openCreate('place') }, 'Add Place')),
            myEvents.length === 0 && h(Empty, { icon: 'Calendar', title: 'No events yet', sub: 'Create your first event to appear on the map.' }),
            // Upcoming first; finished events stay here (the organiser's record)
            // under their own heading — they just no longer sit on the public map.
            myEvents.filter((ev) => !window.DATA.isPastEvent(ev)).map(renderEventCard),
            myEvents.some((ev) => window.DATA.isPastEvent(ev)) && h(F, null,
              h('p', { className: 'text-xs font-bold text-muted-foreground uppercase tracking-widest pt-2' }, 'Past events'),
              myEvents.filter((ev) => window.DATA.isPastEvent(ev)).map(renderEventCard)),
            myPlaces.length > 0 && h(F, null,
              h('p', { className: 'text-xs font-bold text-muted-foreground uppercase tracking-widest pt-2' }, 'Your Places'),
              myPlaces.map((p) => h(PlaceManageRow, {
                key: p.id, p, canEdit, onView: () => go('place', { id: p.id }), onEdit: () => openCreate('place', p),
                onToggleStatus: () => setPlaceStatus(p.id, p.status === 'cancelled' ? 'published' : 'cancelled'),
              })))),

          tab === 'news' && h('div', { className: 'space-y-3 fade-in' },
            // P2-05 Moments: only the Contributor themselves posts a note (an admin viewing on their behalf does not: the
            // database requires the note to be posted AS the signed-in person). Dropping the sheet's cached copy of this
            // Contributor's page lets the new note show on the map at once.
            !newsComposing && window.MomentsBox && realUser && realUser.id === activeContributorId && h(window.MomentsBox, {
              sb: window.CC_SUPABASE, me: realUser.id, toast,
              onChanged: () => { if (window.MapV2Sheet && window.MapV2Sheet.forgetDetail && activeContributor.slug) window.MapV2Sheet.forgetDetail(activeContributor.slug); },
            }),
            newsComposing
              ? h(NewsPostForm, {
                  initial: newsEditing,
                  editing: !!newsEditing,
                  listings: {
                    places: (ownPlaces || []).map((p) => ({ id: p.id, name: p.name })),
                    events: (ownEvents || []).filter((e) => e.status !== 'cancelled').map((e) => ({ id: e.id, title: e.title })),
                  },
                  onCancel: () => { setNewsComposing(false); setNewsEditing(null); },
                  onSave: (form, cb) => {
                    const done = (ok) => { cb(ok); if (ok) { setNewsComposing(false); setNewsEditing(null); if (window.MapV2Sheet && window.MapV2Sheet.forgetDetail && activeContributor.slug) window.MapV2Sheet.forgetDetail(activeContributor.slug); } };
                    if (newsEditing) updateNewsPost(newsEditing.id, form, done); else createNewsPost(form, done);
                  },
                })
              : canEdit && h(Button, { variant: 'primary', icon: 'PenSquare', className: 'w-full', onClick: () => { setNewsEditing(null); setNewsComposing(true); } }, '+ New post'),
            !newsComposing && myNews.length === 0 && h(Empty, { icon: 'Newspaper', title: 'No news posts yet', sub: 'Share updates, projects and stories on your public listing.' }),
            !newsComposing && myNews.map((post) => h(NewsPostRow, {
              key: post.id, post, canEdit,
              onEdit: () => { setNewsEditing(post); setNewsComposing(true); },
              onDelete: () => deleteNewsPost(post.id),
            }))),

          tab === 'suggestions' && h(window.CCPlacePosts.Approvals, { posts: visitorPosts, canEdit }),
          tab === 'suggestions' && visitorPosts.waiting.length + visitorPosts.showing.length > 0 && h('h3', { className: 'text-foreground text-base mb-2' }, 'Suggested updates'),
          tab === 'suggestions' && h(window.SuggestionsTab, { auto, onOpenSettings: () => setTab('profile'), onViewEvent: (id) => go('event', { id }) }),

          tab === 'profile' && h('div', { className: 'space-y-4' },
            h(ProfileTab, { contributor: activeContributor, mode: listingRole, onSave: (fields, cb) => updateContributorProfile(fields, cb) }),
            activeContributor.slug && h(window.ConnectedAccountsCard, {
              slug: activeContributor.slug, auto,
              onChanged: () => { if (window.MapV2Sheet && window.MapV2Sheet.forgetDetail) window.MapV2Sheet.forgetDetail(activeContributor.slug); },
            }),
            window.AboutSections && h(window.AboutSections.Card, { key: 'about', contributorId: activeContributorId, places: app.ownPlaces, canEdit }),
            listingRole !== 'viewer' && h(window.AutomaticUpdatesCard, { auto })),

          isOwnerUi && tab === 'messages' && (window.InboxTab
            ? h(window.InboxTab, {
              auto,
              onOpenSuggestions: () => setTab('suggestions'),
              onOpenVolunteers: () => { setTool('volunteer'); setTab('tools'); },
            })
            : h('div', { className: 'space-y-3 fade-in' },
              h('p', { className: 'text-xs font-bold text-muted-foreground uppercase tracking-widest mb-1' }, 'Recent Conversations'),
              conversations.slice(0, 3).map((c) => h('button', { key: c.id, onClick: () => go('messages', { convId: c.id }), className: 'w-full flex items-center gap-3 p-3 bg-card rounded-2xl border border-border hover:border-gold/40 transition-all text-left' },
                h('div', { className: 'relative' }, h(Avatar, { src: c.participantPhoto, name: c.participantName, size: 40, rounded: 'xl' }), c.unread > 0 && h('span', { className: 'absolute -top-1 -right-1 w-4 h-4 bg-gold text-white text-[8px] font-bold rounded-full flex items-center justify-center' }, c.unread)),
                h('div', { className: 'flex-1 min-w-0' }, h('p', { className: 'text-sm font-bold text-foreground truncate' }, c.participantName), h('p', { className: 'text-xs text-muted-foreground truncate' }, c.lastMessage)),
                h('span', { className: 'text-[10px] text-muted-foreground shrink-0' }, c.lastTime))),
              h(Button, { variant: 'outline', className: 'w-full', onClick: () => go('messages') }, 'View All Messages'))),

          tab === 'tools' && (tool
            ? h('div', { className: 'space-y-4 fade-in' },
                h('button', { onClick: () => setTool(null), className: 'flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground transition-colors' },
                  h(Icon, { name: 'ArrowLeft', size: 14 }), 'Back to tools'),
                h('div', { className: 'flex items-center gap-2.5' },
                  h('div', { className: 'w-9 h-9 rounded-xl flex items-center justify-center shrink-0', style: tool === 'volunteer' ? { background: '#16A34A18', color: '#16A34A' } : { background: '#7C3AED18', color: '#7C3AED' } },
                    h(Icon, { name: tool === 'volunteer' ? 'HandHeart' : 'TrendingUp', size: 17 })),
                  h('div', null,
                    h('p', { className: 'text-base font-bold text-foreground leading-tight' }, tool === 'volunteer' ? 'Volunteer Manager' : 'Analytics'),
                    h('p', { className: 'text-[11px] text-muted-foreground' }, tool === 'volunteer' ? 'Review applicants & build your team' : 'Reach, engagement & growth'))),
                tool === 'volunteer' ? h(window.VolunteerManager, null) : h(window.AnalyticsPanel, null))
            : h('div', { className: 'space-y-4 fade-in' },
                isOwnerUi && h(BroadcastTool, { myEvents, myPlaces, preselect: bcTarget }),
                [canEdit && ['Create Event', 'CalendarPlus', '#836100', 'Post a new event on the map', () => openCreate('event')],
                 canEdit && ['Add Place', 'MapPin', '#2563EB', 'Register a venue or community space', () => openCreate('place')],
                 isOwnerUi && ['Volunteer Manager', 'HandHeart', '#16A34A', 'Review volunteer applications', () => setTool('volunteer')],
                 ['Analytics', 'TrendingUp', '#7C3AED', 'Detailed insights and reach data', () => setTool('analytics')]]
                  .filter(Boolean)
                  .map(([l, ic, c, d, fn]) => h('button', { key: l, onClick: fn || (() => app.toast('Coming soon')), className: 'w-full flex items-center gap-3 p-4 bg-card rounded-2xl border border-border hover:border-gold/40 transition-all text-left' },
                    h('div', { className: 'w-10 h-10 rounded-xl flex items-center justify-center shrink-0', style: { background: c + '18', color: c } }, h(Icon, { name: ic, size: 18 })),
                    h('div', null, h('p', { className: 'text-sm font-bold text-foreground' }, l), h('p', { className: 'text-xs text-muted-foreground' }, d)),
                    h(Icon, { name: 'ChevronRight', size: 15, className: 'text-muted-foreground ml-auto' }))))))));
  }

  window.DashboardPage = DashboardPage;
})();
