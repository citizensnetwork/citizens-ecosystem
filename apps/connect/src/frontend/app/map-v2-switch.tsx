// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the ring round a Contributor's picture
//  ------------------------------------------------------------------
//  The lists and the kind switch that stood here belonged to Explore's old panel; its pull-up is explore-near.tsx since 2026-12-26.
//  Styles: assets/map-v2.css, "Explore kind switch".
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;

/**
 * A thin ring round a picture while a Moment is up: gold when this viewer has something to see, grey once they have (founder, 2026-12-27). The pins
 * wear the same (map-v2-pins.tsx). No countdown, no public view count, no timer, no animation. Nothing up returns the child as it is.
 */
function Ring({ on, children }: { on?: import('./moments-lib').Ring; children?: React.ReactNode }) {
  if (!on) return children;
  return h('span', { 'data-mv2': 'moment-ring', 'data-seen': on === 'seen' ? '' : undefined }, children, h('span', { 'data-mv2': 'sr' }, window.MapV2Strings.ex.moment.ring[on]));
}

export const MapV2Switch = { Ring };
window.MapV2Switch = MapV2Switch;
