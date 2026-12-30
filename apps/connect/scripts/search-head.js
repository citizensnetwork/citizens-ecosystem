/**
 * The part of a page's <head> that search engines, AI search and shared links read. Plain CommonJS, because two sides write it: the build
 * (scripts/build-frontend.js, for the screens that are the same for everybody) and the server (src/lib/search, for one listing's page).
 */
'use strict';

const OPEN = '<!--search:head-->';
const CLOSE = '<!--/search:head-->';
const READ_OPEN = '<!--search:read-->';
const READ_CLOSE = '<!--/search:read-->';

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * JSON inside a <script> block: "<" is the one character that could end it early. A data block is never run, so the strict CSP
 * (script-src 'self') lets it stand.
 */
const jsonLdTag = (data) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

/** `head`: { title, description, shared, url, image, wide, noindex, siteName, jsonLd }. `shared`: what a shared link says, when that is not the title and description. `url` is the page's one public address. */
function headHtml(head) {
  const meta = (kind, name, content) => (content ? `<meta ${kind}="${name}" content="${escapeHtml(content)}" />` : '');
  const shared = head.shared || head;
  const lines = [
    `<title>${escapeHtml(head.title)}</title>`,
    meta('name', 'description', head.description),
    head.noindex ? '<meta name="robots" content="noindex" />' : meta('name', 'robots', 'max-image-preview:large'),
    head.url ? `<link rel="canonical" href="${escapeHtml(head.url)}" />` : '',
    meta('property', 'og:type', 'website'),
    meta('property', 'og:site_name', head.siteName),
    meta('property', 'og:title', shared.title),
    meta('property', 'og:description', shared.description),
    meta('property', 'og:url', head.url),
    meta('property', 'og:image', head.image),
    meta('name', 'twitter:card', head.wide ? 'summary_large_image' : 'summary'),
    ...(head.jsonLd || []).map(jsonLdTag),
  ];
  return lines.filter(Boolean).join('\n');
}

/** Puts `inside` between two marks, once. Throws when the page has lost them, so a build or a test fails instead of a page going blank. */
function between(html, open, close, inside) {
  const from = html.indexOf(open);
  const to = html.indexOf(close);
  if (from === -1 || to < from) throw new Error(`[search-head] index.html must hold ${open} … ${close}`);
  return html.slice(0, from + open.length) + inside + html.slice(to);
}

const withHead = (html, head) => between(html, OPEN, CLOSE, `\n${headHtml(head)}\n`);
const withReading = (html, reading) => between(html, READ_OPEN, READ_CLOSE, reading);

/** The words a page holds before its script runs: a heading, its lines, and links that a crawler can follow. */
function readingHtml({ heading, lines = [], links = [] }) {
  const list = links.length ? `<ul>${links.map((l) => `<li><a href="${escapeHtml(l.href)}">${escapeHtml(l.name)}</a></li>`).join('')}</ul>` : '';
  return `<div class="cc-read"><h1>${escapeHtml(heading)}</h1>${lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('')}${list}</div>`;
}

/**
 * The screens that read the same for everybody, from config/search-words.json: { file name: html }. `home` is index.html itself.
 * `site` is the public address of the app, `prefix` its path on this build ('' or /citizens/connect).
 */
function screenPages(html, words, { site, prefix, siteName, image }) {
  const nav = [
    { name: words.browse.title, href: `${prefix}/browse` },
    { name: words.aboutPage.title, href: `${prefix}/about` },
  ];
  const out = {};
  for (const [screen, said] of Object.entries(words.screens)) {
    const url = screen === 'home' ? site : `${site}/${screen}`;
    const jsonLd = screen === 'home' ? [{
      '@context': 'https://schema.org', '@type': 'WebSite', name: siteName, url: site, description: said.description, inLanguage: words.locale,
    }] : [];
    const head = { title: `${said.title} · ${siteName}`, description: said.description, url, image, wide: false, siteName, jsonLd };
    out[screen] = withReading(withHead(html, head), readingHtml({ heading: said.heading, lines: said.lines, links: nav }));
  }
  return out;
}

module.exports = { escapeHtml, headHtml, jsonLdTag, readingHtml, screenPages, withHead, withReading };
