# @citizens/frontend-build

The **shared static-frontend build pipeline** for Citizens ecosystem apps
(Connect · Wear · Vision). Extracted at ecosystem Step 4 from the
near-identical `citizens-connect/scripts/build-frontend.js` and
`citizens-wear/apps/wear/scripts/build-frontend.js` so the pipeline exists
**once**; each app keeps a thin, config-only wrapper.

What one `buildFrontend()` call does for an app:

0. **Verify CDN scripts before writing anything** — every unpkg/jsDelivr
   `<script>` of a package in `sriPackages` must pin the exact
   lockfile-installed version and carry an SRI hash equal to the installed
   file's sha384 (see [CDN scripts](#cdn-scripts-exact-pins-sri-production-twins)).
1. Copy `src/frontend/*` → `public/` (or `mobile-dist/` with `mobile: true`).
2. Precompile the `app/*.jsx` screens (window.\*-wired IIFEs, no modules) into
   **one minified, content-hashed bundle** — no runtime Babel-standalone JIT.
3. Minify + hash `auth-client.js`; bundle + hash `capacitor-bridge.js` (the
   one real-ESM file — it imports `@capacitor/*` packages from the host app).
4. Rewrite `index.html` onto the hashed outputs (Babel CDN tag dropped;
   Capacitor bridge loaded **before** auth-client so `window.Cap*` exists;
   development CDN builds swapped for their `data-prod-src` production twins —
   the build fails if any `*.development.js` script would ship).
5. Generate `config.js` from env vars — credentials never enter git.
6. Optional `browserBundles` (Connect: `["engine-world.js"]`): more real-ESM
   entries, each bundled and hashed like the bridge and loaded where its own
   `<script src="engine-world.js"></script>` tag stands. The raw entry never ships,
   and the build fails if `index.html` has no such tag.
7. Optional `stylesheets` (Connect: its compiled Tailwind, `[{ href: "assets/tailwind.css", css }]`):
   CSS the host generated, written as `assets/tailwind.<hash>.css` and linked where the page's
   one `<link href="assets/tailwind.css">` stands. The host compiles the CSS (this package stays
   dependency-free); the build fails before writing anything if the page links the placeholder
   zero times or more than once.
8. Optional `scripts` (Connect: React, react-dom, supabase-js and its trimmed lucide,
   `[{ src: "vendor/react.js", code }]`): the same for scripts, served from our own origin
   as `vendor/react.<hash>.js` where the page's one `<script src="vendor/react.js">` stands.
9. Optional `laterFiles` (Connect: its portal and admin screens): `app/*.jsx` files compiled into
   a second bundle, `app/later.<hash>.js`, that no tag loads. Its address stands as `data-later`
   on the app bundle's own tag; the host app fetches it when one of those screens opens. Optional
   `laterGroups` (`{ do: ["do.tsx"] }`) makes one more such bundle for each named group,
   `app/later-do.<hash>.js`, named by `data-later-do`.

## Usage (a host app's `scripts/build-frontend.js`)

```js
'use strict';
const path = require('path');
const esbuild = require('esbuild'); // the HOST's esbuild — see below
const { buildFrontend, loadDotEnv } = require('@citizens/frontend-build');

const rootDir = path.join(__dirname, '..');
loadDotEnv(rootDir); // first: see "Local builds and .env.local" below

buildFrontend({
  esbuild,
  rootDir,
  mobile: process.argv.includes('--mobile'),
  appFileOrder: ['icons.jsx', 'store.jsx' /* …exact load order… */, 'app.jsx'],
  envGlobalName: '__CW_ENV',
  configVars: [
    { key: 'SUPABASE_URL', env: 'NEXT_PUBLIC_SUPABASE_URL' },
    { key: 'SUPABASE_ANON_KEY', env: 'NEXT_PUBLIC_SUPABASE_ANON_KEY' },
    {
      key: 'API_BASE_URL',
      env: 'NEXT_PUBLIC_API_BASE_URL',
      mobileEnv: 'MOBILE_API_BASE_URL',
      mobileDefault: 'https://citizens-ecosystem-wear.vercel.app',
    },
  ],
  mobileRequiredKeys: ['SUPABASE_URL', 'SUPABASE_ANON_KEY'],
  mobileMissingLabel: 'Supabase',
  sriPackages: ['react', 'react-dom', '@supabase/supabase-js'],
});
```

## Local builds and `.env.local`

`node scripts/build-frontend.js` is a plain node process. `next dev` and `next build` load
`.env.local` themselves, but that never reaches this script, so a local build used to write a
`config.js` with every value blank even when `.env.local` was filled in. `loadDotEnv(rootDir)`
closes that gap: it reads `.env.local`, then `.env`, from the app root and sets only the keys
that are not in the environment yet. The real environment wins, then `.env.local`, then
`.env`; within one file the first definition wins; one pair of surrounding quotes is stripped.
It returns the names it set (never the values). On Vercel it is a no-op: the platform injects
the project's variables, and `.env*.local` is gitignored.

Call it at the very top of the wrapper, before anything reads the env (`basePathFromEnv`
included). Vision and Wear call it; Connect still has its own inline copy with the same rules
(to be swapped for this helper). Next's `.env.development.local` is not read: put values the
frontend build needs in `.env.local`.

## CDN scripts: exact pins, SRI, production twins

React, ReactDOM and supabase-js load from CDN UMD `<script>` tags (a
deliberate scope cut — see Connect's RESUME_HERE §B0). OSV-Scanner only reads
`pnpm-lock.yaml`, so the pipeline ties those tags to the lockfile:

```html
<!-- Local no-build dev runs the development build (full React warnings);
     the build swaps in the data-prod-* twin. -->
<script
  src="https://unpkg.com/react@18.3.1/umd/react.development.js"
  integrity="sha384-…"
  crossorigin="anonymous"
  data-prod-src="https://unpkg.com/react@18.3.1/umd/react.production.min.js"
  data-prod-integrity="sha384-…"
></script>
<script
  src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.110.0/dist/umd/supabase.js"
  integrity="sha384-…"
  crossorigin="anonymous"
></script>
```

For every package in `sriPackages`, each `src` / `data-prod-src` URL must:
pin an **exact** version equal to the installed one (resolved from the app
root upward, like Node), name an explicit file that exists in the package,
carry an `integrity` / `data-prod-integrity` equal to `sha384` of that
installed file (pnpm already verified those bytes against the lockfile's
sha512), and — for `src` — `crossorigin="anonymous"`. Every listed package
must appear at least once. Any violation fails the build before anything is
written, and the error prints the expected hash.

**Bumping one of these packages** (a lockfile change) therefore fails the
build until `index.html` follows: move the URL to the new version and paste
the hash from the error. Sanity-check that the CDN serves the same bytes:
`curl -s <url> | openssl dgst -sha384 -binary | openssl base64 -A`.

## Design constraints (read before changing anything)

- **The host injects its own esbuild** (`options.esbuild`). Connect pins
  esbuild 0.28.x, Wear 0.25.x; injection keeps each app's output
  **byte-identical** to what its own toolchain produced before the extraction,
  and keeps this package dependency-free. Never `require('esbuild')` here.
- **Plain CommonJS, no build step.** Host apps run
  `node scripts/build-frontend.js` directly (locally and on Vercel).
- **Output byte-stability is a contract.** The transform options, hash scheme
  (SHA-256 → 10 hex), file ordering, `index.html` regexes, and `config.js`
  rendering are load-bearing; a change here changes every app's shipped
  bytes. Bump `version` when you touch them — every consumer is
  `workspace:*`, so a change here reaches all three apps on their next build.
- `config.js` values resolve as `env || local config || default` — except a
  mobile build's `mobileEnv` vars, which resolve `env || mobileDefault` and
  deliberately **ignore** the local fallback: a store build must never point
  at a localhost API base.

## Mobile-only and validated config values

Two `configVars` options, for values that only a store build needs and that end up
in links people share (Connect's native share and QR links use them):

```js
{
  key: 'PUBLIC_ORIGIN',
  env: 'MOBILE_PUBLIC_ORIGIN', // never read for a mobileOnly var; same name as mobileEnv
  mobileEnv: 'MOBILE_PUBLIC_ORIGIN',
  mobileDefault: 'https://www.citizenscentral.co.za',
  mobileOnly: true,
  validate: 'https-origin',
}
```

- `mobileOnly: true` leaves the key out of a **web** `config.js` entirely, so adding
  one never changes a web build's bytes. It needs a `mobileEnv`.
- `validate` checks the resolved value whichever source it came from (env, default)
  and fails the build, before anything is written, naming the key and the env var.
  `'https-origin'` is `https://219.co.za` (lower-case host with a dot; no port, path,
  query, credentials or trailing slash). `'base-path'` is `/citizens/connect` (the
  same pattern `basePath` uses). An empty value is never checked: it means "unset".
  `isHttpsOrigin` and `isBasePath` are exported for callers that need the same test.

## `basePath`: serving under `/citizens/<app>`

`basePath` (default `''`) says the app is served from a path on the shared
domain instead of the site root. Each host wrapper passes
`basePathFromEnv('<slug>')` from [`@citizens/ecosystem`](../ecosystem/README.md),
which is `''` until the app's Vercel project sets `NEXT_PUBLIC_BASE_PATH`.

| `basePath`            | Web build output                                                                                                                                                                                                                                                                               |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `''` (default)        | Byte-identical to a build without the option.                                                                                                                                                                                                                                                  |
| `'/citizens/connect'` | `index.html`'s `<base href="/">` becomes `<base href="/citizens/connect/">` (a page with no `<base>`, like Vision's and Wear's, is untouched); an **empty** `API_BASE_URL` becomes `/citizens/connect` (a value set on purpose is never overridden); `config.js` gains a last `BASE_PATH` key. |

A **mobile** build ignores `basePath` (with a warning): the native shell serves
the bundle from its own root. The value is checked against a strict pattern
(lower-case segments, no quotes, dots or `//`) because it is written into HTML
and JS; anything else throws before a file is written.

## Consumers

All three apps live in this monorepo and depend on the package as
`workspace:*` — there are no vendored copies any more (they were deleted at
the monorepo lift).

| App         | Wrapper                                  | `sriPackages`                                                                             |
| ----------- | ---------------------------------------- | ----------------------------------------------------------------------------------------- |
| **Connect** | `apps/connect/scripts/build-frontend.js` | `react`, `react-dom`, `@supabase/supabase-js`                                             |
| **Wear**    | `apps/wear/scripts/build-frontend.js`    | `react`, `react-dom`, `@supabase/supabase-js`                                             |
| **Vision**  | `apps/vision/scripts/build-frontend.js`  | `@supabase/supabase-js` (npm React is 19 — no UMD build to vouch for the 18.3.1 CDN tags) |
