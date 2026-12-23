// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — shared UI primitives  (window.UI)
// ════════════════════════════════════════════════════════════════════
(function () {
  const { useState, useEffect, useRef } = React;
  const Icon = window.Icon;
  const cx = (...a) => a.filter(Boolean).join(' ');
  // store.jsx always loads before this file (see build-frontend appFileOrder),
  // so bind its hook ONCE here rather than reading window.* per render — that
  // keeps the call inside Overlay an unconditional hook call.
  const useBackGuard = window.useBackGuard || function () {};

  // First-letters of up to two words → honest initials placeholder.
  const initials = (s) => !s ? '' : String(s).trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

  // Only ever hand an http(s) URL to window.open()/href. The write paths now
  // validate the scheme (src/lib/publicUrl.ts), but rows stored before that
  // validation existed must not become a `javascript:` sink just because a
  // newer screen renders them. Returns '' for anything unsafe, so callers can
  // simply hide the affected button.
  const safeUrl = (u) => {
    const t = String(u || '').trim();
    return /^https?:\/\//i.test(t) ? t : '';
  };

  // ── A listing's own colour on a themed surface ──
  // A category's colour comes from the data and was picked for a light page. As TEXT or an icon it is mixed toward the
  // theme's ink (--cat-ink, map-v2.css), so it stays readable in both looks; as a soft fill it is a tint of itself.
  // Both take any CSS colour, so a status can pass its own token ('var(--warn)').
  const catInk = (color) => `color-mix(in srgb, ${color} var(--cat-ink, 72%), var(--text-1, currentColor))`;
  const tint = (color, pct = 14) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
  // The status words every screen shares: { color, bg } for an inline style.
  const TONE = ['ok', 'warn', 'error', 'info', 'plum', 'text-2'].reduce((all, t) => {
    const color = `var(--${t})`;
    return { ...all, [t]: { color, bg: tint(color) } };
  }, {});

  // ── Avatar (graceful fallback) ──
  // A missing or broken src never shows a broken-image glyph: it degrades to the
  // person/org's initials on gold, or a neutral User icon when we have no name —
  // honest, never a fake stock face (VISION: don't misrepresent identity).
  //  fit='cover' (default) fills the frame — right for a PERSON's photo.
  //  fit='contain' is for an organisation's LOGO: the whole mark on a white
  //  tile with a little breathing room. A wide wordmark (a radio station's
  //  banner) used to be cropped to its middle, and a transparent PNG took on
  //  whatever colour sat behind it.
  function Avatar({ src, alt, name, size = 40, rounded = 'full', ring, fit = 'cover', className, style }) {
    const [failed, setFailed] = useState(false);
    useEffect(() => setFailed(false), [src]);
    const r = rounded === 'full' ? '9999px' : rounded === 'xl' ? '14px' : '10px';
    const contain = fit === 'contain';
    const box = {
      width: size, height: size, borderRadius: r, boxShadow: ring ? `0 0 0 2px ${ring}` : undefined,
      ...(contain ? { background: 'var(--logo-bg, #fff)', padding: Math.max(2, Math.round(size * 0.08)), boxSizing: 'border-box' } : null),
      ...style,
    };
    if (src && !failed) {
      return React.createElement('img', {
        src, alt: alt || name || '', loading: 'lazy', onError: () => setFailed(true),
        className: cx(contain ? 'object-contain' : 'object-cover', 'shrink-0', className), style: box,
      });
    }
    const ini = initials(name || alt);
    return React.createElement('div', {
      'aria-label': alt || name || 'avatar',
      className: cx('shrink-0 flex items-center justify-center gold-gradient font-bold select-none', className),
      style: Object.assign({}, box, contain ? { background: undefined, padding: 0 } : null, { fontSize: Math.max(9, Math.round(size * 0.4)) }),
    }, ini || React.createElement(Icon, { name: 'User', size: Math.round(size * 0.5) }));
  }

  // How a Contributor's picture should be framed. An organisation's image is a
  // logo (show all of it); an Individual's is a photo of a person (fill the
  // frame). Same rule on the map pin, the cards and the profile pages.
  const logoFit = (kind) => (kind === 'individual' ? 'cover' : 'contain');

  // ── SmartImage (graceful cover/photo) ──
  // Drop-in for cover <img>. Empty or broken src → an honest, category-tinted
  // placeholder (its colour + icon), never a generic stock photo standing in for
  // a real place/event. `cat` is an optional DATA category {hex,icon,name}.
  function SmartImage({ src, alt, className, cat, label, style }) {
    const [failed, setFailed] = useState(false);
    useEffect(() => setFailed(false), [src]);
    if (src && !failed) {
      return React.createElement('img', {
        src, alt: alt || '', loading: 'lazy', onError: () => setFailed(true),
        className: cx('object-cover', className), style,
      });
    }
    const hex = cat && cat.hex ? cat.hex : 'var(--accent)';
    return React.createElement('div', {
      'aria-label': alt || (cat ? cat.name : 'image'),
      className: cx('flex flex-col items-center justify-center gap-1 select-none', className),
      style: Object.assign({ background: `linear-gradient(135deg, ${tint(hex, 18)}, ${tint(hex, 8)} 55%, ${tint(hex, 20)})` }, style),
    },
      React.createElement(Icon, { name: cat && cat.icon ? cat.icon : 'Image', size: 26, style: { color: catInk(hex) } }),
      label && React.createElement('span', { className: 'text-xs font-semibold', style: { color: catInk(hex) } }, label));
  }

  // ── Button ──
  // The portal's button on every screen (founder, 2026-12-23): a full pill at least 44 px tall. One flat gold fill for
  // the main act, an outline for the rest.
  function Button({ variant = 'primary', size = 'md', icon, iconRight, children, className, ...rest }) {
    const base = 'inline-flex items-center justify-center gap-2 min-h-[44px] font-semibold text-center rounded-full border transition-colors disabled:opacity-50 disabled:cursor-not-allowed select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-dark';
    const sizes = { sm: 'text-xs px-3', md: 'text-sm px-4', lg: 'text-sm px-5' };
    const gold = 'bg-gold border-gold text-secondary-foreground';
    const variants = {
      primary: gold,
      gold,
      soft: 'bg-accent border-transparent text-foreground',
      ghost: 'border-transparent text-muted-foreground hover:bg-muted hover:text-foreground',
      outline: 'bg-card border-border text-foreground hover:bg-muted',
      danger: 'bg-card border-border text-destructive hover:bg-destructive/10',
      success: 'bg-ok border-ok text-background',
    };
    return React.createElement('button', { className: cx(base, sizes[size], variants[variant], className), ...rest },
      icon && React.createElement(Icon, { name: icon, size: size === 'sm' ? 13 : 15 }),
      children,
      iconRight && React.createElement(Icon, { name: iconRight, size: size === 'sm' ? 13 : 15 }));
  }

  // ── Field (label + control) ──
  function Field({ label, hint, required, children, className, htmlFor, invalid, hintId }) {
    return React.createElement('div', { className: cx('space-y-1.5', className) },
      label && React.createElement('label', { htmlFor: htmlFor || undefined, className: 'flex items-center gap-1 text-sm font-semibold text-foreground' },
        label, required && React.createElement('span', { className: 'text-gold-dark' }, '*')),
      children,
      hint && React.createElement('p', {
        'data-testid': hintId || undefined,
        role: invalid ? 'alert' : undefined,
        className: cx('text-xs', invalid ? 'font-semibold text-destructive' : 'text-muted-foreground'),
      }, hint));
  }

  const inputCls = 'w-full min-h-[44px] px-3 py-2 bg-card border border-border rounded-xl text-base text-foreground placeholder:text-muted-foreground outline-none focus:border-gold-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold-dark transition-colors';
  function Input(props) { return React.createElement('input', { className: cx(inputCls, props.className), ...props, ref: undefined }); }
  function Textarea(props) { return React.createElement('textarea', { ...props, className: cx(inputCls, 'resize-none', props.className) }); }

  // ── Toggle switch ──
  //  A switch for a screen reader (issue #183): role="switch" with aria-checked, named by its own visible label and described
  //  by its hint, a visible focus ring, and a whole-row hit area of at least 44 px. It stays a <button>, so Space and Enter work.
  //  `disabled` is aria-disabled (the button stays focusable and reads as unavailable) and ignores presses. The look is the
  //  portal's switch (map-v2.css): words first, the switch at the end; the knob's place, not only the colour, tells on from off.
  function Toggle({ checked, onChange, label, desc, disabled }) {
    const id = React.useId();
    const labelId = label ? id + '-label' : undefined;
    const descId = desc ? id + '-desc' : undefined;
    return React.createElement('button', {
      type: 'button', role: 'switch', 'aria-checked': !!checked, 'data-mv2': 'portal-toggle',
      'aria-labelledby': labelId, 'aria-describedby': descId,
      'aria-disabled': disabled ? true : undefined,
      onClick: () => { if (!disabled) onChange(!checked); },
    },
      React.createElement('span', null,
        label && React.createElement('b', { id: labelId }, label),
        desc && React.createElement('small', { id: descId }, desc)),
      React.createElement('i', { 'aria-hidden': 'true' }));
  }

  // ── Segmented control ── the portal's choice row; more than three choices scroll sideways instead of squeezing.
  function Segmented({ options, value, onChange, label: name }) {
    return React.createElement('div', { 'data-mv2': 'portal-choice', 'data-scroll': options.length > 3 ? '' : undefined, role: 'group', 'aria-label': name },
      options.map((o) => {
        const val = typeof o === 'string' ? o : o.value;
        const label = typeof o === 'string' ? o : o.label;
        return React.createElement('button', {
          key: val, type: 'button', 'aria-pressed': value === val ? 'true' : 'false', onClick: () => onChange(val),
        }, label);
      }));
  }

  // ── Category grid ── pick one category: its own icon and colour, on the theme's surface. One grid for the event, place,
  //  application and Connect team forms (each had its own copy, light only, until 2026-12-23).
  function CategoryGrid({ list, value, onChange }) {
    return React.createElement('div', { className: 'grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-72 overflow-y-auto p-0.5 -m-0.5' },
      list.map((c) => {
        const on = value === c.id;
        return React.createElement('button', {
          key: c.id, type: 'button', 'aria-pressed': on ? 'true' : 'false', onClick: () => onChange(c.id),
          className: cx('flex items-center gap-2 min-h-[44px] px-2.5 py-1.5 rounded-xl border text-left transition-colors', on ? 'border-gold-dark bg-accent' : 'border-border bg-card hover:bg-muted'),
        },
          React.createElement('span', { className: 'w-7 h-7 rounded-full flex items-center justify-center shrink-0', style: { background: tint(c.hex), color: catInk(c.hex) } },
            React.createElement(Icon, { name: c.icon, size: 14 })),
          React.createElement('span', { className: 'text-xs font-semibold text-foreground min-w-0 break-words' }, c.name));
      }));
  }

  // ── Category dot / chip ──
  // ── SocialLinks — the ONE social row, used everywhere ────────────────
  //  Every surface that shows a listing (Kingdom Discovery card, map preview
  //  panel, Event / Place / Contributor full profile) renders THIS. Before it
  //  existed, only the Contributor profile had a social row at all, and it
  //  drew its icons from lucide — which no longer ships brand marks, so each
  //  chip was a handle with a blank square beside it and no way to tell which
  //  platform it belonged to.
  //
  //  variant 'chips'  → brand mark + the handle, wrapped (full profiles)
  //  variant 'compact'→ brand mark only, one row (cards and the map preview)
  //
  //  Order always follows window.DATA.SOCIAL_PLATFORMS, so the same listing
  //  reads the same way on every screen. A stored value whose link can't be
  //  made safe is dropped rather than rendered as dead or dangerous text.
  function SocialLinks({ socials, variant = 'chips', accent, className, label }) {
    const D = window.DATA;
    if (!socials || !D) return null;
    const order = D.SOCIAL_PLATFORMS.map((p) => p.key);
    const keys = Object.keys(socials)
      .filter((k) => socials[k] && String(socials[k]).trim())
      // Known platforms first, in table order; anything unrecognised after.
      .sort((a, b) => {
        const ia = order.indexOf(a), ib = order.indexOf(b);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      });
    const links = keys.map((k) => {
      const platform = D.getSocialPlatform(k);
      // urlFor() https-prefixes a bare handle, but never render an unvalidated
      // href — a row stored before the write paths validated schemes must not
      // become a javascript: link now that this is a real <a>.
      const href = safeUrl(platform.urlFor(socials[k]));
      return href ? { k, href, platform, text: D.socialDisplay(k, socials[k]) } : null;
    }).filter(Boolean);
    if (!links.length) return null;

    const ink = accent ? catInk(accent) : 'var(--accent-ink)';
    if (variant === 'compact') {
      return React.createElement('div', { className: cx('flex items-center gap-1.5 flex-wrap', className) },
        links.map(({ k, href, platform }) => React.createElement('a', {
          key: k, href, target: '_blank', rel: 'noopener noreferrer',
          'aria-label': platform.label, title: platform.label,
          onClick: (e) => e.stopPropagation(),
          className: 'w-7 h-7 rounded-full border flex items-center justify-center shrink-0 transition-colors hover:bg-muted',
          style: { borderColor: tint(ink, 24), color: ink },
        }, React.createElement(Icon, { name: platform.icon, size: 13 }))));
    }
    return React.createElement('div', { className: cx('space-y-2', className) },
      label && React.createElement('p', { className: 'text-sm font-bold text-foreground' }, label),
      React.createElement('div', { className: 'flex gap-2 flex-wrap' },
        links.map(({ k, href, platform, text }) => React.createElement('a', {
          key: k, href, target: '_blank', rel: 'noopener noreferrer', title: platform.label,
          // The brand mark is the ONLY thing naming the platform here, and a
          // logo is purely visual — without this the link announced just
          // "@ourchurch", which tells a screen-reader user nothing about
          // where it goes. Name the platform first, then the handle.
          'aria-label': text ? platform.label + ' — ' + text : platform.label,
          className: 'flex items-center gap-1.5 pl-2.5 pr-3 py-1.5 rounded-xl bg-card border border-border text-xs font-semibold text-foreground hover:border-gold/40 transition-colors max-w-full',
        },
          React.createElement(Icon, { name: platform.icon, size: 13, style: { color: ink }, className: 'shrink-0' }),
          React.createElement('span', { className: 'truncate' }, text || platform.label)))));
  }

  function CategoryBadge({ cat, onClick, showIcon = true }) {
    if (!cat) return null;
    return React.createElement('button', {
      onClick,
      className: 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-xs font-semibold whitespace-nowrap bg-card shrink-0',
      style: { color: catInk(cat.hex), borderColor: tint(cat.hex, 30) },
    }, showIcon && React.createElement(Icon, { name: cat.icon, size: 11, strokeWidth: 2.5 }), cat.short || cat.name);
  }

  // The round Close button of every pull-up.
  function CloseButton({ onClick, label = 'Close' }) {
    return React.createElement('button', { type: 'button', 'data-mv2': 'portal-close', 'aria-label': label, onClick },
      React.createElement(Icon, { name: 'X', size: 18 }));
  }

  // ── Overlay container (modal / sheet / side panel) ── the portal's pull-up look
  function Overlay({ variant = 'modal', onClose, children, title, maxWidth = 560 }) {
    useEffect(() => {
      const h = (e) => { if (e.key === 'Escape') onClose(); };
      document.addEventListener('keydown', h);
      return () => document.removeEventListener('keydown', h);
    }, [onClose]);
    // Escape's mobile equivalent: the device Back button closes the overlay
    // instead of navigating the app (or the browser) away. Registered here
    // once, so every modal / sheet / side panel in the app inherits it.
    useBackGuard(true, onClose);

    const isSheet = variant === 'sheet', isSide = variant === 'side';
    const panelPos = isSheet
      ? 'w-full max-w-[560px] rounded-t-3xl max-h-[92%] slide-up-panel'
      : isSide
        ? 'w-full h-full max-w-[480px] rounded-l-3xl scale-in'
        : 'rounded-3xl w-full scale-in my-auto max-h-[92%]';
    return React.createElement('div', {
      'data-overlay': '',      // what it covers leaves Escape to it (portal.jsx)
      className: cx('fixed inset-0 z-[200] flex', isSheet ? 'items-end justify-center' : isSide ? 'justify-end' : 'items-center justify-center p-4'),
    },
      React.createElement('div', { className: 'absolute inset-0 bg-[var(--scrim)] backdrop-blur-sm fade-in', onClick: onClose }),
      React.createElement('div', {
        className: cx('bg-panel text-foreground shadow-2xl flex flex-col overflow-hidden relative', panelPos),
        style: !isSheet && !isSide ? { maxWidth } : undefined,
      },
        title && React.createElement('div', { className: 'flex items-center justify-between gap-2 pl-4 pr-3 pt-3 pb-2 shrink-0' },
          React.createElement('h3', { className: 'text-foreground text-lg font-semibold' }, title),
          React.createElement(CloseButton, { onClick: onClose })),
        children));
  }

  // ── Media picker (stand-in for upload) ──
  const STOCK = [
    'https://images.unsplash.com/photo-1511795409834-ef04bbd61622?w=800&h=500&fit=crop',
    'https://images.unsplash.com/photo-1438232992991-995b7058bbb3?w=800&h=500&fit=crop',
    'https://images.unsplash.com/photo-1501699169021-3759ee435d66?w=800&h=500&fit=crop',
    'https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?w=800&h=500&fit=crop',
    'https://images.unsplash.com/photo-1460661419201-fd4cecdf8a8b?w=800&h=500&fit=crop',
    'https://images.unsplash.com/photo-1504052434569-70ad5836ab65?w=800&h=500&fit=crop',
    'https://images.unsplash.com/photo-1556761175-b413da4baf72?w=800&h=500&fit=crop',
    'https://images.unsplash.com/photo-1543269865-cbf427effbad?w=800&h=500&fit=crop',
  ];
  //  `scope` routes the device upload to the right backend path / Storage bucket:
  //  'avatar' (persists profiles.avatar_url) · 'cover' (persists cover_photo_urls[0])
  //  · 'event-cover' · 'place-cover' · 'contributor-cover'.
  function MediaPicker({ value, onChange, aspect = '16/9', label = 'cover photo', scope = 'event-cover' }) {
    const [open, setOpen] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [err, setErr] = useState('');
    const fileRef = useRef(null);

    const onFile = async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = ''; // allow re-picking the same file
      if (!file) return;
      setErr('');
      setUploading(true);
      try {
        const url = await window.uploadImage(file, { scope });
        onChange(url);
        setOpen(false);
      } catch (ex) {
        setErr((ex && ex.message) || 'Upload failed. Please try again.');
      } finally {
        setUploading(false);
      }
    };

    return React.createElement('div', { className: 'space-y-2' },
      React.createElement('button', {
        type: 'button', onClick: () => setOpen((o) => !o), disabled: uploading,
        className: 'relative w-full rounded-2xl overflow-hidden border border-border bg-card group',
        style: { aspectRatio: aspect },
      },
        value
          ? React.createElement('img', { src: value, alt: '', className: 'w-full h-full object-cover' })
          : React.createElement('div', { className: 'w-full h-full flex flex-col items-center justify-center gap-2 text-muted-foreground' },
              React.createElement('div', { className: 'w-11 h-11 rounded-2xl bg-accent flex items-center justify-center' },
                React.createElement(Icon, { name: 'ImagePlus', size: 18, className: 'text-gold-dark' })),
              React.createElement('span', { className: 'text-xs font-semibold' }, 'Add ' + label)),
        uploading && React.createElement('span', { className: 'absolute inset-0 flex items-center justify-center bg-card/60 backdrop-blur-sm' },
          React.createElement('span', { className: 'w-6 h-6 rounded-full border-2 border-gold border-t-transparent spin' })),
        !uploading && React.createElement('span', { className: 'absolute bottom-2 right-2 px-2.5 py-1 rounded-lg bg-black/55 text-white text-xs font-bold flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity' },
          React.createElement(Icon, { name: 'Pencil', size: 10 }), value ? 'Change' : 'Browse')),

      React.createElement('input', { ref: fileRef, type: 'file', accept: 'image/*', className: 'hidden', onChange: onFile }),

      open && React.createElement('div', { className: 'p-2.5 rounded-2xl bg-card border border-border space-y-2.5 fade-in' },
        React.createElement('button', {
          type: 'button', onClick: () => fileRef.current && fileRef.current.click(), disabled: uploading,
          className: 'w-full flex items-center justify-center gap-2 py-2.5 rounded-xl gold-gradient text-xs font-bold shadow-sm disabled:opacity-60',
        }, React.createElement(Icon, { name: 'Upload', size: 13 }), uploading ? 'Uploading…' : 'Upload from device'),
        err && React.createElement('p', { className: 'text-xs text-destructive font-semibold px-1 flex items-center gap-1' },
          React.createElement(Icon, { name: 'AlertCircle', size: 11 }), err),
        React.createElement('p', { className: 'text-xs font-bold text-muted-foreground px-1' }, 'Or choose a stock image'),
        React.createElement('div', { className: 'grid grid-cols-4 gap-1.5' },
          STOCK.map((s) => React.createElement('button', {
            key: s, type: 'button', onClick: () => { onChange(s); setOpen(false); },
            className: cx('rounded-lg overflow-hidden aspect-square border-2 transition-all', value === s ? 'border-gold' : 'border-transparent hover:border-gold/40'),
          }, React.createElement('img', { src: s, alt: '', className: 'w-full h-full object-cover' })))),
        React.createElement('div', { className: 'flex gap-2 items-center pt-1' },
          React.createElement('input', {
            placeholder: 'or paste an image URL…',
            className: inputCls + ' text-xs py-2',
            onKeyDown: (e) => { if (e.key === 'Enter' && e.target.value) { e.preventDefault(); onChange(e.target.value); setOpen(false); } },
          }))));
  }

  // ── Toast stack ──
  function Toasts() {
    const { toasts } = window.useApp();
    const tone = { gold: 'bg-gold text-secondary-foreground', green: 'bg-ok text-background', red: 'bg-destructive text-background' };
    const ic = { gold: 'Sparkles', green: 'CheckCircle2', red: 'XCircle' };
    return React.createElement('div', {
      className: 'fixed top-4 left-1/2 -translate-x-1/2 z-[400] flex flex-col items-center gap-2 pointer-events-none w-full px-4',
      role: 'status', 'aria-live': 'polite',
    },
      toasts.map((t) => React.createElement('div', {
        key: t.id,
        // The stack ignores the pointer; a toast with a button takes it back, so the button can be pressed.
        className: cx('flex items-center gap-2.5 pl-3 pr-4 py-2.5 rounded-2xl text-xs font-semibold shadow-2xl slide-up max-w-sm', t.action && 'pointer-events-auto', tone[t.kind] || tone.gold),
      },
        React.createElement(Icon, { name: ic[t.kind] || 'Sparkles', size: 15 }),
        React.createElement('span', null, t.msg),
        // 44 px tall through padding; the negative margins keep the toast as slim as the others.
        t.action && React.createElement('button', {
          type: 'button', onClick: t.action.onClick, 'data-toast-action': '',
          className: 'underline font-bold ml-2 -my-2.5 -mr-2 px-2 py-3.5 min-h-[44px] rounded-xl',
        }, t.action.label))));
  }

  // ── Empty state ──
  function Empty({ icon = 'Inbox', title, sub }) {
    return React.createElement('div', { className: 'flex flex-col items-center justify-center py-16 text-center px-6' },
      React.createElement('div', { className: 'w-14 h-14 rounded-2xl bg-muted flex items-center justify-center mb-3' },
        React.createElement(Icon, { name: icon, size: 22, className: 'text-muted-foreground' })),
      React.createElement('p', { className: 'text-sm font-bold text-foreground mb-1' }, title),
      sub && React.createElement('p', { className: 'text-xs text-muted-foreground max-w-xs' }, sub));
  }

  // ── Stepper (wizard progress) ──
  function Stepper({ steps, current }) {
    return React.createElement('div', { className: 'flex items-center gap-1.5' },
      steps.map((s, i) => React.createElement('div', { key: i, className: 'flex-1 flex items-center gap-1.5' },
        React.createElement('div', {
          className: cx('h-1.5 flex-1 rounded-full transition-all', i <= current ? 'bg-gold' : 'bg-muted'),
        }))));
  }

  // The follower count a PUBLIC card or profile may show: the rounded-down bucket ("100+"), or '' for nothing.
  // Never "0 followers" and never a low number (tracker P2-08). A real listing does not carry a count yet, so
  // today this is '' everywhere; it starts showing the moment one does.
  const followerBucket = (n) => (window.MapV2 && window.MapV2.countBucket ? window.MapV2.countBucket(n) : '');

  window.UI = { followerBucket, cx, safeUrl, SocialLinks, Avatar, logoFit, SmartImage, Button, Field, Input, Textarea, Toggle, Segmented, CategoryBadge, CategoryGrid, Overlay, CloseButton, catInk, tint, TONE, MediaPicker, Toasts, Empty, Stepper, inputCls, STOCK, initials };
})();
