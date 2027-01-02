#!/usr/bin/env node
/**
 * Pre-build: copy src/frontend/* → public/ (or mobile-dist/ with --mobile),
 * precompile the app/*.tsx screens + auth-client.js into hashed, minified
 * bundles (no runtime Babel-standalone JIT — addendum §B0), and generate
 * config.js from env vars.
 *
 * The pipeline itself lives in @citizens/frontend-build (ecosystem Step 4),
 * consumed as a workspace package (workspace:* → packages/frontend-build, see
 * its README). This file only supplies Connect's configuration: the screen load order
 * here, and in ./frontend-config.js the env-var mapping (the mobile API base and public
 * web address included) and which CDN scripts must match the lockfile. esbuild is passed
 * in from HERE so the output is built with this app's own pinned esbuild version.
 *
 * Run automatically before `next build` via the package.json build script.
 * The generated config.js is gitignored — it must be re-generated on every
 * build from the environment so credentials never touch version control.
 *
 * Required Vercel env vars:
 *   NEXT_PUBLIC_SUPABASE_URL
 *   NEXT_PUBLIC_SUPABASE_ANON_KEY
 *   NEXT_PUBLIC_MAPTILER_KEY
 *   NEXT_PUBLIC_MAPTILER_STYLE   (optional, defaults to 'streets-v2')
 *   NEXT_PUBLIC_API_BASE_URL     (optional, defaults to '' = same origin)
 *
 * Mobile build only (`--mobile`, see docs/MOBILE_LAUNCH_RUNBOOK.md); all optional:
 *   MOBILE_API_BASE_URL          (defaults to the live production alias)
 *   MOBILE_PUBLIC_ORIGIN         (public web origin for shared + QR links; https only)
 *   MOBILE_PUBLIC_BASE_PATH      ('' or e.g. /citizens/connect; the web prefix of that site)
 */
'use strict';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const esbuild = require('esbuild');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildFrontend } = require('@citizens/frontend-build');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { appPath, basePathFromEnv, SITE_ORIGIN } = require('@citizens/ecosystem');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { screenPages } = require('./search-head');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { withCopyright } = require('./copyright');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { writeVersion } = require('./page-version');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const frontendConfig = require('./frontend-config');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { compileFrontendStyles, copyFontFiles } = require('./frontend-styles');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { vendorScripts } = require('./frontend-vendor');

// `next dev`/`next build` load .env.local themselves, but this script runs
// as a PLAIN node process (a separate step before `next build` in the
// package.json `build` script) — Next's own dotenv loading never reaches it.
// On Vercel this is a harmless no-op: the platform injects configured
// Environment Variables directly into process.env, and .env.local never
// exists in the deployed source (gitignored). Locally, without this, running
// `node scripts/build-frontend.js` (or `pnpm build`) produces a config.js
// with every value blank even when .env.local is fully filled in — no
// dependency added; .env.local's format is a plain KEY=VALUE list.
function loadDotEnvLocal(rootDir) {
  for (const name of ['.env.local', '.env']) {
    const file = path.join(rootDir, name);
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
      if (!m) continue;
      const key = m[1];
      if (process.env[key] !== undefined) continue; // real env always wins
      let value = m[2];
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      process.env[key] = value;
    }
  }
}
loadDotEnvLocal(path.join(__dirname, '..'));

/**
 * The maplibre-gl runtime is vendored into src/frontend/vendor/ instead of
 * loaded from a CDN (see the comment in src/frontend/index.html — it's a
 * patch for a critical XSS that shipped in older builds). OSV-Scanner only
 * scans pnpm-lock.yaml, so nothing else would catch this copy silently going
 * stale the next time someone bumps the maplibre-gl npm dependency without
 * re-copying it — which would quietly bring the vulnerability right back.
 * Fails the build instead of shipping a drifted copy.
 */
function assertMaplibreVendorInSync(rootDir) {
  const installed = path.join(rootDir, 'node_modules', 'maplibre-gl', 'dist', 'maplibre-gl.mjs');
  if (!fs.existsSync(installed)) return;
  const vendored = path.join(rootDir, 'src', 'frontend', 'vendor', 'maplibre-gl', 'maplibre-gl.mjs');
  if (!fs.readFileSync(vendored).equals(fs.readFileSync(installed))) {
    throw new Error(
      '[build-frontend] src/frontend/vendor/maplibre-gl/ is out of sync with the installed ' +
        'maplibre-gl npm package. Re-copy maplibre-gl.mjs, maplibre-gl-worker.mjs, ' +
        'maplibre-gl-shared.mjs and maplibre-gl.css from node_modules/maplibre-gl/dist/ into ' +
        'src/frontend/vendor/maplibre-gl/ (see the comment above the <link>/<script> tags in ' +
        'src/frontend/index.html).',
    );
  }
}
assertMaplibreVendorInSync(path.join(__dirname, '..'));

/**
 * What search reads on the screens that are the same for everybody: the map's words go into index.html, and each other screen gets a copy
 * of the page with its own title, description and heading as screens/<name>.html (next.config.ts serves it at the screen's address).
 */
function writeSearchPages(rootDir, dest) {
  const words = JSON.parse(fs.readFileSync(path.join(rootDir, 'config', 'search-words.json'), 'utf8'));
  const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'public', 'manifest.json'), 'utf8'));
  const index = path.join(dest, 'index.html');
  const mobile = process.argv.includes('--mobile');
  const site = SITE_ORIGIN + appPath('connect');
  const pages = screenPages(fs.readFileSync(index, 'utf8'), words, {
    site, prefix: mobile ? '' : basePathFromEnv('connect'), siteName: manifest.name, image: `${site}/icons/icon-512.png`,
  });
  fs.writeFileSync(index, pages.home);
  if (mobile) return; // the phone app opens index.html for every screen, and nobody searches it
  fs.mkdirSync(path.join(dest, 'screens'), { recursive: true });
  for (const [screen, html] of Object.entries(pages)) if (screen !== 'home') fs.writeFileSync(path.join(dest, 'screens', `${screen}.html`), html);
}

/** The copyright line at the foot of every legal page (./copyright.js). */
function writeCopyright(rootDir, dest) {
  const words = JSON.parse(fs.readFileSync(path.join(rootDir, 'config', 'search-words.json'), 'utf8'));
  const dir = path.join(dest, 'legal');
  for (const name of fs.readdirSync(dir).filter((file) => file.endsWith('.html'))) {
    const page = path.join(dir, name);
    fs.writeFileSync(page, withCopyright(fs.readFileSync(page, 'utf8'), words));
  }
}

async function main() {
  const rootDir = path.join(__dirname, '..');
  // Tailwind (compiled here at build time, not by a CDN in every visitor's browser), the self-hosted fonts and the
  // boot screen: one stylesheet, linked where index.html's <link href="assets/tailwind.css"> stands (QA plan PR F1).
  const styles = await compileFrontendStyles({ rootDir, esbuild });
  // React, ReactDOM, supabase-js and the lucide icons the app names, from our own origin (QA plan PR F2).
  const vendor = vendorScripts(rootDir);
  const result = buildFrontend({
    esbuild,
    rootDir,
    mobile: process.argv.includes('--mobile'),

    // '' until the Vercel project sets NEXT_PUBLIC_BASE_PATH=/citizens/connect
    // (see packages/ecosystem/README.md before setting it). Read AFTER
    // loadDotEnvLocal above, so a local .env.local value counts too.
    basePath: basePathFromEnv('connect'),

    // Every screen module, in the exact dependency order the old
    // <script type="text/babel"> tags loaded them (later files reference
    // `window.X` set by earlier ones).
    appFileOrder: [
      'icons.tsx', 'routes.tsx', 'map-v2-lib.tsx', 'saved-lib.tsx', 'cohost-lib.tsx', 'moments-lib.tsx', 'convince-lib.tsx', 'serving-areas-lib.tsx', 'services-lib.tsx', 'location-lib.tsx', 'onboarding-presets-lib.tsx', 'data.tsx', 'lets-lib.tsx', 'event-extras.tsx', 'listing-details.tsx', 'listing-lines.tsx', 'taps.tsx', 'portal-lib.tsx', 'tags-lib.tsx', 'studio-lib.tsx', 'pop-ups-lib.tsx', 'kept-lib.tsx', 'photo-lib.tsx', 'look.tsx', 'store.tsx', 'ui.tsx', 'dialog.tsx', 'wheel.tsx', 'later.tsx', 'report.tsx', 'engagement.tsx', 'listing-claim.tsx', 'auth.tsx', 'cohosts.tsx', 'convince.tsx', 'people-attending.tsx', 'map-v2-strings.tsx', 'map-v2-time.tsx', 'map-v2-qr.tsx', 'map-v2-pins.tsx', 'map.tsx',
      'entity-card.tsx', 'map-v2-gallery.tsx', 'map-v2-news.tsx', 'map-v2-card.tsx', 'map-v2-row.tsx', 'map-v2-nearby.tsx', 'map-v2-online.tsx', 'map-v2-sheet.tsx', 'map-v2-switch.tsx', 'page-hero.tsx', 'event-updates.tsx', 'pop-ups.tsx', 'listing-actions.tsx', 'pull-up.tsx', 'map-v2-explore.tsx', 'connect-chrome.tsx', 'connect-previews.tsx', 'explore-lib.tsx', 'explore-kit.tsx', 'explore-sheets.tsx', 'explore-moments.tsx', 'connect-explore.tsx', 'explore-listing.tsx', 'explore-pin.tsx', 'moment-view.tsx', 'explore-near.tsx', 'map-one-hand.tsx', 'connect-quiet.tsx', 'quiet-corner.tsx', 'me-identity.tsx', 'me-person.tsx', 'me-settings.tsx', 'me-photo.tsx', 'connect-me.tsx', 'map-v2-nav.tsx', 'home.tsx', 'about-sections.tsx', 'services.tsx', 'place-posts.tsx',
      'messages.tsx', 'messages-panel.tsx', 'contributor-profile.tsx', 'profiles.tsx', 'contact-connect.tsx', 'apply-team.tsx', 'listing-pages.tsx', 'pages.tsx', 'crown-block.tsx',
      'shell.tsx', 'app.tsx',
    ],

    // Only somebody who looks after a listing, asks for one, or makes one, needs these: a script of their own, fetched when one of their pages opens (app/later.tsx),
    // so a visitor's phone never reads or parses them before its first button (e2e/cold-entry.spec.ts holds the budget).
    laterFiles: ['map-v2-strings-later.tsx', 'moments.tsx', 'posts-composer.tsx', 'me-edit.tsx', 'serving-areas.tsx', 'apply.tsx', 'pending-application.tsx', 'intake-upgrade.tsx', 'admin.tsx', 'portal-kit.tsx', 'tool-frame.tsx', 'dashboard.tsx', 'tags.tsx', 'studio.tsx', 'wizard-lib.tsx', 'create.tsx', 'which-one.tsx', 'details-lib.tsx', 'details-read-lib.tsx', 'details-data.tsx', 'details-lines.tsx', 'details.tsx', 'map-bubble.tsx', 'page-look-lib.tsx', 'arrange.tsx', 'page-look.tsx', 'desk-lib.tsx', 'listings-desk.tsx', 'portal-items.tsx', 'portal.tsx', 'automation.tsx', 'connected-accounts.tsx', 'insights.tsx'],

    // Find it in the Kingdom, inside Explore, and the map's search: fetched when either opens (group 'find').
    // Do and the pages it opens: fetched once somebody is past the landing, or when one of them opens (app/later.tsx, group 'do').
    laterGroups: {
      find: ['explore-kingdom.tsx', 'map-search.tsx'],
      do: ['do-kit.tsx', 'lets-room.tsx', 'do.tsx', 'lets.tsx', 'projects.tsx'],
    },

    // Real-ESM entries bundled beside the screens: the world (words, categories, switches)
    // from @engine/config (engine step E7). index.html loads it before auth-client.js.
    browserBundles: ['engine-world.js'],

    // The config.js env-var mapping and the CDN pins live in ./frontend-config.js
    // (their own file so a test can run the real configuration into a temp directory).
    ...frontendConfig,
    stylesheets: [{ href: 'assets/tailwind.css', css: styles.css }],
    scripts: vendor.scripts,
  });
  writeSearchPages(rootDir, result.dest);
  writeCopyright(rootDir, result.dest);
  copyFontFiles(result.dest, styles.fontFiles);
  console.log(`[build-frontend] Copied ${styles.fontFiles.length} font files → ${path.basename(result.dest)}/vendor/fonts/`);
  console.log(`[build-frontend] lucide: ${vendor.iconNames.length} icons named in the source`);
  // Last, once every file is there. The phone app carries its own files, so its page has no version and never asks (src/frontend/fresh.js).
  if (!process.argv.includes('--mobile')) console.log(`[build-frontend] version ${writeVersion(result.dest)} → ${path.basename(result.dest)}/version.json`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
