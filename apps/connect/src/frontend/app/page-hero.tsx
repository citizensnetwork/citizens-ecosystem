// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the hero: one top for every page that is about somebody or something (founder, 2026-12-23).
//  ------------------------------------------------------------------
//  The Contributor's full profile had it first (contributor-profile.tsx); the Contributor portal (portal.tsx) wears the same one,
//  and any other page can. It is driven by data only: every word, picture and button comes from the caller, so nothing about one
//  kind of listing lives here, and a part with nothing in it is not drawn.
//
//    PageHero.Backdrop   the picture that fills the top of the page and fades into it. Give several layers and name the active
//                        one to change atmosphere with a soft cross-fade
//    PageHero.Hero       back button, plate with its ring, name and tick, meta line, numbers, live line, chips, words, actions.
//                        Two sizes: the page (the default) and `size: 'pull'`, the condensed one of the map's pull-up
//                        (pull-up.tsx): a smaller plate beside the name, then the buttons
//    PageHero.Plate      the square beside or above the name: a Contributor's logo, a place's category icon in its category's
//                        colour, or an event's date
//    PageHero.Switch     the pill switch under it (a real tab list: arrow keys, Home and End)
//    PageHero.Button     one of the hero's round-ended buttons: primary (gold), plain, or round (icon only)
//
//  The markup keeps the names the profile page's styles already use (cp-*, assets/map-v2.css "Contributor profile page").
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useRef } = React;
const Glyph = (props) => (window.Icon ? h(window.Icon, props) : null);

/** layers: [{ id, src, cat, of }]; active: the id of the one showing (one layer needs neither id nor active); soft: only its colours, blurred. */
interface Layer { id?: string; src?: string; cat?: unknown; of?: { category?: string; kind?: string; pageColour?: string }; focus?: import('./look').Focus | null; own?: { colour?: string; logo?: string; whole?: boolean } }
function Backdrop({ layers, active, soft }: { layers: (Layer | null | undefined | false)[]; active?: string; soft?: boolean }) {
  const list = (layers || []).filter((l): l is Layer => !!l);
  // focus: what matters in the one photo; own: { colour, logo, whole }, what stands there without a photo when they have a colour (look.tsx)
  const spot = list.length === 1 && list[0].src ? window.CCLook.focus(list[0].focus) : undefined;
  const picture = (l: Layer) => (!l.src && l.own && l.own.colour ? h(window.CCLook.Ground, l.own) : h(window.UI.SmartImage, { src: l.src || '', cat: l.cat, of: l.of, alt: '', className: 'w-full h-full' }));
  if (list.length < 2) return h('div', { 'data-mv2': 'cp-bg', 'data-soft': soft ? '' : undefined, 'data-spot': spot ? '' : undefined, style: spot, 'aria-hidden': 'true' }, list[0] ? picture(list[0]) : null);
  return h('div', { 'data-mv2': 'cp-bg', 'data-layers': '', 'aria-hidden': 'true' },
    list.map((l) => h('div', { key: l.id, 'data-mv2': 'cp-bg-layer', 'data-on': l.id === active ? '' : undefined }, picture(l))));
}

function Verified({ label, why }: { label?: any; why?: any }) {
  return h('span', { 'data-mv2': 'cp-tick', role: 'img', 'aria-label': label, title: why }, Glyph({ name: 'Check', size: 12, strokeWidth: 3 }));
}

/** A hero button. `part` is its data-mv2 name (cp-follow, cp-message ...); round = icon only, `label` is then what it is called. */
function Button({ part, icon, iconFill, label, onClick, primary, round, pressed, href }: { part?: string; icon?: string; iconFill?: string; label: string; onClick: Fn; primary?: boolean; round?: boolean; pressed?: any; href?: any }) {
  const own = {
    'data-mv2': part || 'cp-action', 'data-primary': primary ? '' : undefined, 'data-round': round && !part ? '' : undefined,
    'aria-pressed': pressed === undefined ? undefined : (pressed ? 'true' : 'false'),
    'aria-label': round ? label : undefined, title: round ? label : undefined, onClick,
  };
  const inside = [icon ? h(window.Icon, Object.assign({ key: 'i', name: icon, size: 16 }, iconFill ? { fill: iconFill } : null)) : null, round ? null : label];
  return href ? h('a', Object.assign({ href }, own), ...inside) : h('button', Object.assign({ type: 'button' }, own), ...inside);
}

/** logo: { src, name, fit, size } | plate: { icon } | { day, month }. The colour of an icon or a date is --cat-c, from data-cat around it. */
function Plate({ logo, plate, ring, live, onFace }: { logo: any; plate: any; ring?: import('./moments-lib').Ring; live: any; onFace?: { label: string; onClick: () => void } | null }) {
  const face = plate && plate.icon ? h('span', { 'data-mv2': 'cp-plate', 'data-kind': 'icon' }, Glyph({ name: plate.icon, size: 36 }))
    : plate && plate.day ? h('span', { 'data-mv2': 'cp-plate', 'data-kind': 'day' }, h('b', null, plate.day), h('span', null, plate.month))
    : h(window.MapV2Switch.Ring, { on: ring },
      h(window.UI.Avatar, { src: logo.src, name: logo.name, size: logo.size || 88, rounded: 'xl', fit: logo.fit }));
  return h('div', { 'data-mv2': 'cp-logo', 'data-live': live ? '' : undefined, 'aria-hidden': plate ? 'true' : undefined },
    onFace ? h('button', { type: 'button', 'data-mv2': 'cp-face', 'aria-haspopup': 'dialog', 'aria-label': onFace.label, onClick: onFace.onClick }, face) : face,
    live && live.icon ? h('span', { 'data-mv2': 'cp-logo-live', 'aria-hidden': 'true' }, Glyph({ name: live.icon, size: 18 })) : null);
}

/** Who runs it: their small picture and name. With no onClick (nobody in the directory) it is plain text. */
function By({ word, name, src, fit, label, onClick, owner, ring }: { word?: any; name?: any; src?: any; fit?: any; label?: any; onClick?: any; owner?: any; ring?: import('./moments-lib').Ring }) {
  const inside = [h(window.MapV2Switch.Ring, { key: 'a', on: ring }, h(window.UI.Avatar, { src: src || '', name, size: 24, rounded: 'full', fit })), h('span', { key: 'n' }, word + ' ', h('b', null, name))];
  return onClick
    ? h('button', { type: 'button', 'data-mv2': 'cp-by', 'data-link': '', 'data-owner': owner, 'aria-label': label, onClick }, inside)
    : h('p', { 'data-mv2': 'cp-by' }, inside);
}

/**
 * back      { label, onClick } or null
 * logo      { src, name, fit }
 * plate     { icon } or { day, month } instead of a logo
 * by        { word, name, src, fit, label, onClick, owner, ring } or null: who runs it; ring: they have a Moment up
 * ring      the ring of a live Moment: 'new' (gold), 'seen' (grey) or none
 * onFace    { label, onClick } or null: a press on the logo (moment-view.tsx)
 * live      { text, icon } or null: a green ring round the logo broken by the icon, and the text as the live line
 * title, verified ({ label, why } or null), note (a line under the name)
 * meta      [{ id, text, part }]     kind, category, area
 * facts     [{ id, text, part }]     the numbers
 * chips     [{ id, icon, label, part }]
 * words     the description
 * links     what stands under the words: the icons of their accounts
 * tools     round buttons at the top right, across from Back
 * actions   what to draw in the button row (PageHero.Button, or a caller's own)
 * tiles     the four equal buttons (ListingActions.Tiles) instead of a button row
 */
function Hero(props) {
  const { back, logo, plate, by, ring, live, title, verified, note, words, links } = props;
  const tools = (props.tools || []).filter(Boolean);
  const meta = (props.meta || []).filter((m) => m && m.text);
  const facts = (props.facts || []).filter((f) => f && f.text);
  const chips = (props.chips || []).filter(Boolean);
  const actions = (props.actions || []).filter(Boolean);
  const line = h('p', { 'data-mv2': 'cp-meta' }, meta.map((m) => h('span', { key: m.id, 'data-mv2': m.part || 'cp-' + m.id }, m.text)));
  const now = live && live.text ? h('p', { 'data-mv2': 'live-line' }, h('i', { 'aria-hidden': 'true' }), live.text) : null;
  const tick = verified ? h(Verified, verified) : null;
  const who = by && by.name ? h(By, by) : null;
  return h(React.Fragment, null,
    back ? h('button', { type: 'button', 'data-mv2': 'cp-back', 'aria-label': back.label, onClick: back.onClick }, Glyph({ name: 'ArrowLeft', size: 18 })) : null,
    h('header', { 'data-mv2': 'cp-hero' },
      tools.length ? h('div', { 'data-mv2': 'cp-tools' }, ...tools) : null,
      h(Plate, { logo, plate, ring, live, onFace: props.onFace })),
    h('div', { 'data-mv2': 'cp-head' },
      h('div', { 'data-mv2': 'cp-title' }, h('h1', null, title), tick),
      note || null,
      line,
      facts.length ? h('p', { 'data-mv2': 'cp-facts' }, facts.map((f) => h('span', { key: f.id, 'data-mv2': f.part }, f.text))) : null,
      now, who,
      chips.map((c) => h('span', { key: c.id, 'data-mv2': c.part || 'collab-chip' }, Glyph({ name: c.icon, size: 14, 'aria-hidden': true }), c.label)),
      words ? h('p', { 'data-mv2': 'cp-bio' }, words) : null, links || null,
      props.tiles || null,
      actions.length ? h('div', { 'data-mv2': 'cp-actions' }, ...actions) : null));
}

/** items: [{ id, label, count }]; idPrefix names the tabs and their panel for assistive technology. */
function Switch({ items, active, onPick, label, idPrefix, panelId, sticky }: { items: any; active: string; onPick: Fn; label: string; idPrefix: string; panelId: string; sticky?: boolean }) {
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

export const PageHero = { Backdrop, Hero, Plate, Switch, Button };
window.PageHero = PageHero;
