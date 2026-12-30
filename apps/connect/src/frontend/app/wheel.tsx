// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the crown and its wheel, wherever something is on its way (founder, 2026-12-30)
//  ------------------------------------------------------------------
//  "Instead use the loading wheel with crown": the one people know from before the landing screen (LoadingSplash, auth.tsx), in the room
//  the thing itself will take. What stands around it, a header with its X, stays where it is.
//
//    <CrownWheel label />    fills the room it is given. The label is only said, never shown
//    Marks                   the crown over the wheel, for a screen that says for itself what it waits for
//
//  In the first script, because later.tsx shows it while the other scripts are fetched. Styles: assets/map-v2.css. Public surface: window.CrownWheel.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;

function Marks({ size }: { size: number }) {
  return h(React.Fragment, null, h(window.CrownMark, { size }), h('i', { className: 'spin', 'data-mv2': 'wheel-ring', 'aria-hidden': true }));
}
function CrownWheel({ label, size = 56 }: { label: string; size?: number }) {
  return h('div', { 'data-mv2': 'wheel', role: 'status', 'aria-label': label }, h(Marks, { size }));
}
CrownWheel.Marks = Marks;

window.CrownWheel = CrownWheel;
export { CrownWheel };
