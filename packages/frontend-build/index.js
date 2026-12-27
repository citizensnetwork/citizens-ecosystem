'use strict';
/**
 * @citizens/frontend-build — the shared static-frontend build pipeline for the
 * Citizens ecosystem (Connect · Wear · Vision).
 *
 * Extracted (ecosystem Step 4) from the near-identical
 *   citizens-connect/scripts/build-frontend.js
 *   citizens-wear/apps/wear/scripts/build-frontend.js
 * so the pipeline exists ONCE. Each app keeps a thin, config-only
 * scripts/build-frontend.js wrapper supplying its screen load order, env-var
 * mapping, env global name, and mobile API base.
 *
 * What it does per app:
 *   1. copy src/frontend/* → public/ (or mobile-dist/ when `mobile`)
 *   2. precompile the app/*.jsx screens (window.*-wired IIFEs, no modules)
 *      into ONE minified, content-hashed bundle — no runtime Babel JIT
 *   3. minify + hash auth-client.js; bundle + hash capacitor-bridge.js
 *      (the one real-ESM file — it imports @capacitor/* packages)
 *   4. rewrite index.html onto the hashed outputs (Babel CDN tag dropped,
 *      Capacitor bridge loaded BEFORE auth-client so window.Cap* exists,
 *      development CDN builds swapped for their declared production twins)
 *   5. generate config.js from env vars (credentials never enter git)
 *   6. optionally (`browserBundles`), bundle + hash more real-ESM entry files
 *      of the host app (Connect's engine world), each loaded where its own
 *      <script> tag stands in index.html
 *   7. optionally (`stylesheets`, `scripts`), write files the host generated or vendored
 *      (Connect's compiled Tailwind; its self-hosted React, supabase-js and trimmed lucide)
 *      as content-hashed files, each loaded where its own placeholder <link> or
 *      <script src> stands in index.html
 *   8. optionally (`laterFiles`), compile screens only some people need into a second hashed
 *      bundle that no tag loads (`laterGroups`: one more bundle for each named group, `data-later-<name>`):
 *      its address stands as `data-later` on the app bundle's tag,
 *      and the host app fetches it when one of those screens opens
 *
 * Before any of that, the CDN <script> tags of the host's `sriPackages` are
 * checked against the lockfile-installed npm packages (exact version + SRI
 * hash), so the browser can never run different bytes than CI scanned.
 *
 * DESIGN CONSTRAINT — the host injects its own esbuild instance
 * (`options.esbuild`). Connect and Wear pin esbuild 0.28.x; injection
 * keeps each app's output byte-identical to what its own toolchain produced
 * before the extraction, and keeps this package dependency-free.
 */
const fs = require('fs');
const path = require('path');
const nodeCrypto = require('crypto');

/** Files the pipeline compiles/generates itself — excluded from the generic copy. */
const DEFAULT_SPECIAL_FILES = Object.freeze([
  'app',
  'config.js',
  'auth-client.js',
  'index.html',
  'capacitor-bridge.js',
]);

const HASHED_SINGLE_RE = /^(auth-client|capacitor-bridge)\.[0-9a-f]{10}\.js$/;
const HASHED_BUNDLE_RE = /^(?:bundle|later(?:-[a-z]+)?)\.[0-9a-f]{10}\.js$/;
/** A `laterGroups` name: it stands in a file name and in an attribute name. */
const LATER_GROUP_RE = /^[a-z]+$/;
const IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
/** A browser bundle's entry: a top-level lower-case `.js` file of the frontend source. */
const BROWSER_BUNDLE_RE = /^[a-z][a-z0-9-]*\.js$/;
const RESERVED_BUNDLE_NAMES = new Set(['auth-client.js', 'capacitor-bridge.js', 'config.js']);

// Both patterns are fixed: the entry name is compared with what they capture, never built into one.
/** `<script src="name.js"></script>` (optionally `?v=…`) on a line of its own: indent, name. */
const BROWSER_BUNDLE_TAG_RE =
  /^([ \t]*)<script src="([a-z][a-z0-9-]*\.js)(?:\?v=[^"]*)?"><\/script>$/gm;
/** A content-hashed output of one entry: `engine-world.<hash>.js` → `engine-world.js`. */
const HASHED_BROWSER_BUNDLE_RE = /^([a-z][a-z0-9-]*)\.[0-9a-f]{10}\.js$/;

/** Opening <script> tags, any case (attributes only — bodies are never inspected). */
const SCRIPT_OPEN_TAG_RE = /<script\b([^>]*)>/gi;
/** A generated file's placeholder path: relative, lower-case segments, ending in `.css` or `.js`. */
const GENERATED_PATH_RE = {
  css: /^(?:[a-z0-9][a-z0-9-]*\/)*[a-z][a-z0-9-]*\.css$/,
  js: /^(?:[a-z0-9][a-z0-9-]*\/)*[a-z][a-z0-9-]*\.js$/,
};
/** Opening <link> tags, any case (attributes only). */
const LINK_TAG_RE = /<link\b([^>]*)>/gi;
/** How each kind of generated file is loaded: the option, the tag and the attribute that names the file. */
const GENERATED_KINDS = {
  css: { option: 'stylesheets', key: 'href', body: 'css', tagRe: LINK_TAG_RE, tag: 'link' },
  js: { option: 'scripts', key: 'src', body: 'code', tagRe: SCRIPT_OPEN_TAG_RE, tag: 'script' },
};
/** A whole external <script …></script> element that declares a production twin. */
const PROD_TWIN_TAG_RE = /<script\b([^>]*\bdata-prod-[^>]*)>\s*<\/script\s*>/gi;
/** HTML attributes as the frontends write them: bare booleans or double-quoted values. */
const ATTR_RE = /([^\s="]+)(?:\s*=\s*"([^"]*)")?/g;
/** unpkg / jsDelivr npm URLs → package name (scoped or not), version, file path. */
const NPM_CDN_URL_RE =
  /^https:\/\/(?:unpkg\.com|cdn\.jsdelivr\.net\/npm)\/((?:@[^/@]+\/)?[^/@]+)(?:@([^/]*))?(\/[^?#]*)?$/;
const EXACT_VERSION_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const DEVELOPMENT_BUILD_RE = /\.development\.(?:min\.)?js(?:[?#]|$)/;
/**
 * A final base path such as "/citizens/connect": lower-case segments of letters,
 * digits and inner hyphens, no trailing slash. The value lands in an HTML
 * attribute and in config.js, so nothing else (quotes, dots, "//") is accepted.
 */
const BASE_PATH_RE = /^\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/;
/** The page's `<base href="/">` tag, as the frontends write it. */
const BASE_HREF_RE = /(<base\s+href=")\/("[^>]*>)/i;
/**
 * A public https origin such as "https://219.co.za": https only, a lower-case DNS name with at
 * least one dot, and nothing after the host (no port, path, query, fragment, userinfo or trailing
 * slash). The last label must start with a letter, so a bare IP address never passes. Every label
 * is bounded and ends in a literal dot, so the pattern cannot backtrack badly.
 */
const HTTPS_ORIGIN_RE =
  /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
/** The longest host name DNS allows. */
const MAX_HOST_LENGTH = 253;

/** True for a final, non-empty base path such as "/citizens/connect" (see BASE_PATH_RE). */
function isBasePath(value) {
  return typeof value === 'string' && BASE_PATH_RE.test(value);
}

/** True for a public https origin such as "https://219.co.za" (see HTTPS_ORIGIN_RE). */
function isHttpsOrigin(value) {
  return (
    typeof value === 'string' &&
    value.length <= 'https://'.length + MAX_HOST_LENGTH &&
    HTTPS_ORIGIN_RE.test(value)
  );
}

/** The `validate` kinds a ConfigVar may name, and what each one tells a person who got it wrong. */
const VALIDATORS = Object.freeze({
  'https-origin': {
    ok: isHttpsOrigin,
    expected:
      'an https origin such as "https://219.co.za" (lower-case host; no port, path, query, credentials or trailing slash)',
  },
  'base-path': {
    ok: isBasePath,
    expected:
      'a path such as "/citizens/connect" (lower-case letters, digits and hyphens; no trailing slash), or empty',
  },
});

/** Throw unless `basePath` is '' (the site root) or a final base path (see BASE_PATH_RE). */
function assertBasePath(basePath) {
  if (basePath === '') return;
  if (typeof basePath !== 'string' || !BASE_PATH_RE.test(basePath)) {
    throw new TypeError(
      `[frontend-build] options.basePath must be '' or a path like "/citizens/connect" (got ${JSON.stringify(basePath)})`,
    );
  }
}

/** First 10 hex chars of the content's SHA-256 — the content-hash used in filenames. */
function hashOf(content) {
  return nodeCrypto.createHash('sha256').update(content).digest('hex').slice(0, 10);
}

/** Subresource Integrity value (sha384, base64) of a file's exact bytes. */
function sriOf(content) {
  return `sha384-${nodeCrypto.createHash('sha384').update(content).digest('base64')}`;
}

/** Parse an attribute string into ordered [name, value] pairs (value undefined for booleans). */
function parseAttrs(attrText) {
  return Array.from(attrText.matchAll(ATTR_RE), (m) => [m[1].toLowerCase(), m[2]]);
}

function attrValue(attrs, name) {
  const found = attrs.find(([n]) => n === name);
  return found ? found[1] : undefined;
}

/**
 * Read a file in ONE step (no exists/stat check first — that is a
 * check-then-use race). Returns null only when there is no regular file at
 * that path; any other failure (permissions, I/O) is rethrown.
 */
function readFileOrNull(file, encoding) {
  try {
    return fs.readFileSync(file, encoding);
  } catch (err) {
    if (['ENOENT', 'EISDIR', 'ENOTDIR'].includes(err.code)) return null;
    throw err;
  }
}

/** The files `loadDotEnv` reads by default, in priority order (Connect's own wrapper reads the same two). */
const DEFAULT_DOTENV_FILES = Object.freeze(['.env.local', '.env']);
/** `KEY=value` (spaces around `=` allowed). Comments, blank lines and anything else never match. */
const DOTENV_LINE_RE = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/;

/**
 * Load the app's local env files into `env` (default `process.env`) before a build.
 *
 * A host's `node scripts/build-frontend.js` is a plain node process: `next dev` and `next build`
 * load `.env.local` themselves, but their loading never reaches this script, so without this a
 * local build writes a `config.js` with every value blank even when `.env.local` is filled in.
 * On Vercel it is a no-op: the platform puts the project's variables straight into the process,
 * and `.env*.local` is gitignored, so it never exists in a deployment.
 *
 * Rules (the same as Connect's inline loader): files are read in `files` order and a key already
 * in `env` is never overwritten, so the real environment wins, then `.env.local`, then `.env`;
 * within one file the first definition wins. One pair of matching surrounding quotes is
 * stripped. No expansion, no multi-line values, no dependency.
 *
 * Call it at the top of the wrapper, BEFORE anything reads the env (e.g. `basePathFromEnv`).
 * Returns the names of the keys it set, never their values.
 */
function loadDotEnv(rootDir, { env = process.env, files = DEFAULT_DOTENV_FILES } = {}) {
  if (typeof rootDir !== 'string' || rootDir.length === 0) {
    throw new TypeError('[frontend-build] loadDotEnv(rootDir): the absolute app root is required');
  }
  const loaded = [];
  for (const name of files) {
    const text = readFileOrNull(path.join(rootDir, name), 'utf8');
    if (text === null) continue;
    for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
      const m = DOTENV_LINE_RE.exec(line);
      if (!m || env[m[1]] !== undefined) continue;
      let value = m[2];
      const quote = value[0];
      if (value.length >= 2 && (quote === '"' || quote === "'") && value.endsWith(quote)) {
        value = value.slice(1, -1);
      }
      env[m[1]] = value;
      loaded.push(m[1]);
    }
  }
  return loaded;
}

/**
 * Nearest node_modules/<name> walking up from `fromDir` (Node's lookup, minus
 * `exports`) → { dir, version } of the installed package, or null.
 */
function resolveInstalledPackage(fromDir, name) {
  for (let dir = fromDir; ; dir = path.dirname(dir)) {
    const pkgDir = path.join(dir, 'node_modules', ...name.split('/'));
    const manifest = readFileOrNull(path.join(pkgDir, 'package.json'), 'utf8');
    if (manifest !== null) return { dir: pkgDir, version: JSON.parse(manifest).version };
    if (path.dirname(dir) === dir) return null;
  }
}

/**
 * Check every unpkg/jsDelivr <script> URL (`src` and `data-prod-src`) of the
 * listed npm packages against the copy the lockfile installed:
 *   - the URL pins an EXACT version equal to the installed version — a
 *     floating range (`@2`) can serve code the lockfile never saw, which
 *     OSV-Scanner therefore never scanned;
 *   - it names an explicit file, and that file exists in the installed package;
 *   - its integrity hash equals sha384 of that installed file — pnpm verified
 *     those bytes against the lockfile's sha512, so a mistyped or stale hash
 *     fails the BUILD instead of blanking the app in users' browsers;
 *   - a `src` tag carries crossorigin="anonymous" (without CORS mode the
 *     browser cannot check SRI on a cross-origin script and blocks it).
 * Every listed package must appear at least once, so a reworded tag can't
 * silently turn the check into a no-op. Returns what was verified.
 */
function verifyCdnIntegrity(html, { rootDir, packages }) {
  const wanted = new Set(packages);
  const seen = new Set();
  const verified = [];
  for (const [, attrText] of html.matchAll(SCRIPT_OPEN_TAG_RE)) {
    const attrs = parseAttrs(attrText);
    for (const [srcAttr, integrityAttr] of [
      ['src', 'integrity'],
      ['data-prod-src', 'data-prod-integrity'],
    ]) {
      const url = attrValue(attrs, srcAttr);
      const match = url && NPM_CDN_URL_RE.exec(url);
      if (!match || !wanted.has(match[1])) continue;
      const [, name, version, filePath] = match;
      seen.add(name);
      const fail = (reason) => {
        throw new Error(`[frontend-build] index.html ${srcAttr}="${url}": ${reason}`);
      };
      if (!version || !EXACT_VERSION_RE.test(version)) {
        fail(
          `pin an exact version (${name}@x.y.z) — a floating range can serve code the lockfile never saw`,
        );
      }
      if (!filePath || filePath.endsWith('/')) {
        fail('name an explicit file path — a bare package URL lets the CDN pick the file');
      }
      const pkg = resolveInstalledPackage(rootDir, name);
      if (!pkg) {
        fail(
          `${name} is not installed — add it as a dependency so its lockfile-pinned bytes vouch for the hash`,
        );
      }
      if (version !== pkg.version) {
        fail(
          `pins ${name}@${version} but the lockfile installs ${pkg.version} — move the URL to @${pkg.version} and update ${integrityAttr}`,
        );
      }
      const file = path.join(pkg.dir, ...filePath.split('/'));
      const bytes = file.startsWith(pkg.dir + path.sep) ? readFileOrNull(file) : null;
      if (bytes === null) {
        fail(`${filePath} does not exist in the installed ${name}@${pkg.version}`);
      }
      const expected = sriOf(bytes);
      const actual = attrValue(attrs, integrityAttr);
      if (actual !== expected) {
        fail(
          `${integrityAttr}="${actual || ''}" does not match the installed package bytes — expected ${integrityAttr}="${expected}"`,
        );
      }
      if (srcAttr === 'src' && attrValue(attrs, 'crossorigin') !== 'anonymous') {
        fail(
          'add crossorigin="anonymous" — the browser blocks a cross-origin script whose SRI it cannot check',
        );
      }
      verified.push({ name, version, file: filePath });
    }
  }
  for (const name of wanted) {
    if (!seen.has(name)) {
      throw new Error(
        `[frontend-build] sriPackages lists "${name}" but index.html has no unpkg/jsDelivr <script> for it`,
      );
    }
  }
  return verified;
}

/**
 * Swap each development CDN tag for its declared production twin (pure):
 *   <script src="…/react.development.js" integrity="sha384-A" crossorigin="anonymous"
 *           data-prod-src="…/react.production.min.js" data-prod-integrity="sha384-B"></script>
 * becomes <script src="…/react.production.min.js" integrity="sha384-B" crossorigin="anonymous">.
 * Local no-build dev (raw src/frontend) keeps the development build and its
 * warnings; only the built output changes — the same split as the Babel strip.
 */
function swapProductionTwins(html) {
  return html.replace(PROD_TWIN_TAG_RE, (tag, attrText) => {
    const attrs = parseAttrs(attrText);
    const prodSrc = attrValue(attrs, 'data-prod-src');
    const prodIntegrity = attrValue(attrs, 'data-prod-integrity');
    if (!prodSrc || !prodIntegrity) {
      throw new Error(
        `[frontend-build] ${tag} — data-prod-src and data-prod-integrity must be declared together (a production CDN script needs its own SRI hash)`,
      );
    }
    const replaced = new Set([
      'src',
      'integrity',
      'crossorigin',
      'data-prod-src',
      'data-prod-integrity',
    ]);
    const rest = attrs
      .filter(([name]) => !replaced.has(name))
      .map(([name, value]) => (value === undefined ? ` ${name}` : ` ${name}="${value}"`))
      .join('');
    return `<script src="${prodSrc}" integrity="${prodIntegrity}" crossorigin="anonymous"${rest}></script>`;
  });
}

/** Built output must never ship a `*.development.js` script (e.g. React's dev UMD build). */
function assertNoDevelopmentScripts(html) {
  for (const [, attrText] of html.matchAll(SCRIPT_OPEN_TAG_RE)) {
    const src = attrValue(parseAttrs(attrText), 'src');
    if (src && DEVELOPMENT_BUILD_RE.test(src)) {
      throw new Error(
        `[frontend-build] built index.html still loads a development build: ${src} — declare its production twin with data-prod-src + data-prod-integrity`,
      );
    }
  }
}

/**
 * Execute the gitignored dev config (trusted local file, plain JS with
 * comments) against a stub window to extract the env global (e.g. __CC_ENV).
 * Returns {} when the file is absent or unreadable.
 */
function readLocalConfig(srcDir, envGlobalName) {
  try {
    const raw = fs.readFileSync(path.join(srcDir, 'config.js'), 'utf8');
    const win = {};
    new Function('window', raw)(win);
    return win[envGlobalName] || {};
  } catch {
    return {};
  }
}

/** Remove stale content-hashed outputs from a previous build (filenames change per build). */
function cleanHashedOutputs(dest, browserBundles = []) {
  if (!fs.existsSync(dest)) return;
  const bundled = new Set(browserBundles);
  const isOldBundle = (name) => {
    const match = HASHED_BROWSER_BUNDLE_RE.exec(name);
    return match !== null && bundled.has(`${match[1]}.js`);
  };
  for (const name of fs.readdirSync(dest)) {
    if (HASHED_SINGLE_RE.test(name) || isOldBundle(name)) {
      fs.unlinkSync(path.join(dest, name));
    }
  }
  const appDir = path.join(dest, 'app');
  if (fs.existsSync(appDir)) {
    for (const name of fs.readdirSync(appDir)) {
      if (HASHED_BUNDLE_RE.test(name)) {
        fs.unlinkSync(path.join(appDir, name));
      }
    }
  }
}

/**
 * Write each generated file as `<dir>/<name>.<hash>.<ext>` beside its placeholder path, removing the hashed
 * copies of earlier builds first. `items` are [placeholder path, content]. Returns { placeholder → hashed path }.
 */
function writeGenerated(dest, items, ext) {
  const files = {};
  const stale =
    ext === 'css'
      ? /^([a-z][a-z0-9-]*)\.[0-9a-f]{10}\.css$/
      : /^([a-z][a-z0-9-]*)\.[0-9a-f]{10}\.js$/;
  for (const [ref, content] of items) {
    const dir = path.posix.dirname(ref);
    const name = path.posix.basename(ref, `.${ext}`);
    const outDir = path.join(dest, ...dir.split('/'));
    fs.mkdirSync(outDir, { recursive: true });
    for (const old of fs.readdirSync(outDir)) {
      const match = stale.exec(old);
      if (match && match[1] === name) fs.unlinkSync(path.join(outDir, old));
    }
    const filename = `${name}.${hashOf(content)}.${ext}`;
    fs.writeFileSync(path.join(outDir, filename), content);
    files[ref] = dir === '.' ? filename : `${dir}/${filename}`;
  }
  return files;
}

/** How many tags of one kind point at `ref` (exactly, attribute compared, never pattern-built). */
function countTagsTo(html, kind, ref) {
  const { tagRe, key } = GENERATED_KINDS[kind];
  let count = 0;
  for (const [, attrs] of html.matchAll(tagRe)) {
    if (attrValue(parseAttrs(attrs), key) === ref) count += 1;
  }
  return count;
}

/** Fail unless the page loads each placeholder exactly once. */
function assertPlaceholders(html, kind, refs) {
  const { key, tag } = GENERATED_KINDS[kind];
  for (const ref of refs) {
    const count = countTagsTo(html, kind, ref);
    if (count !== 1) {
      throw new Error(
        `[frontend-build] index.html must load the generated file ${ref} with exactly one <${tag} ${key}="${ref}"> (found ${count})`,
      );
    }
  }
}

/** Point each placeholder tag at its hashed file (pure). */
function swapPlaceholders(html, kind, files) {
  const { tagRe, key } = GENERATED_KINDS[kind];
  assertPlaceholders(html, kind, Object.keys(files));
  return html.replace(tagRe, (tag, attrs) => {
    const ref = attrValue(parseAttrs(attrs), key);
    return ref !== undefined && Object.hasOwn(files, ref)
      ? tag.replace(`${key}="${ref}"`, () => `${key}="${files[ref]}"`)
      : tag;
  });
}

/** Recursive copy; `skip` (a Set of names) applies to the top level only. Type declarations are never published. */
function copyDir(src, dest, skip) {
  fs.mkdirSync(dest, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    if (skip.has(name) || name.endsWith('.d.ts')) continue;
    const s = path.join(src, name);
    const d = path.join(dest, name);
    if (fs.statSync(s).isDirectory()) {
      copyDir(s, d, new Set());
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

/**
 * Precompile the app/*.jsx or app/*.tsx screens into ONE minified, content-hashed bundle.
 * Each file is its own IIFE that only communicates via `window.*` — esbuild
 * strips JSX per file (React 18 classic runtime, matching the old
 * Babel-standalone pragma) and the results are concatenated in load order, so
 * cross-file `window.X` wiring is untouched. React/ReactDOM and friends stay
 * on CDN UMD <script> tags — the host app's index.html owns that decision.
 * `kind` names the output: 'bundle', 'later' for the host's `laterFiles`, or 'later-<name>' for one of its `laterGroups`.
 */
function buildAppBundle({ esbuild, srcDir, dest, appFileOrder, warn, kind = 'bundle' }) {
  const appSrc = path.join(srcDir, 'app');
  const parts = appFileOrder.map((name) => {
    const src = fs.readFileSync(path.join(appSrc, name), 'utf8');
    // A `.tsx` screen is a typed module: its types and its `export`s are for the type checker and the tests, and
    // the browser gets the same thing a `.jsx` screen is, one function scope that talks through `window.*`.
    const typed = name.endsWith('.tsx');
    const { code, warnings } = esbuild.transformSync(src, {
      loader: typed ? 'tsx' : 'jsx',
      ...(typed ? { format: 'iife', treeShaking: false } : {}),
      jsx: 'transform',
      jsxFactory: 'React.createElement',
      jsxFragment: 'React.Fragment',
      target: 'es2019',
      sourcefile: `app/${name}`,
    });
    for (const w of warnings) warn(`[build-frontend] ${name}: ${w.text}`);
    return `// ── ${name} ──\n${code}`;
  });

  const concatenated = parts.join('\n');
  const { code: minified } = esbuild.transformSync(concatenated, {
    loader: 'js',
    minify: true,
    target: 'es2019',
  });

  const hash = hashOf(minified);
  const filename = `${kind}.${hash}.js`;
  fs.mkdirSync(path.join(dest, 'app'), { recursive: true });
  fs.writeFileSync(path.join(dest, 'app', filename), minified);
  return filename;
}

/**
 * capacitor-bridge.js is real ESM (imports @capacitor/* npm packages) — the
 * one file that needs a true bundle:true esbuild pass, not just a JSX strip.
 * Runs with the host's cwd/node_modules, so the host's @capacitor/* resolve.
 */
function buildCapacitorBridge({ esbuild, srcDir, dest }) {
  const result = esbuild.buildSync({
    entryPoints: [path.join(srcDir, 'capacitor-bridge.js')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2019',
    minify: true,
    write: false,
  });
  const code = result.outputFiles[0].text;
  const hash = hashOf(code);
  const filename = `capacitor-bridge.${hash}.js`;
  fs.writeFileSync(path.join(dest, filename), code);
  return filename;
}

/**
 * A host app's other real-ESM entry (`browserBundles`), bundled exactly like the Capacitor
 * bridge: its imports resolve from the host's node_modules, and the result is one IIFE that
 * talks to the screens through `window.*`. Returns the written file's name.
 */
function buildBrowserBundle({ esbuild, srcDir, dest, name }) {
  const result = esbuild.buildSync({
    entryPoints: [path.join(srcDir, name)],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2019',
    minify: true,
    write: false,
  });
  const code = result.outputFiles[0].text;
  const filename = `${name.slice(0, -'.js'.length)}.${hashOf(code)}.js`;
  fs.writeFileSync(path.join(dest, filename), code);
  return filename;
}

/** auth-client.js is plain JS (no JSX) — just minify + content-hash it. */
function buildAuthClient({ esbuild, srcDir, dest }) {
  const src = fs.readFileSync(path.join(srcDir, 'auth-client.js'), 'utf8');
  const { code: minified } = esbuild.transformSync(src, {
    loader: 'js',
    minify: true,
    target: 'es2019',
  });
  const hash = hashOf(minified);
  const filename = `auth-client.${hash}.js`;
  fs.writeFileSync(path.join(dest, filename), minified);
  return filename;
}

/**
 * Rewrite index.html (pure): drop the Babel-standalone CDN script + the
 * `type="text/babel" ... ?v=` tags + the `?v=`-suffixed auth-client tag,
 * replace with plain hashed <script> tags (bridge first — window.Cap* must
 * exist before auth-client.js runs), and swap development CDN builds for
 * their declared production twins. A raw capacitor-bridge.js tag (kept in
 * the source for no-build dev) is dropped: the raw file is never copied to
 * the output, so it would only 404 next to the hashed bridge.
 *
 * With a `basePath` ("/citizens/connect") the page's `<base href="/">` becomes
 * `<base href="/citizens/connect/">`, so every relative script, style and vendor
 * URL resolves under the prefix whatever deep path served the page. A page
 * without a `<base>` tag is left alone: its relative URLs already resolve
 * against the directory it was served from.
 *
 * `stylesheetFiles` ({ "assets/tailwind.css": "assets/tailwind.<hash>.css" }) and `scriptFiles`
 * ({ "vendor/react.js": "vendor/react.<hash>.js" }) point each placeholder <link> or <script src>
 * at its hashed file; each placeholder must be loaded exactly once.
 */
function rewriteIndexHtml(
  html,
  {
    bundleFile,
    laterFile = '',
    laterGroupFiles = {},
    authClientFile,
    capacitorBridgeFile,
    browserBundleFiles = {},
    stylesheetFiles = {},
    scriptFiles = {},
    basePath = '',
  },
) {
  assertBasePath(basePath);
  html = swapPlaceholders(html, 'css', stylesheetFiles);
  html = swapPlaceholders(html, 'js', scriptFiles);
  // Each browser bundle loads where its own tag stands, so the page decides the order.
  const found = new Map(Object.keys(browserBundleFiles).map((name) => [name, 0]));
  html = html.replace(BROWSER_BUNDLE_TAG_RE, (tag, indent, name) => {
    if (!found.has(name)) return tag;
    found.set(name, found.get(name) + 1);
    return `${indent}<script src="${browserBundleFiles[name]}"></script>`;
  });
  for (const [name, count] of found) {
    if (count !== 1) {
      throw new Error(
        `[frontend-build] index.html must load ${name} with exactly one <script src="${name}"></script> tag of its own (found ${count})`,
      );
    }
  }
  html = html.replace(/^\s*<script src="https:\/\/unpkg\.com\/@babel\/standalone[^\n]*\n/m, '');
  html = html.replace(/^\s*<script src="capacitor-bridge\.js(?:\?v=[^"]*)?"><\/script>\n?/gm, '');
  html = swapProductionTwins(html);

  html = html.replace(
    /<script src="auth-client\.js\?v=[^"]*"><\/script>/,
    `<script src="${capacitorBridgeFile}"></script>\n<script src="${authClientFile}"></script>`,
  );

  const babelTagRe = /^\s*<script type="text\/babel" src="app\/[^"]+"><\/script>\n?/gm;
  let replaced = false;
  html = html.replace(babelTagRe, () => {
    if (replaced) return '';
    replaced = true;
    const later = [
      ['', laterFile],
      ...Object.entries(laterGroupFiles).map(([k, f]) => [`-${k}`, f]),
    ]
      .filter(([, file]) => file)
      .map(([name, file]) => ` data-later${name}="app/${file}"`)
      .join('');
    return `<script src="app/${bundleFile}"${later}></script>\n`;
  });

  if (basePath)
    html = html.replace(BASE_HREF_RE, (_tag, open, close) => `${open}${basePath}/${close}`);

  return html;
}

/**
 * Resolve the config.js values (pure). Per var:
 *  - mobile build + `mobileEnv` set → env[mobileEnv] || mobileDefault — the
 *    mobile API base is FORCED absolute; a store build must never point at a
 *    localhost/local-config fallback.
 *  - otherwise → env[env] || local[key] || defaultValue || ''.
 *  - a var marked `mobileOnly` is left out of a web build entirely, so adding one never
 *    changes a web config.js.
 * Key order in the result follows `configVars` order (JSON.stringify keeps it).
 *
 * A var with `validate` ("https-origin" or "base-path") must resolve to an empty value or one of
 * that shape, whichever source it came from, or this throws naming the key and the env var: the
 * value is written into config.js and into links people share, so a typo fails the build instead
 * of shipping.
 *
 * With a `basePath` on a web build ("/citizens/connect"), the app is served
 * under that prefix, so:
 *  - an empty API_BASE_URL becomes the prefix (the frontends call
 *    `API_BASE_URL + '/api/...'`, and the API now lives under the prefix too);
 *    an API_BASE_URL set on purpose is never overridden;
 *  - BASE_PATH is added as the LAST key, for the frontend's own path handling.
 * Without a basePath, or on a mobile build (bundled at the shell's root), the
 * result is exactly what it was before this option existed.
 */
function resolveConfigValues({ mobile, configVars, env, local, basePath = '' }) {
  assertBasePath(basePath);
  const cfg = {};
  for (const v of configVars) {
    if (v.mobileOnly && !mobile) continue;
    let source;
    if (mobile && v.mobileEnv !== undefined) {
      source = v.mobileEnv;
      cfg[v.key] = env[v.mobileEnv] || v.mobileDefault || '';
    } else {
      source = v.env;
      cfg[v.key] = env[v.env] || local[v.key] || v.defaultValue || '';
    }
    if (v.validate !== undefined && cfg[v.key] !== '' && !VALIDATORS[v.validate].ok(cfg[v.key])) {
      throw new TypeError(
        `[frontend-build] ${v.key} (${source}) must be ${VALIDATORS[v.validate].expected}, got ${JSON.stringify(String(cfg[v.key]).slice(0, 120))}`,
      );
    }
  }
  if (basePath && !mobile) {
    if (cfg.API_BASE_URL === '') cfg.API_BASE_URL = basePath;
    cfg.BASE_PATH = basePath;
  }
  return cfg;
}

/** Render the generated config.js source (pure). */
function renderConfigJs(envGlobalName, cfg) {
  return (
    '// AUTO-GENERATED — do not edit; set env vars and rebuild.\nwindow.' +
    envGlobalName +
    ' = ' +
    JSON.stringify(cfg, null, 2) +
    ';\n'
  );
}

function assertOptions(options) {
  if (!options || typeof options !== 'object') {
    throw new TypeError('[frontend-build] options object is required');
  }
  const { esbuild, rootDir, appFileOrder, envGlobalName, configVars } = options;
  if (
    !esbuild ||
    typeof esbuild.transformSync !== 'function' ||
    typeof esbuild.buildSync !== 'function'
  ) {
    throw new TypeError(
      '[frontend-build] options.esbuild is required — pass the host app\'s own esbuild instance (require("esbuild")) so output stays byte-identical to the host toolchain',
    );
  }
  if (typeof rootDir !== 'string' || rootDir.length === 0) {
    throw new TypeError('[frontend-build] options.rootDir (absolute app root) is required');
  }
  if (!Array.isArray(appFileOrder) || appFileOrder.length === 0) {
    throw new TypeError(
      '[frontend-build] options.appFileOrder must be a non-empty array of app/*.jsx filenames in load order',
    );
  }
  const { laterFiles } = options;
  if (
    laterFiles !== undefined &&
    (!Array.isArray(laterFiles) ||
      new Set(laterFiles).size !== laterFiles.length ||
      laterFiles.some((n) => typeof n !== 'string' || n.length === 0 || appFileOrder.includes(n)))
  ) {
    throw new TypeError(
      '[frontend-build] options.laterFiles must list distinct app/*.jsx filenames that are not in appFileOrder',
    );
  }
  const { laterGroups } = options;
  if (laterGroups !== undefined) {
    const names = laterGroups && typeof laterGroups === 'object' ? Object.keys(laterGroups) : [''];
    const taken = [...appFileOrder, ...(laterFiles || [])];
    const files = names.flatMap((n) => (Array.isArray(laterGroups?.[n]) ? laterGroups[n] : ['']));
    if (
      names.some((n) => !LATER_GROUP_RE.test(n) || laterGroups[n].length === 0) ||
      new Set(files).size !== files.length ||
      files.some((n) => typeof n !== 'string' || n.length === 0 || taken.includes(n))
    ) {
      throw new TypeError(
        '[frontend-build] options.laterGroups must map lower-case names to distinct app/*.jsx filenames that are in no other list',
      );
    }
  }
  if (typeof envGlobalName !== 'string' || !IDENTIFIER_RE.test(envGlobalName)) {
    throw new TypeError(
      '[frontend-build] options.envGlobalName must be a valid JS identifier (e.g. "__CC_ENV")',
    );
  }
  if (!Array.isArray(configVars) || configVars.length === 0) {
    throw new TypeError('[frontend-build] options.configVars must be a non-empty array');
  }
  const { sriPackages } = options;
  if (
    sriPackages !== undefined &&
    (!Array.isArray(sriPackages) ||
      sriPackages.some((p) => typeof p !== 'string' || p.length === 0))
  ) {
    throw new TypeError(
      '[frontend-build] options.sriPackages must be an array of npm package names (e.g. ["react", "@supabase/supabase-js"])',
    );
  }
  if (options.basePath !== undefined) assertBasePath(options.basePath);
  const { browserBundles } = options;
  if (
    browserBundles !== undefined &&
    (!Array.isArray(browserBundles) ||
      new Set(browserBundles).size !== browserBundles.length ||
      browserBundles.some(
        (n) => typeof n !== 'string' || !BROWSER_BUNDLE_RE.test(n) || RESERVED_BUNDLE_NAMES.has(n),
      ))
  ) {
    throw new TypeError(
      '[frontend-build] options.browserBundles must list distinct top-level entry files such as "engine-world.js" (lower-case letters, digits and hyphens; not auth-client.js, capacitor-bridge.js or config.js)',
    );
  }
  for (const [ext, { option, key, body }] of Object.entries(GENERATED_KINDS)) {
    const list = options[option];
    if (
      list !== undefined &&
      (!Array.isArray(list) ||
        new Set(list.map((s) => s && s[key])).size !== list.length ||
        list.some(
          (s) =>
            !s ||
            typeof s[key] !== 'string' ||
            !GENERATED_PATH_RE[ext].test(s[key]) ||
            typeof s[body] !== 'string' ||
            s[body].length === 0,
        ))
    ) {
      throw new TypeError(
        `[frontend-build] options.${option} must list { ${key}, ${body} } with distinct relative paths such as "${ext === 'css' ? 'assets/tailwind.css' : 'vendor/react.js'}" (lower-case segments) and non-empty ${body}`,
      );
    }
  }
  for (const v of configVars) {
    if (v.validate !== undefined && !Object.hasOwn(VALIDATORS, v.validate)) {
      throw new TypeError(
        `[frontend-build] configVars "${v.key}": validate must be one of ${Object.keys(VALIDATORS).join(', ')} (got ${JSON.stringify(v.validate)})`,
      );
    }
    if (v.mobileOnly && typeof v.mobileEnv !== 'string') {
      throw new TypeError(
        `[frontend-build] configVars "${v.key}": a mobileOnly var needs a mobileEnv name to read`,
      );
    }
  }
}

/**
 * Run the full pipeline. Returns { dest, bundleFile, authClientFile,
 * capacitorBridgeFile, browserBundleFiles, config } for logging/assertions.
 */
function buildFrontend(options) {
  assertOptions(options);
  const {
    esbuild,
    rootDir,
    appFileOrder,
    laterFiles = [],
    laterGroups = {},
    envGlobalName,
    configVars,
    mobile = false,
    srcDir = path.join(rootDir, 'src', 'frontend'),
    publicDir = path.join(rootDir, 'public'),
    mobileDir = path.join(rootDir, 'mobile-dist'),
    extraSpecialFiles = [],
    mobileRequiredKeys = [],
    mobileMissingLabel = 'required',
    sriPackages = [],
    basePath = '',
    browserBundles = [],
    stylesheets = [],
    scripts = [],
    env = process.env,
    log = console.log,
    warn = console.warn,
  } = options;

  // A store build is bundled at the native shell's own root: no prefix applies.
  const webBasePath = mobile ? '' : basePath;
  if (mobile && basePath) {
    warn(
      `[build-frontend] basePath ${basePath} ignored: a mobile build is bundled at the shell's root.`,
    );
  }

  const dest = mobile ? mobileDir : publicDir;
  // A browser bundle's raw entry is ESM with bare imports: only its bundled output ships.
  const special = new Set([...DEFAULT_SPECIAL_FILES, ...extraSpecialFiles, ...browserBundles]);
  const srcLabel = path.relative(rootDir, srcDir).split(path.sep).join('/');

  // Fail fast, before anything is written: CDN pins/hashes vs the lockfile,
  // no development build may survive the production-twin swap, and every
  // validated config value must be well-formed (a bad value never leaves a
  // half-built output directory behind).
  const html = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf8');
  const sriVerified = verifyCdnIntegrity(html, { rootDir, packages: sriPackages });
  assertNoDevelopmentScripts(swapProductionTwins(html));
  assertPlaceholders(
    html,
    'css',
    stylesheets.map((s) => s.href),
  );
  assertPlaceholders(
    html,
    'js',
    scripts.map((s) => s.src),
  );
  // config.js. Web: API_BASE_URL is empty when the frontend is served from the
  // same domain as the API (the standard Vercel deployment topology). Mobile:
  // absolute production API base, env-first with local-config fallback for the
  // non-forced values (mobile bundles are built locally, not on Vercel).
  const local = mobile ? readLocalConfig(srcDir, envGlobalName) : {};
  const config = resolveConfigValues({ mobile, configVars, env, local, basePath: webBasePath });

  cleanHashedOutputs(dest, browserBundles);
  copyDir(srcDir, dest, special);
  const bundleFile = buildAppBundle({ esbuild, srcDir, dest, appFileOrder, warn });
  const laterFile = laterFiles.length
    ? buildAppBundle({ esbuild, srcDir, dest, appFileOrder: laterFiles, warn, kind: 'later' })
    : '';
  const laterGroupFiles = {};
  for (const [name, list] of Object.entries(laterGroups)) {
    laterGroupFiles[name] = buildAppBundle({
      esbuild,
      srcDir,
      dest,
      appFileOrder: list,
      warn,
      kind: `later-${name}`,
    });
  }
  const authClientFile = buildAuthClient({ esbuild, srcDir, dest });
  const capacitorBridgeFile = buildCapacitorBridge({ esbuild, srcDir, dest });
  const browserBundleFiles = {};
  for (const name of browserBundles) {
    browserBundleFiles[name] = buildBrowserBundle({ esbuild, srcDir, dest, name });
  }
  const stylesheetFiles = writeGenerated(
    dest,
    stylesheets.map((s) => [s.href, s.css]),
    'css',
  );
  const scriptFiles = writeGenerated(
    dest,
    scripts.map((s) => [s.src, s.code]),
    'js',
  );

  fs.writeFileSync(
    path.join(dest, 'index.html'),
    rewriteIndexHtml(html, {
      bundleFile,
      laterFile,
      laterGroupFiles,
      authClientFile,
      capacitorBridgeFile,
      browserBundleFiles,
      stylesheetFiles,
      scriptFiles,
      basePath: webBasePath,
    }),
  );

  if (sriVerified.length > 0) {
    const pinned = [...new Set(sriVerified.map((v) => `${v.name}@${v.version}`))].join(', ');
    const count = `${sriVerified.length} CDN SRI hash${sriVerified.length === 1 ? '' : 'es'}`;
    log(`[build-frontend] Verified ${count} against installed ${pinned}`);
  }
  log(`[build-frontend] Copied ${srcLabel}/ → ${path.basename(dest)}/`);
  log(`[build-frontend] Compiled ${appFileOrder.length} screens → app/${bundleFile}`);
  if (laterFile)
    log(`[build-frontend] Compiled ${laterFiles.length} screens for later → app/${laterFile}`);
  for (const [name, file] of Object.entries(laterGroupFiles)) {
    log(
      `[build-frontend] Compiled ${laterGroups[name].length} screens for later (${name}) → app/${file}`,
    );
  }
  log(`[build-frontend] Compiled auth-client.js → ${authClientFile}`);
  log(`[build-frontend] Bundled Capacitor plugins → ${capacitorBridgeFile}`);
  for (const [name, file] of Object.entries(browserBundleFiles)) {
    log(`[build-frontend] Bundled ${name} → ${file}`);
  }
  for (const [ref, file] of Object.entries({ ...stylesheetFiles, ...scriptFiles })) {
    log(`[build-frontend] Wrote ${ref} → ${file}`);
  }

  if (mobile && mobileRequiredKeys.some((k) => !config[k])) {
    warn(
      `[build-frontend] WARNING: mobile config is missing ${mobileMissingLabel} values — set NEXT_PUBLIC_* env vars or fill src/frontend/config.js before shipping.`,
    );
  }
  fs.writeFileSync(path.join(dest, 'config.js'), renderConfigJs(envGlobalName, config));
  log(
    `[build-frontend] Generated ${path.basename(dest)}/config.js (API_BASE_URL=${config.API_BASE_URL || "'' (same-origin)"})`,
  );
  if (webBasePath)
    log(`[build-frontend] Base path ${webBasePath} (index.html <base>, config.js BASE_PATH)`);
  const mobileOnlyKeys = configVars.filter((v) => v.mobileOnly).map((v) => v.key);
  if (mobile && mobileOnlyKeys.length > 0)
    log(
      `[build-frontend] Mobile-only config: ${mobileOnlyKeys.map((k) => `${k}=${config[k] || "'' (none)"}`).join(', ')}`,
    );

  return {
    dest,
    bundleFile,
    laterFile,
    laterGroupFiles,
    authClientFile,
    capacitorBridgeFile,
    browserBundleFiles,
    stylesheetFiles,
    scriptFiles,
    config,
    sriVerified,
  };
}

module.exports = {
  DEFAULT_DOTENV_FILES,
  DEFAULT_SPECIAL_FILES,
  buildFrontend,
  hashOf,
  isBasePath,
  isHttpsOrigin,
  loadDotEnv,
  renderConfigJs,
  resolveConfigValues,
  rewriteIndexHtml,
  sriOf,
  verifyCdnIntegrity,
};
