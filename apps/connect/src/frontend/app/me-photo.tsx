// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — a profile picture: what a press on it opens, and the way a new one comes in (founder, 2026-12-27)
//  ------------------------------------------------------------------
//  FaceSheet    "Moment or picture?" when a Moment is up, else the picture by itself. The same on Me and on everybody's page
//  usePhoto     choose a file, put it in place in the frame it will have (MePlace, me-edit.tsx), then save. Nothing is sent before Save
//  Over         puts a sheet over a screen that has none of its own (a public page, the portal), in Me's look
//
//  Words: MapV2Strings.me.face. Styles: assets/connect-shell.css, "a profile picture". Public surface: window.MePhoto.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect, useRef } = React;

interface Moment { id: string; body: string; created_at: string; image_url?: string | null }
/** cover: the wide picture on top. face: it fills its frame. logo: all of it may be seen, with room around it. */
type Shape = 'cover' | 'face' | 'logo';

const T = () => window.MapV2Strings.me.face;
const Glyph = ({ name, size }: { name: string; size: number }) => h(window.Icon, { name, size });

// outside the app's own root, which the portal's dialogs put out of reach; data-overlay leaves Escape to it (portal-kit.tsx)
function Over({ children }: { children?: React.ReactNode }) {
  const wide = window.ConnectChrome ? window.ConnectChrome.useWide() : false;
  return ReactDOM.createPortal(h('div', { className: 'me-on-page connect-shell connect-placed ' + (wide ? 'desktop-review' : 'phone-review'), 'data-overlay': '' }, h('div', { className: 'connect-frame' }, children)), document.body);
}

/**
 * `moments`: what is up right now. `onMoment`: their own, opened with everything that can be done with it. `onChange`: only for whoever may change the picture.
 * `onSeen`: the Moment was looked at. `square`: an organisation's logo.
 */
function FaceSheet({ name, photo, square, tone, moments, ownerId, onMoment, onChange, onSeen, onBack }: { name: string; photo: string; square?: boolean; tone?: string; moments: Moment[]; ownerId: string; onMoment?: (m: Moment) => void; onChange?: () => void; onSeen?: () => void; onBack: () => void }) {
  const W = T();
  const src = window.UI.safeUrl(photo);
  const both = moments.length > 0 && !!(src || onChange);
  const [view, setView] = useState<'ask' | 'moment' | 'photo'>(both ? 'ask' : moments.length ? 'moment' : 'photo');
  useEffect(() => { if (view === 'moment' && onSeen) onSeen(); }, [view]);   // eslint-disable-line react-hooks/exhaustive-deps
  const inner = both && view !== 'ask';
  const panel = { title: view === 'moment' ? W.moment : name, small: true, tone, inner, onBack: inner ? () => setView('ask') : onBack };
  const face = (ringed: boolean) => h('span', { className: 'me-ringed', 'data-off': ringed ? undefined : '', 'data-square': square ? '' : undefined }, h(window.MeIdentity.Pic, { photo, name, size: 46, colour: tone }));
  const choice = (id: string, pic: React.ReactNode, title: string, sub: string, onClick: () => void) => h('button', { key: id, type: 'button', 'data-face-do': id, onClick },
    pic, h('span', null, h('b', null, title), h('small', null, sub)), h(Glyph, { name: 'ChevronRight', size: 18 }));
  if (view === 'ask') {
    // their own opens one by one, with its own options; somebody else's are read together
    const list = onMoment ? moments : moments.slice(0, 1);
    return h(window.MePerson.Panel, Object.assign({ key: 'ask' }, panel), h('div', { className: 'me-note-acts', 'data-face': 'ask' },
      list.map((m, i) => choice(i ? 'moment-' + m.id : 'moment', face(true), W.moment, m.body, () => (onMoment ? onMoment(m) : setView('moment')))),
      choice('photo', face(false), W.picture, onChange ? (src ? W.seeOrChange : W.add) : W.see, () => { if (src) setView('photo'); else if (onChange) onChange(); })));
  }
  if (view === 'moment') {
    return h(window.MePerson.Panel, Object.assign({ key: 'moment' }, panel), h('div', { className: 'me-moments', 'data-face': 'moment' }, h(window.MapV2Sheet.Moments, { moments, ownerId, now: Date.now() })));
  }
  return h(window.MePerson.Panel, Object.assign({ key: 'photo' }, panel),
    h('div', { className: 'me-photo-big', 'data-square': square ? '' : undefined, 'data-face': 'photo' }, h('img', { src, alt: W.of(name) })),
    onChange ? h('button', { type: 'button', className: 'me-spot-do', 'data-lead': '', 'data-face-do': 'change', onClick: onChange }, W.change) : null);
}

/**
 * `save` sends the file and says whether it was kept (it may throw: its words are shown). The placing stays open until it was.
 * `picker` is the file input and always has to be on the page; `sheet` is drawn while a picture is being put in place.
 */
function usePhoto({ shape, square, name, face, tone, frame, save, toast }: { shape: Shape; square?: boolean; name?: string; face?: string; tone?: string; frame?: () => Element | null; save: (file: File) => Promise<boolean>; toast: (words: string, tone?: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const keep = async (ready: File): Promise<void> => {
    setBusy(true);
    let kept = false;
    try { kept = await save(ready); } catch (e) { toast((e instanceof Error && e.message) || T().failed, 'red'); }
    if (!here.current) return;
    setBusy(false);
    if (kept) setFile(null);
  };
  const chosen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!picked) return;
    if (picked.type === 'image/gif') keep(picked);      // it would stop moving once it is cut
    else setFile(picked);
  };
  const box = frame && file ? frame() : null;
  const size = box ? box.getBoundingClientRect() : null;
  return {
    busy,
    open: () => {
      if (busy || !input.current) return;
      window.CCLater.load().catch(() => {});        // what puts it in place is here by the time a picture is chosen
      input.current.click();
    },
    picker: h('input', { ref: input, type: 'file', accept: 'image/*', hidden: true, 'data-photo-pick': shape, 'aria-hidden': 'true', tabIndex: -1, onChange: chosen }),
    sheet: file ? h(window.CCLater.Page, { name: 'MePlace', over: true, props: {
      file, shape, square, name, face, tone, busy, ratio: size && size.height ? size.width / size.height : 0, onSave: keep, onBack: () => { if (!busy) setFile(null); },
      // a kind of picture this browser cannot draw: it goes as it is, and the server says whether it can be kept
      onUnreadable: () => { setFile(null); keep(file); },
    } }) : null,
  };
}

export const MePhoto = { FaceSheet, Over, usePhoto };
window.MePhoto = MePhoto;
