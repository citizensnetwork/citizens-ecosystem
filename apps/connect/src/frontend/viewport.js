// Pinch zoom (tracker R9, founder yes 2026-10-15): the website lets a citizen zoom; the Capacitor phone app keeps the
// old block (maximum-scale=1) until it has been tested on a phone. See the comment above the viewport tag in
// index.html. Was an inline script until QA plan PR F3 (2026-11-25): a file, so the CSP needs no 'unsafe-inline'.
(function () {
  try {
    var c = window.Capacitor;
    var native = (c && typeof c.isNativePlatform === 'function' && c.isNativePlatform()) || location.protocol === 'capacitor:';
    if (native) document.querySelector('meta[name="viewport"]').setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover');
  } catch (e) { /* stay zoomable */ }
})();
// The look chosen in Settings (map-v2-lib.tsx owns it: citizens-theme), set here too so the boot screen already wears
// it. With no choice stored nothing is set, and the phone's own light or dark setting decides (base.css).
(function () {
  try {
    var t = localStorage.getItem('citizens-theme');
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
  } catch (e) { /* private mode: the phone's setting */ }
})();
// fresh.js: a page the browser kept finds the newest Connect. Fetched once the page has loaded, so it takes nothing from the first button
// (e2e/cold-entry.spec.ts), and from here, not from the app: an old page whose own scripts are gone from the server needs it most.
(function () {
  try {
    window.addEventListener('load', function () {
      var s = document.createElement('script');
      s.src = 'fresh.js';
      document.head.appendChild(s);
    }, { once: true });
  } catch (e) { /* the page stays as it is */ }
})();
