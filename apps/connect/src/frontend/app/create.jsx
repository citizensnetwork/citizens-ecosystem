// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Create Event / Create Place
// ════════════════════════════════════════════════════════════════════
//  V1 SCOPE NOTE (see V1_SCOPE.md at repo root):
//  v1 keeps: title/name, category, one cover photo, address, and — for
//  events — date/time. Sections marked DEFER TO V2 below stay in the
//  code and schema untouched; they're just not required or shown on
//  the v1 single-step form.
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const F = React.Fragment;
  const { useState } = React;
  const { cx, Field, Input, Textarea, Button, Toggle, Segmented, MediaPicker, Stepper, Overlay } = window.UI;
  const Icon = window.Icon;

  // ONE platform table (window.DATA.SOCIAL_PLATFORMS) — this used to be a
  // separate literal that offered three platforms where the Contributor form
  // offered four, so a listing could never carry the same channels its
  // organisation did. Places, meanwhile, had nowhere to store any of them
  // until migration 172; the form collected them and the insert dropped them.

  function CatGrid({ list, value, onChange }) {
    return h('div', { className: 'grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1 -mr-1' },
      list.map((c) => {
        const sel = value === c.id;
        return h('button', { key: c.id, type: 'button', onClick: () => onChange(c.id),
          className: cx('flex items-center gap-2 px-2.5 py-2 rounded-xl border-2 transition-all text-left', sel ? 'border-transparent text-white shadow' : 'border-border bg-white/60 hover:bg-white'),
          style: sel ? { background: c.hex } : undefined },
          h('span', { className: 'w-6 h-6 rounded-md flex items-center justify-center shrink-0', style: sel ? { background: 'rgba(255,255,255,0.25)' } : { background: c.hex + '1c', color: c.hex } }, h(Icon, { name: c.icon, size: 12 })),
          h('span', { className: cx('text-[11px] font-semibold truncate', sel ? 'text-white' : 'text-foreground') }, c.name));
      }));
  }

  function SocialRow({ socials, onChange }) {
    return h('div', { className: 'space-y-2' },
      window.DATA.SOCIAL_PLATFORMS.map((s) => h('div', { key: s.key, className: 'flex items-center gap-2 px-3 py-2 bg-white/70 border border-border rounded-xl' },
        h('span', { className: 'w-6 h-6 rounded-md bg-accent flex items-center justify-center shrink-0' }, h(Icon, { name: s.icon, size: 12, className: 'text-gold-dark' })),
        h('input', {
          value: socials[s.key] || '', onChange: (e) => onChange(s.key, e.target.value),
          placeholder: s.placeholder || s.label, 'aria-label': s.label,
          className: 'flex-1 text-sm bg-transparent outline-none',
        }))));
  }

  function CreateFlow({ kind, editing }) {
    const app = window.useApp();
    const { closeCreate, createEvent, createPlace, updateEvent, updatePlace, creationStyle, activeContributor } = app;
    const isEvent = kind === 'event';
    const isEditing = !!editing;
    const presetStarter = (!isEditing && isEvent && window.LETS && app.createPreset)
      ? window.LETS.starterById(app.createPreset.letsStarter)
      : null;
    const [step, setStep] = useState(0);
    // Editing pre-fills from the existing record. An event's location
    // collapses to one field on edit — the DB only ever stored a single
    // combined `location` string (see createEvent), so the original
    // venue-name/address split isn't recoverable. Showing the true combined
    // value beats guessing a fake split.
    // The pin travels with the form (QA 2026-11-25, CCQA-0009): an edit starts from the saved pin, and a saved pin that is
    // far from the city its own words name starts as "needs confirming", so the owner sees the problem before saving.
    const pinOf = (it) => {
      const lat = it && typeof it.lat === 'number' ? it.lat : null;
      const lng = it && typeof it.lng === 'number' ? it.lng : null;
      const lv = lat == null ? 'none' : window.CCLocation.pinTrust(it).level;
      return { lat, lng, needsConfirm: lv === 'far' || lv === 'outside' };
    };
    const [f, setF] = useState(() => {
      if (isEditing && isEvent) return {
        ...pinOf(editing),
        title: editing.title || '', category: editing.category || '', description: editing.description || '',
        date: editing.date || '', time: editing.time24 || '', endTime: editing.endTime24 || '',
        location: editing.location || '', address: '',
        coverPhoto: editing.coverPhoto || '', gallery: editing.gallery || [],
        socials: editing.socials || {}, volunteeringEnabled: !!editing.volunteeringEnabled,
        placeId: editing.placeId || '', purpose: editing.purpose || '', bring: (editing.bringItems || []).join('\n'),
        attendeesVisible: ['public', 'authenticated', 'count_only'].includes(editing.attendeesVisible)
          ? editing.attendeesVisible : 'authenticated',
        letsStarter: (window.LETS && window.LETS.starterById(editing.letsStarter)) ? editing.letsStarter : '',
        upcomingDates: [], launchBroadcast: '',
      };
      if (isEditing) return {
        ...pinOf(editing),
        name: editing.name || '', category: editing.category || '', description: editing.description || '',
        address: editing.address || '', openHours: editing.openHours || '',
        coverPhoto: editing.coverPhoto || '', gallery: editing.gallery || [],
        socials: editing.socials || {}, volunteeringEnabled: !!editing.volunteeringEnabled,
      };
      return isEvent
        ? { title: '', category: presetStarter ? presetStarter.category : '', description: '', date: (app.createPreset && app.createPreset.date) || '', time: '', endTime: '', location: '', address: '', lat: null, lng: null, needsConfirm: false, coverPhoto: '', gallery: [], socials: {}, volunteeringEnabled: false, placeId: '', purpose: '', bring: '', attendeesVisible: 'authenticated', letsStarter: presetStarter ? presetStarter.id : '', upcomingDates: [], launchBroadcast: '' }
        : { name: '', category: '', description: '', address: '', lat: null, lng: null, needsConfirm: false, openHours: '', coverPhoto: '', gallery: [], socials: {}, volunteeringEnabled: false };
    });
    // The picker reports the pin and whether it is settled. Its reverse-geocoded address is not used: the owner's own
    // words stay the listing's address, and the pin is what the map shows.
    const setLoc = (patch) => setF((cur) => {
      const next = { ...cur };
      ['lat', 'lng', 'needsConfirm'].forEach((k) => { if (k in patch) next[k] = patch[k]; });
      return next;
    });
    const up = (k, v) => setF((s) => ({ ...s, [k]: v }));
    const pickStarter = (id) => {
      const s = window.LETS && window.LETS.starterById(id);
      if (!s) return;
      setF((cur) => (cur.letsStarter === id ? { ...cur, letsStarter: '' } : { ...cur, letsStarter: id, category: s.category }));
    };
    const pickCategory = (v) => setF((cur) => {
      const s = window.LETS && window.LETS.starterById(cur.letsStarter);
      return { ...cur, category: v, letsStarter: s && s.category === v ? cur.letsStarter : '' };
    });
    const ups = (k, v) => setF((s) => ({ ...s, socials: { ...s.socials, [k]: v } }));
    const [recur, setRecur] = useState('');
    const [publishing, setPublishing] = useState(false);

    // Publish/save is async for real users (geocode + DB write). The sheet
    // only closes on success so a failure keeps the form intact. Editing
    // stays put on close. A Let's gathering returns to Let's…; anything else jumps home to see the new pin.
    const submit = () => {
      if (publishing) return;
      setPublishing(true);
      const done = (ok) => { setPublishing(false); if (ok) { closeCreate(); if (!isEditing) app.go(isEvent && f.letsStarter ? 'lets' : 'home'); } };
      if (isEditing) { if (isEvent) updateEvent(editing.id, f, done); else updatePlace(editing.id, f, done); }
      else { if (isEvent) createEvent(f, done); else createPlace(f, done); }
    };

    // ── field sections ──
    const galleryAdd = (v) => up('gallery', [...f.gallery, v]);
    const letsCopy = (window.MapV2Strings && window.MapV2Strings.lets) || {};
    const lockedStarter = isEditing && isEvent && window.LETS ? window.LETS.starterById(f.letsStarter) : null;
    const starterPick = !isEditing && isEvent && window.LETS ? h('div', { 'data-mv2': 'lets-pick' },
      h('p', { 'data-mv2': 'lets-pick-label', id: 'lets-starters-label' }, letsCopy.start),
      h('div', { 'data-mv2': 'lets-starters', role: 'group', 'aria-labelledby': 'lets-starters-label' },
        window.LETS.STARTERS.map((s) => h('button', {
          key: s.id, type: 'button', 'data-mv2': 'lets-starter', 'data-starter': s.id,
          'aria-pressed': f.letsStarter === s.id ? 'true' : 'false',
          onClick: () => pickStarter(s.id),
        },
          h(Icon, { name: s.icon, size: 16 }),
          h('span', null, s.label)))),
      h('p', { 'data-mv2': 'lets-pick-hint' }, f.letsStarter ? letsCopy.cap : letsCopy.preset)) : null;
    const myPlaces = isEvent ? (app.ownPlaces || []).filter((p) => p.status !== 'cancelled') : [];
    const Basics = h(F, null,
      starterPick,
      lockedStarter ? h('p', { 'data-mv2': 'lets-locked' }, lockedStarter.label) : null,
      h(Field, { label: isEvent ? 'Event title' : 'Place name', required: true }, h(Input, { value: isEvent ? f.title : f.name, onChange: (e) => up(isEvent ? 'title' : 'name', e.target.value), placeholder: isEvent ? 'e.g. Sunday Glory Service' : 'e.g. Grace City Café' })),
      h(Field, { label: 'Category', required: true, hint: lockedStarter ? letsCopy.locked : 'Sets your colour & icon on the map.' }, h(CatGrid, { list: isEvent ? window.DATA.EVENT_CATEGORIES : window.DATA.PLACE_CATEGORIES, value: f.category, onChange: (v) => { if (lockedStarter) return; if (isEvent) pickCategory(v); else up('category', v); } })),
      h(Field, { label: 'Description' }, h(Textarea, { value: f.description, rows: 3, onChange: (e) => up('description', e.target.value), placeholder: 'Tell citizens what to expect…' })),
      isEvent && h(Field, { label: 'What is it for?', hint: 'One short line. Up to ' + window.EventExtras.PURPOSE_MAX + ' characters.' },
        h(Input, { 'aria-label': 'What is it for?', value: f.purpose, maxLength: window.EventExtras.PURPOSE_MAX, onChange: (e) => up('purpose', e.target.value), placeholder: 'e.g. To pray for our city together' })),
      isEvent && myPlaces.length ? h(Field, { label: 'Which of your places is it at?', hint: 'Optional. Links this event to the place page.' },
        h('select', { 'aria-label': 'Which of your places is it at?', value: f.placeId || '', onChange: (e) => up('placeId', e.target.value), className: window.UI.inputCls },
          h('option', { value: '' }, 'Not at one of my places'),
          myPlaces.map((p) => h('option', { key: p.id, value: p.id }, p.name)))) : null,
      isEvent && h(Field, { label: 'What to bring or prepare', hint: 'One item per line. Up to ' + window.EventExtras.BRING_MAX + ' items.' },
        h(Textarea, { 'aria-label': 'What to bring or prepare', value: f.bring, rows: 3, onChange: (e) => up('bring', e.target.value), placeholder: 'e.g. A Bible\nWater to share' })));

    const When = h(F, null,
      isEvent && h('div', { className: 'grid grid-cols-3 gap-2' },
        h(Field, { label: 'Date', required: true }, h('input', { type: 'date', value: f.date, onChange: (e) => up('date', e.target.value), className: window.UI.inputCls })),
        h(Field, { label: 'Start' }, h('input', { type: 'time', value: f.time, onChange: (e) => up('time', e.target.value), className: window.UI.inputCls })),
        h(Field, { label: 'End' }, h('input', { type: 'time', value: f.endTime, onChange: (e) => up('endTime', e.target.value), className: window.UI.inputCls }))),
      h(Field, { label: isEvent ? 'Venue name' : 'Address', required: true }, h(Input, { value: isEvent ? f.location : f.address, onChange: (e) => up(isEvent ? 'location' : 'address', e.target.value), placeholder: isEvent ? 'Where is it held?' : 'Street, suburb, city' })),
      isEvent && h(Field, { label: 'Address', hint: 'Include suburb & city — this places your pin on the map.' }, h(Input, { value: f.address, onChange: (e) => up('address', e.target.value), placeholder: 'Street, suburb, city' })),
      h(Field, { label: 'Map pin', hint: 'The pin follows the address. If it is not on the venue, drag the map until it is.' },
        h(window.LocationPicker, {
          value: { address: isEvent ? (f.address || f.location) : f.address, lat: f.lat, lng: f.lng, needsConfirm: f.needsConfirm },
          onChange: setLoc, confirmMode: true, height: 170,
        })),
      // DEFER TO V2: recurring / upcoming dates.
      isEvent && h(Field, { label: 'Recurring / upcoming dates', hint: 'Optional — add future dates this repeats.' },
        h('div', { className: 'flex gap-2 mb-2' },
          h('input', { type: 'date', value: recur, onChange: (e) => setRecur(e.target.value), className: window.UI.inputCls }),
          h(Button, { variant: 'soft', icon: 'Plus', onClick: () => { if (recur) { up('upcomingDates', [...f.upcomingDates, recur]); setRecur(''); } } }, 'Add')),
        h('div', { className: 'flex flex-wrap gap-1.5' },
          f.upcomingDates.map((d, i) => h('span', { key: i, className: 'flex items-center gap-1 pl-2.5 pr-1.5 py-1 rounded-full bg-accent text-gold-dark text-xs font-semibold' },
            new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
            h('button', { onClick: () => up('upcomingDates', f.upcomingDates.filter((_, j) => j !== i)) }, h(Icon, { name: 'X', size: 11 })))))),
      !isEvent && h(Field, { label: 'Opening hours' }, h(Input, { value: f.openHours, onChange: (e) => up('openHours', e.target.value), placeholder: 'Mon–Fri 9AM–9PM' })));

    // Slice C: real uploads via MediaPicker (cover scopes — entity id does not
    // exist until publish; store syncs URLs into event_photos / place_media after).
    const galleryScope = isEvent ? 'event-cover' : 'place-cover';
    const Media = h(F, null,
      h(Field, { label: 'Cover photo', required: true }, h(MediaPicker, { value: f.coverPhoto, onChange: (v) => up('coverPhoto', v), scope: isEvent ? 'event-cover' : 'place-cover' })),
      h(Field, { label: 'Gallery', hint: 'Up to 8 photos citizens see on the listing and map sheet.' },
        h('div', { className: 'space-y-2' },
          f.gallery.length > 0 && h('div', { className: 'grid grid-cols-4 gap-1.5' },
            f.gallery.map((g, i) => h('div', { key: i, className: 'relative aspect-square rounded-lg overflow-hidden group' },
              h('img', { src: g, className: 'w-full h-full object-cover' }),
              h('button', { type: 'button', onClick: () => up('gallery', f.gallery.filter((_, j) => j !== i)), className: 'absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/55 text-white flex items-center justify-center' }, h(Icon, { name: 'X', size: 10 }))))),
          f.gallery.length < 8
            ? h(MediaPicker, { value: '', onChange: galleryAdd, aspect: '1/1', label: 'a gallery photo', scope: galleryScope })
            : h('p', { className: 'text-[11px] text-muted-foreground text-center py-2' }, 'Maximum 8 gallery photos.'))),
      h(Field, { label: 'Social links', hint: 'A link or just the handle — either works. Shown publicly on this listing.' },
        h(SocialRow, { socials: f.socials, onChange: ups })));

    // DEFER TO V2: volunteering toggle + launch broadcast. This whole
    // `Options` step (and its section entry below) drops from the v1 wizard.
    const attendeesHints = {
      public: 'Anyone can see names of citizens who opted in.',
      authenticated: 'Only signed-in citizens see the names.',
      count_only: 'Hide names — People attending stays empty (count-only).',
    };
    const Options = h(F, null,
      h('div', { className: 'p-3.5 rounded-xl bg-white/60 border border-border' },
        h(Toggle, { checked: f.volunteeringEnabled, onChange: (v) => up('volunteeringEnabled', v), label: 'Enable volunteer applications', desc: 'Let citizens apply to serve at this ' + (isEvent ? 'event' : 'place') + '.' })),
      isEvent && h(Field, {
        label: 'People attending visibility',
        hint: attendeesHints[f.attendeesVisible] || attendeesHints.authenticated,
      },
        h(Segmented, {
          size: 'sm',
          value: f.attendeesVisible || 'authenticated',
          onChange: (v) => up('attendeesVisible', v),
          options: [
            { value: 'public', label: 'Public' },
            { value: 'authenticated', label: 'Signed in' },
            { value: 'count_only', label: 'Names hidden' },
          ],
        })),
      // Need help with this event? (founder, 2026-12-22): who on Connect offers sound, food, transport and more near the pin
      isEvent && window.CCServices ? h(window.CCServices.HelpForEvent, { near: typeof f.lat === 'number' && typeof f.lng === 'number' ? { lat: f.lat, lng: f.lng } : null }) : null,
      isEvent && h(Field, { label: 'Schedule a launch broadcast', hint: 'Optional — sends a speech bubble to the map & notifies followers the moment you publish.' },
        h(Textarea, { value: f.launchBroadcast, rows: 2, onChange: (e) => up('launchBroadcast', e.target.value), placeholder: '🎉 We just launched — come join us!' })),
      h('div', { className: 'flex items-start gap-2 p-3 rounded-xl bg-accent/60 text-gold-dark' },
        h(Icon, { name: 'Sparkles', size: 15, className: 'shrink-0 mt-0.5' }),
        h('p', { className: 'text-xs leading-relaxed' }, 'Publishing as ' + activeContributor.name + '. Your ' + (isEvent ? 'event' : 'place') + ' will appear instantly on the Discover map.')));

    const sections = isEvent
      ? [{ title: 'The basics', node: Basics }, { title: 'When & where', node: When }, { title: 'Media & links', node: Media }, { title: 'Options & launch', node: Options }]
      : [{ title: 'The basics', node: Basics }, { title: 'Location', node: When }, { title: 'Media & links', node: Media }, { title: 'Options', node: Options }];

    const canSubmit = (isEvent ? (f.title && f.category) : (f.name && f.category)) && !f.needsConfirm;
    const title = isEditing ? (isEvent ? 'Edit Event' : 'Edit Place') : (isEvent ? 'Create Event' : 'Add Place');
    const variant = creationStyle === 'side' ? 'side' : creationStyle === 'modal' ? 'modal' : 'sheet';

    // WIZARD layout
    if (creationStyle === 'wizard') {
      const last = step === sections.length - 1;
      const cur = sections[step];
      return h(Overlay, { variant: 'sheet', onClose: closeCreate },
        h('div', { className: 'flex flex-col max-h-[88vh]' },
          h('div', { className: 'px-5 pt-4 pb-3 border-b border-border shrink-0' },
            h('div', { className: 'flex items-center justify-between mb-3' },
              h('div', { className: 'flex items-center gap-2' }, h('span', { className: 'w-8 h-8 rounded-xl gold-gradient flex items-center justify-center' }, h(Icon, { name: isEvent ? 'CalendarPlus' : 'MapPinPlus', size: 15, className: 'text-white' })), h('h3', { className: 'text-foreground text-lg' }, title)),
              h('button', { onClick: closeCreate, className: 'w-8 h-8 rounded-lg hover:bg-accent/60 flex items-center justify-center text-muted-foreground' }, h(Icon, { name: 'X', size: 16 }))),
            h(Stepper, { steps: sections, current: step })),
          h('div', { className: 'flex-1 overflow-y-auto px-5 py-4' },
            h('h4', { className: 'text-base text-foreground mb-4' }, cur.title),
            h('div', { className: 'space-y-4' }, cur.node)),
          h('div', { className: 'shrink-0 border-t border-border px-5 py-3 flex gap-3' },
            step > 0 && h(Button, { variant: 'outline', className: 'flex-1', onClick: () => setStep(step - 1) }, 'Back'),
            h(Button, { variant: 'gold', className: 'flex-[2]', disabled: (last && !canSubmit) || (cur.node === When && f.needsConfirm) || publishing, icon: last ? (isEditing ? 'Check' : 'Rocket') : null, iconRight: last ? null : 'ArrowRight', onClick: () => (last ? submit() : setStep(step + 1)) }, last ? (publishing ? (isEditing ? 'Saving…' : 'Publishing…') : (isEditing ? 'Save changes' : 'Publish')) : 'Continue'))));
    }

    // MODAL / SIDE layout (single scroll, sectioned)
    return h(Overlay, { variant, onClose: closeCreate, maxWidth: 600 },
      h('div', { className: cx('flex flex-col', variant === 'side' ? 'h-full' : 'max-h-[88vh]') },
        h('div', { className: 'px-5 pt-4 pb-3 border-b border-border shrink-0 flex items-center justify-between' },
          h('div', { className: 'flex items-center gap-2' }, h('span', { className: 'w-8 h-8 rounded-xl gold-gradient flex items-center justify-center' }, h(Icon, { name: isEvent ? 'CalendarPlus' : 'MapPinPlus', size: 15, className: 'text-white' })), h('h3', { className: 'text-foreground text-lg' }, title)),
          h('button', { onClick: closeCreate, className: 'w-8 h-8 rounded-lg hover:bg-accent/60 flex items-center justify-center text-muted-foreground' }, h(Icon, { name: 'X', size: 16 }))),
        h('div', { className: 'flex-1 overflow-y-auto px-5 py-4 space-y-6' },
          sections.map((s, i) => h('div', { key: i },
            h('p', { className: 'text-[10px] font-bold uppercase tracking-widest text-gold-dark/70 mb-3 flex items-center gap-2' }, h('span', { className: 'w-5 h-5 rounded-full bg-accent flex items-center justify-center text-[10px]' }, i + 1), s.title),
            h('div', { className: 'space-y-4' }, s.node)))),
        h('div', { className: 'shrink-0 border-t border-border px-5 py-3 flex gap-3' },
          h(Button, { variant: 'outline', onClick: closeCreate }, 'Cancel'),
          h(Button, { variant: 'gold', className: 'flex-1', disabled: !canSubmit || publishing, icon: isEditing ? 'Check' : 'Rocket', onClick: submit }, publishing ? (isEditing ? 'Saving…' : 'Publishing…') : (isEditing ? 'Save changes' : 'Publish to map')))));
  }


  window.CreateFlow = CreateFlow;
})();
