// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — which one: their main page, or one of their places (founder, 2026-12-30)
//  ------------------------------------------------------------------
//  "Some orgs may have only 1 location, but could also have even up to 50. Design needs to be simple and obvious, but also scalable."
//
//    WhichOne     their main page under its own name, their places under theirs. A few places stand side by side; more than that are one line
//                 with the chosen one on it, and a press opens the list. Without a place there is nothing to choose, and nothing is drawn
//    List         every place by name, to search once there are many. One to pick, or several to tick
//    tellApart    a place often has the name of its organisation, or of another place: then its area goes with it
//
//  Words: MapV2Strings.which. Styles: assets/create.css, "Which one". Public surface: window.WhichOne.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useMemo } = React;
const K = window.PortalKit;
const { Chip } = window.WizardKit;
const W = () => window.MapV2Strings.which;
const Glyph = (p: { name: string; size?: number }) => h(window.Icon, { ...p, 'aria-hidden': true });

const SIDE_BY_SIDE = 5;           // places that stand as pills; more than that open as a list

/** An organisation or a place, as the app holds it. */
export interface Named { id: string; name: string; address?: string; location?: string; coverPhoto?: string; logo?: string; status?: string }

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const areaOf = (x: Named): string => window.ExploreLib.areaName(x.address || x.location || '') || '';
/** Its name, with its area behind it when another in the list is called the same. */
function tellApart(x: Named, all: Named[]): string {
  const area = areaOf(x);
  return area && all.some((y) => y.id !== x.id && plain(y.name) === plain(x.name)) ? x.name + ', ' + area : x.name;
}
/** The ones somebody still has, by name. */
const inOrder = <T extends Named>(places: T[]): T[] => places.filter((p) => p.status !== 'cancelled').sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }) || areaOf(a).localeCompare(areaOf(b)));

interface ListProps { places: Named[]; on: string[]; pick: (id: string) => void; several?: boolean }
function List({ places, on, pick, several }: ListProps) {
  const N = W();
  const [text, setText] = useState('');
  const all = useMemo(() => inOrder(places), [places]);
  const words = plain(text).split(/\s+/).filter(Boolean);
  const found = all.filter((p) => { const at = plain(p.name + ' ' + (p.address || '')); return words.every((w) => at.indexOf(w) !== -1); });
  return h('div', { 'data-mv2': 'wo-all', 'data-many': all.length > SIDE_BY_SIDE ? '' : undefined },
    all.length > SIDE_BY_SIDE ? h('input', { 'data-mv2': 'wz-field', type: 'search', value: text, placeholder: N.find, 'aria-label': N.find, onChange: (e: { target: { value: string } }) => setText(e.target.value) }) : null,
    h('ul', { 'data-mv2': 'wo-list', role: 'list' }, found.map((p) => {
      const picked = on.indexOf(p.id) !== -1;
      const photo = window.UI.safeUrl(p.logo || p.coverPhoto || '');
      return h('li', { key: p.id }, h('button', { type: 'button', 'data-which': p.id, ...(several ? { role: 'checkbox', 'aria-checked': picked ? 'true' as const : 'false' as const } : { 'aria-pressed': picked ? 'true' as const : 'false' as const }), onClick: () => pick(p.id) },
        h('span', { 'data-mv2': 'wo-pic' }, photo ? h('img', { src: photo, alt: '', loading: 'lazy' }) : h(Glyph, { name: 'MapPin', size: 20 })),
        h('span', { 'data-mv2': 'wo-words' }, h('b', null, p.name), p.address ? h('small', null, p.address) : null),
        h('i', { 'data-mv2': 'wo-tick', 'data-several': several ? '' : undefined }, picked ? h(Glyph, { name: 'Check', size: 16 }) : null)));
    })),
    found.length ? null : h('p', { 'data-mv2': 'wz-fine', role: 'status' }, N.none));
}

interface WhichProps { page: Named | null; places: Named[]; on: string; pick: (kind: 'contributor' | 'place', id: string) => void }
function WhichOne({ page, places, on, pick }: WhichProps) {
  const N = W();
  const [open, setOpen] = useState(false);
  const mine = useMemo(() => inOrder(places), [places]);
  if (!mine.length) return null;
  const everyone: Named[] = (page ? [page] : []).concat(mine);
  const here = mine.find((p) => p.id === on);
  const go = (kind: 'contributor' | 'place', id: string) => { setOpen(false); if (id !== on) pick(kind, id); };
  return h('div', { 'data-mv2': 'wo', role: 'group', 'aria-label': N.label },
    page ? h('section', { 'aria-label': N.page }, h('h3', null, N.page),
      h('div', { 'data-mv2': 'wz-row' }, h(Chip, { label: page.name, icon: 'House', on: page.id === on, go: () => go('contributor', page.id), hook: { 'data-whose': page.id } }))) : null,
    h('section', { 'aria-label': N.places }, h('h3', null, N.places),
      mine.length <= SIDE_BY_SIDE ? h('div', { 'data-mv2': 'wz-row' }, mine.map((p) => h(Chip, { key: p.id, label: tellApart(p, everyone), icon: 'MapPin', on: p.id === on, go: () => go('place', p.id), hook: { 'data-whose': p.id } })))
        : h('button', { type: 'button', 'data-mv2': 'wo-open', 'data-on': here ? '' : undefined, 'aria-haspopup': 'dialog', onClick: () => setOpen(true) },
          h(Glyph, { name: 'MapPin', size: 18 }), h('span', null, here ? tellApart(here, everyone) : N.choose), h('small', null, N.many(mine.length)), h(Glyph, { name: 'ChevronDown', size: 18 }))),
    open ? h(K.Pull, { title: N.choose, over: true, onClose: () => setOpen(false) }, h(List, { places: mine, on: [on], pick: (id) => go('place', id) })) : null);
}
WhichOne.List = List;
WhichOne.tellApart = tellApart;
WhichOne.inOrder = inOrder;

window.WhichOne = WhichOne;
export { WhichOne };
