// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the hero: one top for every page that is about somebody or something (founder, 2026-12-23).
//  ------------------------------------------------------------------
//  The Contributor's full profile had it first (contributor-profile.jsx); the Contributor portal (portal.jsx) wears the same one,
//  and any other page can. It is driven by data only: every word, picture and button comes from the caller, so nothing about one
//  kind of listing lives here, and a part with nothing in it is not drawn.
//
//    PageHero.Backdrop   the picture that fills the top of the page and fades into it. Give several layers and name the active
//                        one to change atmosphere with a soft cross-fade
//    PageHero.Hero       back button, logo with its ring, name and tick, meta line, numbers, live line, chips, words, actions
//    PageHero.Switch     the pill switch under it (a real tab list: arrow keys, Home and End)
//    PageHero.Button     one of the hero's round-ended buttons: primary (gold), plain, or round (icon only)
//
//  The markup keeps the names the profile page's styles already use (cp-*, assets/map-v2.css "Contributor profile page").
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const { useRef } = React;
  const Glyph = (props) => (window.Icon ? h(window.Icon, props) : null);

  /** layers: [{ id, src, cat }]; active: the id of the one showing (one layer needs neither id nor active). */
  function Backdrop({ layers, active }) {
    const list = (layers || []).filter(Boolean);
    const picture = (l) => h(window.UI.SmartImage, { src: l.src, cat: l.cat, alt: '', className: 'w-full h-full' });
    if (list.length < 2) return h('div', { 'data-mv2': 'cp-bg', 'aria-hidden': 'true' }, list[0] ? picture(list[0]) : null);
    return h('div', { 'data-mv2': 'cp-bg', 'data-layers': '', 'aria-hidden': 'true' },
      list.map((l) => h('div', { key: l.id, 'data-mv2': 'cp-bg-layer', 'data-on': l.id === active ? '' : undefined }, picture(l))));
  }

  function Verified({ label, why }) {
    return h('span', { 'data-mv2': 'cp-tick', role: 'img', 'aria-label': label, title: why }, Glyph({ name: 'Check', size: 12, strokeWidth: 3 }));
  }

  /** A hero button. `part` is its data-mv2 name (cp-follow, cp-message ...); round = icon only, `label` is then what it is called. */
  function Button({ part, icon, iconFill, label, onClick, primary, round, pressed, href }) {
    const own = {
      'data-mv2': part || 'cp-action', 'data-primary': primary ? '' : undefined, 'data-round': round && !part ? '' : undefined,
      'aria-pressed': pressed === undefined ? undefined : (pressed ? 'true' : 'false'),
      'aria-label': round ? label : undefined, title: round ? label : undefined, onClick,
    };
    const inside = [icon ? h(window.Icon, Object.assign({ key: 'i', name: icon, size: 16 }, iconFill ? { fill: iconFill } : null)) : null, round ? null : label];
    return href ? h('a', Object.assign({ href }, own), ...inside) : h('button', Object.assign({ type: 'button' }, own), ...inside);
  }

  /**
   * back      { label, onClick } or null
   * logo      { src, name, fit }
   * ring      true: the gold ring of a live Moment
   * live      { text, icon } or null: a green ring round the logo broken by the icon, and the text as the live line
   * title, verified ({ label, why } or null), note (a line under the name)
   * meta      [{ id, text }]           kind, category, area
   * facts     [{ id, text, part }]     the numbers
   * chips     [{ id, icon, label, part }]
   * words     the description
   * actions   what to draw in the button row (PageHero.Button, or a caller's own)
   */
  function Hero(props) {
    const { back, logo, ring, live, title, verified, note, words } = props;
    const meta = (props.meta || []).filter((m) => m && m.text);
    const facts = (props.facts || []).filter((f) => f && f.text);
    const chips = (props.chips || []).filter(Boolean);
    const actions = (props.actions || []).filter(Boolean);
    return h(React.Fragment, null,
      back ? h('button', { type: 'button', 'data-mv2': 'cp-back', 'aria-label': back.label, onClick: back.onClick }, Glyph({ name: 'ArrowLeft', size: 18 })) : null,
      h('header', { 'data-mv2': 'cp-hero' },
        h('div', { 'data-mv2': 'cp-logo', 'data-live': live ? '' : undefined },
          h(window.MapV2Switch.Ring, { on: ring === true },
            h(window.UI.Avatar, { src: logo.src, name: logo.name, size: 88, rounded: 'xl', fit: logo.fit })),
          live && live.icon ? h('span', { 'data-mv2': 'cp-logo-live', 'aria-hidden': 'true' }, Glyph({ name: live.icon, size: 18 })) : null)),
      h('div', { 'data-mv2': 'cp-head' },
        h('div', { 'data-mv2': 'cp-title' }, h('h1', null, title), verified ? h(Verified, verified) : null),
        note || null,
        h('p', { 'data-mv2': 'cp-meta' }, meta.map((m) => h('span', { key: m.id, 'data-mv2': 'cp-' + m.id }, m.text))),
        facts.length ? h('p', { 'data-mv2': 'cp-facts' }, facts.map((f) => h('span', { key: f.id, 'data-mv2': f.part }, f.text))) : null,
        live && live.text ? h('p', { 'data-mv2': 'live-line' }, h('i', { 'aria-hidden': 'true' }), live.text) : null,
        chips.map((c) => h('span', { key: c.id, 'data-mv2': c.part || 'collab-chip' }, Glyph({ name: c.icon, size: 14, 'aria-hidden': true }), c.label)),
        words ? h('p', { 'data-mv2': 'cp-bio' }, words) : null,
        actions.length ? h('div', { 'data-mv2': 'cp-actions' }, ...actions) : null));
  }

  /** items: [{ id, label, count }]; idPrefix names the tabs and their panel for assistive technology. */
  function Switch({ items, active, onPick, label, idPrefix, panelId, sticky }) {
    const refs = useRef({});
    const ids = items.map((t) => t.id);
    const onKey = (e) => {
      const i = ids.indexOf(active);
      let n = -1;
      if (e.key === 'ArrowRight') n = (i + 1) % ids.length;
      else if (e.key === 'ArrowLeft') n = (i - 1 + ids.length) % ids.length;
      else if (e.key === 'Home') n = 0;
      else if (e.key === 'End') n = ids.length - 1;
      if (n < 0) return;
      e.preventDefault();
      onPick(ids[n]);
      if (refs.current[ids[n]]) refs.current[ids[n]].focus();
    };
    return h('div', { 'data-mv2': 'cp-tabs', 'data-sticky': sticky ? '' : undefined, role: 'tablist', 'aria-label': label, onKeyDown: onKey },
      items.map((t) => h('button', {
        key: t.id, type: 'button', role: 'tab', id: idPrefix + '-tab-' + t.id, 'data-tab': t.id,
        'aria-selected': t.id === active ? 'true' : 'false', 'aria-controls': panelId,
        tabIndex: t.id === active ? 0 : -1, ref: (el) => { refs.current[t.id] = el; }, onClick: () => onPick(t.id),
      }, t.label, t.count ? h('span', { 'data-mv2': 'cp-tab-count' }, t.count) : null)));
  }

  window.PageHero = { Backdrop, Hero, Switch, Button };
})();
