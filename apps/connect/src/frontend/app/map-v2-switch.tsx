// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the ring round a Contributor's picture
//  ------------------------------------------------------------------
//  The lists and the kind switch that stood here belonged to Explore's old panel; its pull-up is explore-near.tsx since 2026-12-26.
//  Styles: assets/map-v2.css, "Explore kind switch".
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;

/**
 * A thin gold ring round a Contributor avatar when that viewer has an unread live Moment (D19 superseded 2026-12-17).
 * The pins of their places wear it too (map-v2-pins.tsx; founder, 2026-12-26). No countdown, no public view count, no timer, no animation. `on` false returns the child as it is.
 */
function Ring(props) {
  if (!props.on) return props.children;
  return h('span', { 'data-mv2': 'moment-ring' }, props.children, h('span', { 'data-mv2': 'sr' }, window.MapV2Strings.sheet.cp.momentRing));
}

export const MapV2Switch = { Ring };
window.MapV2Switch = MapV2Switch;
