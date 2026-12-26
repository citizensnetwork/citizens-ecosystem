// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Post composer (migration 219)
//  ------------------------------------------------------------------
//  Owner-only: title, story, up to 10 photos with alt text, optional
//  "Also show as a Moment today". Photos upload after the news_posts row
//  exists (profile-post scope needs the post id). Styles: the portal's pieces (assets/map-v2.css, 4p). Public: window.PostsComposer.
// ════════════════════════════════════════════════════════════════════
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
function Form({ initial, listings, onSave, onCancel, editing }: { initial?: any; listings?: any; onSave: Fn; onCancel: Fn; editing?: boolean }) {
  // what is written and not published yet stays when the form closes (store.tsx); Cancel and Publish let it go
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
  const fileRef = useRef<HTMLInputElement | null>(null);
  const id = React.useId();
  const up = (k: string, v: string) => setF((s) => ({ ...s, [k]: v }));
  const canSave = f.title.trim() && f.body.trim() && !saving;
  const placeOpts = (listings && Array.isArray(listings.places) ? listings.places : []).filter((p) => p && p.id);
  const eventOpts = (listings && Array.isArray(listings.events) ? listings.events : []).filter((e) => e && e.id);
  const hasAboutOpts = placeOpts.length > 0 || eventOpts.length > 0;

  const addFiles = (list) => {
    const incoming = Array.from<File>(list || []).filter((file) => ACCEPT.split(',').indexOf(file.type) !== -1);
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
  const move = (id, dir: number) => setPhotos((prev) => {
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

  const field = (label: string, control: React.ReactNode, hint?: string) => h('label', { 'data-mv2': 'portal-field' }, h('span', null, label), control, hint ? h('small', null, hint) : null);
  const step = (label: string, icon: string, off: boolean, onClick: () => void) => h('button', { type: 'button', 'data-mv2': 'portal-round', 'aria-label': label, disabled: off, onClick }, h(window.Icon, { name: icon, size: 18 }));
  return h('div', { 'data-posts-composer': '', 'data-mv2': 'portal-stack' },
    field('Title', h('input', { type: 'text', value: f.title, onChange: (e: React.ChangeEvent<HTMLInputElement>) => up('title', e.target.value), maxLength: 200, placeholder: 'e.g. Our new outreach van is here!', 'aria-label': 'Post title' })),
    field('Story', h('textarea', { value: f.body, rows: 5, onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => up('body', e.target.value), maxLength: 5000, placeholder: 'Share an update, a story, or what you’ve been up to…', 'aria-label': 'Post body' })),
    h('div', { 'data-mv2': 'portal-group', role: 'group', 'aria-label': 'Photos' },
      h('h3', { 'data-mv2': 'cp-h' }, 'Photos, if you like'),
      h('input', {
        ref: fileRef, type: 'file', accept: ACCEPT, multiple: true, hidden: true,
        onChange: (e: React.ChangeEvent<HTMLInputElement>) => { addFiles(e.target.files); e.target.value = ''; },
      }),
      photos.length ? h('ul', { 'data-mv2': 'portal-list', role: 'list' }, photos.map((p, i) =>
        h('li', { key: p.id, 'data-mv2': 'portal-card', 'data-post-photo': '' },
          h('img', { src: p.preview, alt: '' }),
          field('Describe this photo', h('input', { type: 'text', value: p.alt, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setAlt(p.id, e.target.value), maxLength: 300, 'aria-label': 'Photo description ' + (i + 1) }), 'For people who can’t see it. Needed for every photo.'),
          h('div', { 'data-mv2': 'cp-actions' },
            photos.length > 1 ? step('Move photo ' + (i + 1) + ' earlier', 'ChevronUp', i === 0, () => move(p.id, -1)) : null,
            photos.length > 1 ? step('Move photo ' + (i + 1) + ' later', 'ChevronDown', i === photos.length - 1, () => move(p.id, 1)) : null,
            step('Remove photo ' + (i + 1), 'X', false, () => remove(p.id)))))) : null,
      photos.length < MAX_PHOTOS ? h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: () => fileRef.current && fileRef.current.click() }, h(window.Icon, { name: 'ImagePlus', size: 16 }), 'Add photos') : null,
      photos.length ? h('small', null, photos.length + ' of ' + MAX_PHOTOS) : null),
    field('Date', h('input', { type: 'date', value: f.date, onChange: (e: React.ChangeEvent<HTMLInputElement>) => up('date', e.target.value) }), 'Your posts are in this order. An older story can keep its own date.'),
    editing ? null : h('div', { 'data-mv2': 'portal-card' }, h('button', {
      type: 'button', role: 'switch', 'data-mv2': 'portal-toggle', 'aria-checked': f.asMoment ? 'true' : 'false', 'aria-labelledby': id + 'l', 'aria-describedby': id + 'w',
      onClick: () => setF((s) => Object.assign({}, s, { asMoment: !s.asMoment, aboutKey: '' })),
    }, h('span', null, h('b', { id: id + 'l' }, 'Also show as a Moment today'), h('small', { id: id + 'w' }, 'It clears itself after a day.')), h('i', { 'aria-hidden': 'true' }))),
    !editing && f.asMoment && hasAboutOpts ? field('What is it about?',
      h('select', {
        value: f.aboutKey, 'aria-label': 'Moment about place or event', 'data-posts-about': '',
        onChange: (e: React.ChangeEvent<HTMLSelectElement>) => up('aboutKey', e.target.value),
      },
        h('option', { value: '' }, 'All of us'),
        placeOpts.length ? h('optgroup', { label: 'Places' }, placeOpts.map((p) => h('option', { key: 'p-' + p.id, value: 'place:' + p.id }, p.name || 'Place'))) : null,
        eventOpts.length ? h('optgroup', { label: 'Events' }, eventOpts.map((e) => h('option', { key: 'e-' + e.id, value: 'event:' + e.id }, e.title || 'Event'))) : null),
      'The gold ring goes round that one on the map.') : null,
    err ? h('p', { role: 'alert', 'data-mv2': 'portal-error' }, err) : null,
    h('div', { 'data-mv2': 'cp-actions' },
      h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-primary': '', disabled: !canSave, onClick: save, 'data-posts-publish': '' }, saving ? 'Publishing…' : editing ? 'Save' : 'Publish'),
      h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: () => { forget(); onCancel(); }, disabled: saving }, 'Cancel')));
}

export const PostsComposer = { Form, MAX_PHOTOS };
window.PostsComposer = PostsComposer;
