// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Post composer (migration 219)
//  ------------------------------------------------------------------
//  Owner-only: title, story, up to 10 photos with alt text, optional
//  "Also show as a Moment today". Photos upload after the news_posts row
//  exists (profile-post scope needs the post id). Public: window.PostsComposer.
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const { useState, useRef } = React;
  const MAX_PHOTOS = 10;
  const ACCEPT = 'image/jpeg,image/png,image/webp';

  /**
   * props:
   *   initial   optional { title, body, date, asMoment }
   *   listings  optional { places:[{id,name}], events:[{id,title}] } for Moment "about" (mig 220)
   *   onSave(form, done)  form: { title, body, date, photos:[{file,alt,preview}], asMoment, aboutPlaceId?, aboutEventId? }
   *   onCancel()
   *   editing   when true, hides the Moment toggle (Moments are immutable / insert-only)
   */
  function Form({ initial, listings, onSave, onCancel, editing }) {
    const { Field, Input, Textarea, Button, Toggle } = window.UI;
    const Icon = window.Icon;
    // what is written and not published yet stays when the form closes (store.jsx); Cancel and Publish let it go
    const about = initial && initial.id ? initial.id : 'new';
    const [f, setF, forgetForm] = window.useKept('post:' + about, () => ({
      title: (initial && initial.title) || '',
      body: (initial && initial.body) || '',
      date: (initial && initial.date) || new Date().toISOString().slice(0, 10),
      asMoment: false,
      aboutKey: '', // '' | 'place:<id>' | 'event:<id>'
    }));
    const [photos, setPhotos, forgetPhotos] = window.useKept('post-photos:' + about, []); // { id, file, alt, preview }
    const [saving, setSaving] = useState(false);
    const [err, setErr] = useState('');
    const fileRef = useRef(null);
    const up = (k, v) => setF((s) => ({ ...s, [k]: v }));
    const canSave = f.title.trim() && f.body.trim() && !saving;
    const placeOpts = (listings && Array.isArray(listings.places) ? listings.places : []).filter((p) => p && p.id);
    const eventOpts = (listings && Array.isArray(listings.events) ? listings.events : []).filter((e) => e && e.id);
    const hasAboutOpts = placeOpts.length > 0 || eventOpts.length > 0;

    const addFiles = (list) => {
      const incoming = Array.from(list || []).filter((file) => ACCEPT.split(',').indexOf(file.type) !== -1);
      if (!incoming.length) { setErr('Use JPEG, PNG, or WebP.'); return; }
      setErr('');
      setPhotos((prev) => {
        const room = MAX_PHOTOS - prev.length;
        const next = incoming.slice(0, room).map((file, i) => ({
          id: 'p' + Date.now() + '-' + i,
          file,
          alt: '',
          preview: URL.createObjectURL(file),
        }));
        return prev.concat(next).slice(0, MAX_PHOTOS);
      });
    };

    const setAlt = (id, alt) => setPhotos((prev) => prev.map((p) => (p.id === id ? Object.assign({}, p, { alt: String(alt || '').slice(0, 300) }) : p)));
    const remove = (id) => setPhotos((prev) => {
      const gone = prev.find((p) => p.id === id);
      if (gone && gone.preview) try { URL.revokeObjectURL(gone.preview); } catch (e) { /* */ }
      return prev.filter((p) => p.id !== id);
    });
    const move = (id, dir) => setPhotos((prev) => {
      const i = prev.findIndex((p) => p.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const copy = prev.slice();
      const t = copy[i]; copy[i] = copy[j]; copy[j] = t;
      return copy;
    });

    const forget = () => { forgetForm(); forgetPhotos(); };

    const save = () => {
      if (!canSave) return;
      const missingAlt = photos.some((p) => !String(p.alt || '').trim());
      if (photos.length && missingAlt) { setErr('Add a short description for each photo.'); return; }
      setSaving(true);
      setErr('');
      let aboutPlaceId = null;
      let aboutEventId = null;
      if (!editing && f.asMoment && f.aboutKey) {
        if (f.aboutKey.indexOf('place:') === 0) aboutPlaceId = f.aboutKey.slice(6) || null;
        else if (f.aboutKey.indexOf('event:') === 0) aboutEventId = f.aboutKey.slice(6) || null;
      }
      onSave({
        title: f.title.trim(),
        body: f.body.trim(),
        date: f.date,
        photos: photos.map((p) => ({ file: p.file, alt: String(p.alt || '').trim(), preview: p.preview })),
        asMoment: !editing && !!f.asMoment,
        aboutPlaceId,
        aboutEventId,
      }, (ok) => {
        setSaving(false);
        if (ok) forget();
        if (!ok) setErr('Could not publish. Please try again.');
      });
    };

    return h('div', { 'data-posts-composer': '', className: 'bg-card rounded-2xl border border-border p-4 space-y-3 fade-in' },
      h(Field, { label: 'Title', required: true },
        h(Input, { value: f.title, onChange: (e) => up('title', e.target.value), maxLength: 200, placeholder: 'e.g. Our new outreach van is here!', 'aria-label': 'Post title' })),
      h(Field, { label: 'Date', hint: 'Backdate a story or set it for later — this is what the feed sorts by.' },
        h('input', { type: 'date', value: f.date, onChange: (e) => up('date', e.target.value), className: window.UI.inputCls })),
      h(Field, { label: 'Story', required: true },
        h(Textarea, { value: f.body, rows: 4, onChange: (e) => up('body', e.target.value), maxLength: 5000, placeholder: 'Share an update, a story, or what you’ve been up to…', 'aria-label': 'Post body' })),
      h('div', { className: 'space-y-2' },
        h('div', { className: 'flex items-center justify-between gap-2' },
          h('p', { className: 'text-xs font-bold text-foreground' }, 'Photos (optional)'),
          h('p', { className: 'text-xs text-muted-foreground' }, photos.length + ' / ' + MAX_PHOTOS)),
        h('input', {
          ref: fileRef, type: 'file', accept: ACCEPT, multiple: true, className: 'hidden',
          onChange: (e) => { addFiles(e.target.files); e.target.value = ''; },
        }),
        photos.length < MAX_PHOTOS && h(Button, {
          type: 'button', variant: 'outline', className: 'w-full', icon: 'ImagePlus',
          onClick: () => fileRef.current && fileRef.current.click(),
        }, 'Add photos'),
        photos.length > 0 && h('ul', { className: 'space-y-2', role: 'list' }, photos.map((p, i) =>
          h('li', { key: p.id, className: 'flex gap-2 items-start border border-border rounded-xl p-2' },
            h('img', { src: p.preview, alt: '', className: 'w-16 h-16 object-cover rounded-lg shrink-0' }),
            h('div', { className: 'flex-1 min-w-0 space-y-1' },
              h(Input, {
                value: p.alt, onChange: (e) => setAlt(p.id, e.target.value), maxLength: 300,
                placeholder: 'Describe this photo (required)', 'aria-label': 'Photo description ' + (i + 1),
              }),
              h('div', { className: 'flex gap-1' },
                h('button', { type: 'button', className: 'text-xs font-bold px-2 py-1 rounded-lg border border-border', disabled: i === 0, onClick: () => move(p.id, -1) }, 'Up'),
                h('button', { type: 'button', className: 'text-xs font-bold px-2 py-1 rounded-lg border border-border', disabled: i === photos.length - 1, onClick: () => move(p.id, 1) }, 'Down'),
                h('button', { type: 'button', className: 'text-xs font-bold px-2 py-1 rounded-lg border border-border text-destructive', onClick: () => remove(p.id) }, 'Remove'))))))),
      !editing && h(Toggle, {
        checked: !!f.asMoment,
        onChange: (v) => { up('asMoment', v); if (!v) up('aboutKey', ''); },
        label: 'Also show as a Moment today',
        desc: 'Clears itself after a day. By default your avatar shows a quiet unread ring; you can narrow it to one place or event.',
      }),
      !editing && f.asMoment && hasAboutOpts && h(Field, {
        label: 'About (optional)',
        hint: 'Narrow the unread ring to one of your places or events on the map.',
      },
        h('select', {
          className: window.UI.inputCls,
          value: f.aboutKey,
          'aria-label': 'Moment about place or event',
          'data-posts-about': '',
          onChange: (e) => up('aboutKey', e.target.value),
        },
          h('option', { value: '' }, 'My avatar (default)'),
          placeOpts.length ? h('optgroup', { label: 'Places' },
            placeOpts.map((p) => h('option', { key: 'p-' + p.id, value: 'place:' + p.id }, p.name || 'Place'))) : null,
          eventOpts.length ? h('optgroup', { label: 'Events' },
            eventOpts.map((e) => h('option', { key: 'e-' + e.id, value: 'event:' + e.id }, e.title || 'Event'))) : null)),
      err && h('p', { role: 'alert', className: 'text-xs text-destructive font-semibold flex items-center gap-1' },
        Icon ? h(Icon, { name: 'AlertCircle', size: 12 }) : null, err),
      h('div', { className: 'flex gap-2' },
        h(Button, { variant: 'outline', className: 'flex-1', onClick: () => { forget(); onCancel(); }, disabled: saving }, 'Cancel'),
        h(Button, { variant: 'gold', className: 'flex-1', disabled: !canSave, icon: 'Check', onClick: save, 'data-posts-publish': '' },
          saving ? 'Publishing…' : (editing ? 'Save' : 'Publish'))));
  }

  window.PostsComposer = { Form, MAX_PHOTOS };
})();
