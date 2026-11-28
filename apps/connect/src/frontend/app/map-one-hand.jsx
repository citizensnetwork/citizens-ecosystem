// ════════════════════════════════════════════════════════════════════
//  One-hand mode (INNOV-02, founder's design of 2026-11-28): an extra way to move the map with one thumb, switched on in
//  Settings (off by default) and kept on this device, like the theme. A round pad on the thumb's side moves the map (the
//  further the knob is pushed, the faster), a slim pill beside it zooms (drag it, or tap + / −), and a tap on the knob
//  brings the map back to where you are (or the city you are looking at). The map's own drag, pinch and keyboard keep
//  working; the pad only adds a way.
//
//  Moving the map: every frame re-aims ONE camera ease that shares an easeId, so MapLibre fires one movestart and one
//  moveend per hold, like a finger drag (the map's moveend listeners, the area memory and the Online globe among them,
//  must never run per frame). The knob follows the thumb through a style write, not a React render.
// ════════════════════════════════════════════════════════════════════
(function () {
  const { useState, useEffect, useRef } = React;
  const h = React.createElement;
  const Icon = window.Icon;

  const KEY = 'cc_one_hand';
  const EVENT = 'cc-one-hand';
  const EASE_ID = 'cc-one-hand';
  const RADIUS = 24;          // px the knob may travel from the centre (ring 92 px, knob 44 px; the pill's circle the same)
  const DEAD = 7;             // px around the centre that do nothing: a resting thumb never drifts the map
  // Speed follows how far the thumb is from the centre (founder, 2026-11-28): inside the ring it runs from just below
  // moderate up to moderate; once the knob reaches the edge it steps up to a bit faster.
  const PACE_LOW = 0.7;       // just past the dead zone, as a share of moderate
  const PACE_EDGE = 1.35;     // at the edge of the ring (or past it), as a share of moderate
  const PAN_MOD = 0.6;        // px per ms at moderate (about half a phone screen a second)
  const ZOOM_MOD = 0.0012;    // zoom levels per ms at moderate (just over one level a second)
  const LEAD = 140;           // ms each re-aimed ease runs ahead; the next frame re-aims it, the last one glides to a stop
  const KEY_STEP = 120;       // px an arrow key moves the map
  const TAP_MS = 350;         // a press shorter than this that never left the dead zone is a tap
  const STRINGS = {
    group: 'One-hand map control',
    knob: 'Bring the map back to where you are. Arrow keys move the map.',
    zoom: 'Zoom. Pull up to zoom in, down to zoom out. Up and down arrow keys zoom one level.',
  };

  // ── the preference (this device only) ─────────────────────────────
  const DEFAULT = { on: false, hand: 'right' };
  function clean(v) {
    const p = v && typeof v === 'object' ? v : {};
    return { on: p.on === true, hand: p.hand === 'left' ? 'left' : 'right' };
  }
  function readPref() {
    try {
      const raw = window.localStorage && window.localStorage.getItem(KEY);
      return raw ? clean(JSON.parse(raw)) : Object.assign({}, DEFAULT);
    } catch (e) { return Object.assign({}, DEFAULT); }
  }
  function setPref(next) {
    const p = clean(Object.assign(readPref(), next));
    try { if (window.localStorage) window.localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* private mode: this visit only */ }
    memo = p;
    window.dispatchEvent(new Event(EVENT));
    return p;
  }
  let memo = null;
  function usePref() {
    const [p, setP] = useState(() => memo || (memo = readPref()));
    useEffect(() => {
      const sync = () => setP(memo || readPref());
      window.addEventListener(EVENT, sync);
      return () => window.removeEventListener(EVENT, sync);
    }, []);
    return p;
  }

  // ── pure helpers (unit-tested: src/__tests__/frontend/mapOneHand.test.ts) ─────────────────────────────
  /** Where the knob sits for a thumb at (dx, dy) from the centre, which way it points, and how hard (0 to 1). */
  /**
   * How fast, as a share of moderate, for a thumb `d` px from the centre: nothing in the dead zone, PACE_LOW rising
   * evenly to moderate (1) across the ring, and PACE_EDGE once the knob is at the edge.
   */
  function pace(d, radius, dead) {
    const r = radius || RADIUS;
    const z = dead === undefined ? DEAD : dead;
    if (!(d > z)) return 0;
    if (d >= r) return PACE_EDGE;
    return PACE_LOW + (1 - PACE_LOW) * ((d - z) / (r - z));
  }
  /** Where the knob sits for a thumb at (dx, dy) from the centre, which way it points, and how fast (a share of moderate). */
  function stick(dx, dy, radius, dead) {
    const r = radius || RADIUS;
    const d = Math.hypot(dx, dy);
    if (!(d > 0)) return { x: 0, y: 0, ux: 0, uy: 0, power: 0 };
    const k = Math.min(1, r / d);
    return { x: dx * k, y: dy * k, ux: dx / d, uy: dy / d, power: pace(d, r, dead) };
  }
  /** The pixels to aim the next ease at, for a push held for `ms`. */
  function panAim(s, ms) {
    const px = PAN_MOD * s.power * ms;
    return [s.ux * px, s.uy * px];
  }
  /** The zoom change to aim at for a pull of the pill's circle `dy` px from its centre (up zooms in). */
  function zoomAim(dy, radius, ms) {
    return -Math.sign(dy) * ZOOM_MOD * pace(Math.abs(dy), radius || RADIUS, DEAD) * ms;
  }
  /** The city nearest a point, within about 50 km; null when there is none. */
  function nearestCity(lat, lng, cities) {
    let best = null;
    let bestD = 0.45 * 0.45;
    (cities || []).forEach((c) => {
      const d = (c.lat - lat) * (c.lat - lat) + (c.lng - lng) * (c.lng - lng);
      if (d < bestD) { bestD = d; best = c; }
    });
    return best;
  }

  // ── the map ─────────────────────────────
  const map = () => window.__ccMap || null;
  const linear = (t) => t;
  const byPerson = { originalEvent: {} };   // the map treats it as the person's move: auto-framing never undoes it
  function aimPan(offset, first) {
    const m = map();
    if (!m) return;
    m.panBy(offset, { duration: LEAD, easing: linear, easeId: EASE_ID, essential: true, noMoveStart: !first }, byPerson);
  }
  function aimZoom(delta, first) {
    const m = map();
    if (!m) return;
    const z = Math.max(m.getMinZoom(), Math.min(m.getMaxZoom(), m.getZoom() + delta));
    m.easeTo({ zoom: z, duration: LEAD, easing: linear, easeId: EASE_ID, essential: true, noMoveStart: !first }, byPerson);
  }
  function step(dir) {
    const m = map();
    if (!m) return;
    if (dir === 'in') m.zoomIn({}, byPerson);
    else if (dir === 'out') m.zoomOut({}, byPerson);
  }
  function recenter(view) {
    const m = map();
    if (!m) return;
    const dur = window.MapV2 && window.MapV2.dur ? window.MapV2.dur('slow') : 400;
    const v = view || {};
    if (v.user && Number.isFinite(v.user.lat) && Number.isFinite(v.user.lng)) {
      m.easeTo({ center: [v.user.lng, v.user.lat], zoom: Math.max(m.getZoom(), 14), duration: dur }, byPerson);
      return;
    }
    const c = m.getCenter();
    const cities = window.ConnectChrome && window.ConnectChrome.CITIES;
    const city = nearestCity(c.lat, c.lng, cities);
    if (city) m.easeTo({ center: [city.lng, city.lat], zoom: Math.max(m.getZoom(), 11), duration: dur }, byPerson);
    // One-hand mode hides the map's own locate button (founder, 2026-11-28), so this tap does its job: it asks the
    // map's locate control, which brings the map to the person once the phone answers (and asks permission the first
    // time, exactly as that button did). Until it answers, or if it cannot, the map rests on the city.
    const locate = m.getContainer && m.getContainer().querySelector('.maplibregl-ctrl-geolocate');
    if (locate && !locate.disabled) locate.click();
  }

  /**
   * A press-and-hold that re-aims every frame. `aim(first)` is called once per frame while held; `end()` on release.
   * Returns pointer handlers for the element that owns the gesture.
   */
  function useHold({ onMove, onTap, onEnd, aim }) {
    const press = useRef(null);
    const frame = useRef(0);
    const stop = () => {
      if (frame.current) window.cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
    useEffect(() => stop, []);
    const loop = () => {
      const p = press.current;
      if (!p) { frame.current = 0; return; }
      // nothing moves until the press is a drag (past the dead zone from where it landed) or a hold: a tap stays a tap
      const ready = p.far || window.performance.now() - p.t >= TAP_MS;
      if (ready && aim(p, !p.moved)) p.moved = true;
      frame.current = window.requestAnimationFrame(loop);
    };
    return {
      onPointerDown: (e) => {
        if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
        const r = e.currentTarget.getBoundingClientRect();
        press.current = {
          id: e.pointerId, cx: r.left + r.width / 2, cy: r.top + r.height / 2, half: r.height / 2, sx: e.clientX, sy: e.clientY,
          dx: 0, dy: 0, t: e.timeStamp, far: false, moved: false, target: e.target,
        };
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* not capturable */ }
        e.preventDefault();   // keep the page from scrolling or selecting under the thumb
        onMove(press.current, e);
        stop();
        frame.current = window.requestAnimationFrame(loop);
      },
      onPointerMove: (e) => {
        const p = press.current;
        if (!p || p.id !== e.pointerId) return;
        if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > DEAD) p.far = true;
        onMove(p, e);
      },
      onPointerUp: (e) => {
        const p = press.current;
        if (!p || p.id !== e.pointerId) return;
        press.current = null;
        stop();
        if (!p.far && e.timeStamp - p.t < TAP_MS) onTap(p);
        onEnd();
      },
      onPointerCancel: () => { press.current = null; stop(); onEnd(); },
    };
  }

  function Pad({ hand, view }) {
    const knob = useRef(null);
    const [held, setHeld] = useState('');
    const place = (x, y) => { if (knob.current) knob.current.style.transform = 'translate(' + x + 'px, ' + y + 'px)'; };

    const pad = useHold({
      onMove: (p, e) => {
        p.dx = e.clientX - p.cx;
        p.dy = e.clientY - p.cy;
        const s = stick(p.dx, p.dy);
        p.s = s;
        place(s.x, s.y);
        if (held !== 'pad') setHeld('pad');
      },
      aim: (p, first) => {
        const s = p.s;
        if (!s || !(s.power > 0)) return false;
        aimPan(panAim(s, LEAD), first);
        return true;
      },
      onTap: (p) => { if (knob.current && knob.current.contains(p.target)) recenter(view ? view() : null); },
      onEnd: () => { place(0, 0); setHeld(''); },
    });
    const zknob = useRef(null);
    const slide = (y) => { if (zknob.current) zknob.current.style.transform = 'translateY(' + y + 'px)'; };
    const pill = useHold({
      onMove: (p, e) => {
        p.dy = e.clientY - p.cy;
        slide(Math.max(-RADIUS, Math.min(RADIUS, p.dy)));
        if (held !== 'zoom') setHeld('zoom');
      },
      aim: (p, first) => {
        const d = zoomAim(p.dy, p.half, LEAD);
        if (!d) return false;
        aimZoom(d, first);
        return true;
      },
      // a tap above the circle zooms in one level, below it out (each half is a full-size target); a tap on the circle does nothing
      onTap: (p) => {
        if (zknob.current && zknob.current.contains(p.target)) return;
        const off = p.sy - p.cy;
        if (Math.abs(off) > DEAD) step(off < 0 ? 'in' : 'out');
      },
      onEnd: () => { slide(0); setHeld(''); },
    });
    const onZoomKey = (e) => {
      const k = e.key;
      if (k === 'ArrowUp' || k === '+' || k === '=') { e.preventDefault(); step('in'); }
      else if (k === 'ArrowDown' || k === '-' || k === '_') { e.preventDefault(); step('out'); }
    };

    const onKey = (e) => {
      const k = e.key;
      const by = { ArrowUp: [0, -KEY_STEP], ArrowDown: [0, KEY_STEP], ArrowLeft: [-KEY_STEP, 0], ArrowRight: [KEY_STEP, 0] }[k];
      const m = map();
      if (by && m) { e.preventDefault(); m.panBy(by, { duration: 200 }, byPerson); return; }
      if (k === '+' || k === '=') { e.preventDefault(); step('in'); return; }
      if (k === '-' || k === '_') { e.preventDefault(); step('out'); }
    };

    return h('div', { 'data-mv2': 'one-hand', 'data-hand': hand === 'left' ? 'left' : 'right', 'data-held': held || undefined, role: 'group', 'aria-label': STRINGS.group },
      h('div', Object.assign({ 'data-mv2': 'oh-pad' }, pad),
        h('button', {
          ref: knob, type: 'button', 'data-mv2': 'oh-knob', 'aria-label': STRINGS.knob, onKeyDown: onKey,
          // a finger's tap is handled by the hold (the pad holds the pointer); a keyboard press arrives as a click with no detail
          onClick: (e) => { if (e.detail === 0) recenter(view ? view() : null); },
        }, Icon ? h(Icon, { name: 'LocateFixed', size: 18 }) : null)),
      // the zoom pill: a circle pulled up (in) or down (out), faster the further it is pulled, springing back on release
      h('div', Object.assign({ 'data-mv2': 'oh-zoom' }, pill),
        h('span', { 'data-mv2': 'oh-step', 'data-zoom': 'in', 'aria-hidden': 'true' }, Icon ? h(Icon, { name: 'Plus', size: 14 }) : '+'),
        h('button', {
          ref: zknob, type: 'button', 'data-mv2': 'oh-zknob', 'aria-label': STRINGS.zoom, onKeyDown: onZoomKey,
        }),
        h('span', { 'data-mv2': 'oh-step', 'data-zoom': 'out', 'aria-hidden': 'true' }, Icon ? h(Icon, { name: 'Minus', size: 14 }) : '−')));
  }

  window.MapOneHand = { Pad, usePref, readPref, setPref, pace, stick, panAim, zoomAim, nearestCity, KEY, RADIUS, DEAD, PACE_LOW, PACE_EDGE };
})();
