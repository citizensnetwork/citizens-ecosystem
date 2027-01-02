// Always the newest Connect (founder, 2027-01-02: "I sometimes see the old Connect page showing up on screen").
//
// A browser may show a page it kept without asking for the new one: after Back from another site or app, when it reopens a tab, or when the app was
// never closed. So each time Connect opens or comes back, this asks for version.json (a few bytes; scripts/page-version.js writes it and the page's own
// <meta name="cc-version">). Another version there: the page loads again, on the same screen.
//
// Never under somebody's hands. It waits while
//   - they have pressed or typed something since they arrived. Then it goes with their next screen, or the next time they come back;
//   - a dialog, a pull-up or a form is open (each puts a { guard } step in the history: store.tsx, registerBackGuard);
//   - something they typed or picked is still there, or is kept for them (useKept, kept-lib.tsx);
//   - something is being sent or saved, a sign-in is being finished, or a video or recording plays.
// It asks once a minute at most and never loads twice for one version within ten minutes, so a server that is behind cannot make a page go round and
// round. No connection, no session storage, or a page run from source (no version): nothing happens.
//
// A file of its own, not part of the app: an old page whose own scripts are gone from the server still gets to the new one.
(function () {
  var ASK_EVERY = 60 * 1000;
  var SAME_VERSION_AGAIN = 10 * 60 * 1000;
  var SETTLE = 300;                                   // ms from a press to the screen it opens, with its first requests on the way
  var TRIED = 'cc_fresh_v1';
  var WORDS = 'textarea, [contenteditable=""], [contenteditable="true"], input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=button]):not([type=submit])';

  var meta = document.querySelector('meta[name="cc-version"]');
  var mine = (meta && meta.getAttribute('content')) || '';
  if (!/^[0-9a-f]{10}$/.test(mine) || typeof window.fetch !== 'function') return;

  var newer = '';          // the version the server has, once it is not this one
  var askedAt = 0;
  var hands = false;       // they pressed or typed since they arrived, or since this screen opened
  var used = false;        // they ever did
  var sending = 0;
  var touched = new Map(); // what they typed in or picked with → { path, words }

  // ── what is being sent ──
  var plain = window.fetch;
  window.fetch = function (input, init) {
    var method = String((init && init.method) || (input && typeof input === 'object' && input.method) || 'GET').toUpperCase();
    var answer = plain.apply(this, arguments);
    if (method === 'GET' || method === 'HEAD') return answer;
    sending += 1;
    var done = function () { sending -= 1; window.setTimeout(look, SETTLE); };
    answer.then(done, done);
    return answer;
  };

  // ── what they are in the middle of ──
  function wordsIn(el) { return String(el.value === undefined ? el.textContent : el.value); }
  function unfinished() {
    var holds = false;
    var typed = [];
    touched.forEach(function (was, el) {
      if (was.words && was.words.trim()) typed.push(was.words);
      if (was.path !== window.location.pathname) return;                    // that screen is closed: only what is kept for them counts
      if (was.words !== null && el.isConnected && !wordsIn(el).trim()) return;     // sent, or taken out again
      holds = true;
    });
    return holds || !!(touched.size && window.useKept && window.useKept.holds(typed));
  }
  function busy() {
    var step = window.history.state;
    var at = document.activeElement;
    return sending > 0
      || !!(step && step.guard)
      || !!document.querySelector('[role="dialog"]')
      || /[?&#](code|access_token)=/.test(window.location.search + window.location.hash)
      || !!(used && at && at.matches && at.matches(WORDS))
      || Array.prototype.some.call(document.querySelectorAll('video, audio'), function (m) { return !m.paused && !m.muted; })
      || unfinished();
  }

  // ── the newer one ──
  function mayLoad() {
    try {
      var was = JSON.parse(window.sessionStorage.getItem(TRIED) || 'null');
      if (was && was.version === newer && Date.now() - was.at < SAME_VERSION_AGAIN) return false;
      window.sessionStorage.setItem(TRIED, JSON.stringify({ version: newer, at: Date.now() }));
      return true;
    } catch (e) { return false; }                     // nothing remembers that it tried, so it could go round and round
  }
  function look() {
    if (!newer || hands || document.visibilityState === 'hidden' || busy() || !mayLoad()) return;
    window.location.reload();
  }
  function ask(now) {
    if (newer) { look(); return; }
    if (!now && Date.now() - askedAt < ASK_EVERY) return;
    askedAt = Date.now();
    plain.call(window, 'version.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('no version'); return r.json(); })
      .then(function (said) {
        var version = said && said.version;
        if (!/^[0-9a-f]{10}$/.test(version) || version === mine) return;
        newer = version;
        look();
      })
      .catch(function () { askedAt = 0; });           // no connection: the next time they come back
  }

  // ── they arrive ──
  function arrive() { hands = false; ask(false); }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState !== 'hidden') arrive(); });
  window.addEventListener('pageshow', function (e) { if (e.persisted) arrive(); });
  ask(false);                                         // Connect opened: viewport.js fetches this file once the page has loaded
  // a script of an old page that the server no longer has (Do, the portal: later.tsx)
  window.addEventListener('error', function (e) { if (e.target && e.target.tagName === 'SCRIPT') { hands = false; ask(true); } }, true);

  // ── they do something ──
  ['pointerdown', 'keydown', 'wheel'].forEach(function (name) { document.addEventListener(name, function () { hands = true; used = true; }, { capture: true, passive: true }); });
  document.addEventListener('input', function (e) {
    var el = e.target;
    if (el && el.matches) touched.set(el, { path: window.location.pathname, words: el.matches(WORDS) ? wordsIn(el) : null });
  }, true);
  document.addEventListener('click', function (e) {
    if (e.target && e.target.matches && e.target.matches('input[type=file]')) touched.set(e.target, { path: window.location.pathname, words: null });
    if (!newer) return;
    var from = window.location.pathname;
    window.setTimeout(function () { if (window.location.pathname !== from) { hands = false; look(); } }, SETTLE);
  }, true);
})();
