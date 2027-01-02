/**
 * The copyright line, from config/search-words.json (`copyright.line`, `owner`): one place for the server (src/lib/search), the browser
 * (src/frontend/engine-world.js) and the build, which writes it into the plain legal pages. The year is always today's, never typed in.
 */
'use strict';

/** Today's year where the business is: a server elsewhere would change over hours late. */
const yearIn = (timeZone, now) => new Intl.DateTimeFormat('en', { timeZone, year: 'numeric' }).format(now);
const fill = (words, year) => words.copyright.line.replace('{year}', year).replace('{owner}', words.owner);

const copyrightLine = (words, now = new Date()) => fill(words, yearIn(words.timeZone, now));

const FOOT = '<p class="copyright"></p>';
const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * A legal page with the line at its foot. The year stands in an element of its own: legal.js moves it on when the page outlives the year it
 * was built in. Throws when the page has lost its foot, so the build fails instead of the line going missing.
 */
function withCopyright(html, words, now = new Date()) {
  if (html.split(FOOT).length !== 2) throw new Error(`[copyright] a legal page must hold ${FOOT} once`);
  const line = fill({ ...words, copyright: { line: escapeHtml(words.copyright.line) }, owner: escapeHtml(words.owner) }, `<span data-year>${yearIn(words.timeZone, now)}</span>`);
  return html.replace(FOOT, () => FOOT.replace('></p>', `>${line}</p>`));
}

module.exports = { copyrightLine, withCopyright };
