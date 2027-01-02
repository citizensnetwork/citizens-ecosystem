/**
 * The version of the built page: one short hash of everything the build put in `dest`. It stands in the page (<meta name="cc-version">, in every copy
 * of it) and in version.json beside it, and src/frontend/fresh.js compares the two, so a page a browser kept finds out that it is old.
 *
 * It comes from the files and never from a date or a commit: a deployment that changes nothing a visitor sees makes nobody load again.
 */
'use strict';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const nodeCrypto = require('crypto');

const FILE = 'version.json';
const EMPTY = '<meta name="cc-version" content="" />';

/** Every file under `dest`, by its path from there, always in the same order. */
function filesIn(dest) {
  return fs.readdirSync(dest, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dest, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .filter((name) => name !== FILE)
    .sort();
}

/** The version of what stands in `dest` now: the names and the bytes. */
function versionOf(dest) {
  const hash = nodeCrypto.createHash('sha256');
  for (const name of filesIn(dest)) {
    const bytes = fs.readFileSync(path.join(dest, name));
    hash.update(`${name}\0${bytes.length}\0`).update(bytes);
  }
  return hash.digest('hex').slice(0, 10);
}

/** `html` with its version in it. Throws when the page has lost the tag, so the build fails instead of old pages staying. */
function withVersion(html, version) {
  if (html.split(EMPTY).length !== 2) throw new Error(`[page-version] the page must hold ${EMPTY} once`);
  return html.replace(EMPTY, () => EMPTY.replace('content=""', `content="${version}"`));
}

/** Last in the build: the version, in index.html, in each page of `screens/`, and in version.json. */
function writeVersion(dest) {
  const version = versionOf(dest);
  const screens = path.join(dest, 'screens');
  const pages = [path.join(dest, 'index.html'), ...fs.readdirSync(screens).map((name) => path.join(screens, name))];
  for (const page of pages) fs.writeFileSync(page, withVersion(fs.readFileSync(page, 'utf8'), version));
  fs.writeFileSync(path.join(dest, FILE), JSON.stringify({ version }));
  return version;
}

module.exports = { versionOf, withVersion, writeVersion };
