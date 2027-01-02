// MapLibre GL, loaded on demand (QA plan PR F1, founder yes 2026-11-25). The 294 KB module used to load with the page
// and competed with the sign-in landing on a slow phone connection. Now it is imported when the map first asks
// (window.ccLoadMaplibre, called by whenMaplibreReady in app/map.tsx) or once the page has loaded, whichever comes
// first. It still ends as window.maplibregl, which every map call site already waits for.
//
// An external module, not an inline one, so the page needs no inline script for it (the CSP, PR F3). The import is
// relative to this file, so it resolves under the base path (/citizens/connect/) like everything else.
//
// Its stylesheet comes with it: a visitor's first button waited for those 10 KB too (e2e/cold-entry.spec.ts). It goes
// in before the page's own stylesheet, where its link stood, so our rules still win over MapLibre's.
let loading = null;

function dress() {
  return new Promise((done) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('./vendor/maplibre-gl/maplibre-gl.css', import.meta.url).href;
    link.onload = done;
    link.onerror = () => {
      link.remove(); // the map still works without it
      done();
    };
    document.head.insertBefore(link, document.head.querySelector('link[rel="stylesheet"]'));
  });
}

function loadMaplibre() {
  if (!loading) {
    loading = Promise.all([import('./vendor/maplibre-gl/maplibre-gl.mjs'), dress()]).then(
      ([maplibregl]) => {
        window.maplibregl = maplibregl;
        return maplibregl;
      },
      (error) => {
        loading = null; // a failed fetch (a dropped connection) may be retried on the next ask
        throw error;
      },
    );
  }
  return loading;
}

window.ccLoadMaplibre = loadMaplibre;
if (document.readyState === 'complete') loadMaplibre().catch(() => {});
else window.addEventListener('load', () => loadMaplibre().catch(() => {}), { once: true });
