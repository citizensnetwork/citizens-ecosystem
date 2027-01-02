// Citizens Connect — the plain legal pages.
// The year at the foot is the build's (scripts/copyright.js); a page that outlives it moves on by itself.
(function () {
  var year = document.querySelector('[data-year]');
  var now = new Date().getFullYear();
  if (year && now > Number(year.textContent)) year.textContent = String(now);
})();

// /data-deletion: when Meta sends a person here after a deletion request, show the confirmation
// code they were given. The code is checked against a fixed pattern and written as text, never as HTML.
(function () {
  var box = document.getElementById('received');
  var out = document.getElementById('code');
  if (!box || !out) return;
  var code = null;
  try { code = new URLSearchParams(window.location.search).get('code'); } catch (e) { return; }
  if (!code || !/^[A-Za-z0-9_-]{1,32}$/.test(code)) return;
  out.textContent = code;
  box.hidden = false;
})();
