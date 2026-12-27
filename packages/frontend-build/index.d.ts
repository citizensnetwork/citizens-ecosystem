/**
 * Type declarations for @citizens/frontend-build (the implementation is plain
 * CommonJS in index.js so `node scripts/build-frontend.js` can require it
 * directly, with no transpile step).
 */

/**
 * Structural stand-in for the host-injected esbuild module. Kept minimal on
 * purpose: this package has NO dependency on esbuild — each host app passes
 * its own instance so build output stays byte-identical to its toolchain.
 */
export interface EsbuildLike {
  transformSync(
    input: string,
    options?: Record<string, unknown>,
  ): { code: string; warnings: Array<{ text: string }> };
  buildSync(options: Record<string, unknown>): {
    outputFiles?: Array<{ text: string }>;
  };
}

/** One generated-config entry; result key order follows array order. */
export interface ConfigVar {
  /** Key in the generated `window.<envGlobalName>` object, e.g. "SUPABASE_URL". */
  key: string;
  /** Env var consulted on web builds (and mobile, unless mobileEnv is set), e.g. "NEXT_PUBLIC_SUPABASE_URL". */
  env: string;
  /** Fallback when neither env nor local config provides a value. Defaults to "". */
  defaultValue?: string;
  /**
   * When set, mobile builds resolve as env[mobileEnv] || mobileDefault and
   * IGNORE the local-config fallback — used to force an absolute production
   * API base into store builds.
   */
  mobileEnv?: string;
  /** Mobile-build fallback for `mobileEnv`, e.g. the app's production origin. */
  mobileDefault?: string;
  /**
   * Emit this key in a mobile build only. A web build leaves it out of config.js
   * entirely, so adding one never changes a web build's output. Needs `mobileEnv`;
   * `env` is never read for such a var (give it the same name as `mobileEnv`).
   */
  mobileOnly?: boolean;
  /**
   * Check the resolved value, whichever source it came from; the build throws, naming
   * the key and the env var, when a non-empty value is not of this shape:
   *  - "https-origin": `https://219.co.za` (lower-case host, no port, path, query,
   *    credentials or trailing slash);
   *  - "base-path": `/citizens/connect` (lower-case segments, no trailing slash).
   * Use it for values that land in config.js and in links people share.
   */
  validate?: 'https-origin' | 'base-path';
}

export interface BuildFrontendOptions {
  /** The HOST app's own esbuild instance: `require("esbuild")`. */
  esbuild: EsbuildLike;
  /** Absolute app root (the directory holding src/frontend, public/, mobile-dist/). */
  rootDir: string;
  /** app/*.jsx filenames in exact load order (later files read earlier files' window.*). */
  appFileOrder: string[];
  /** Name of the injected config global, e.g. "__CC_ENV" / "__CW_ENV". */
  envGlobalName: string;
  /** Generated-config entries, in output order. */
  configVars: ConfigVar[];
  /** Build the Capacitor webDir (mobile-dist/) instead of public/. Default false. */
  mobile?: boolean;
  /** Default: rootDir/src/frontend */
  srcDir?: string;
  /** Default: rootDir/public */
  publicDir?: string;
  /** Default: rootDir/mobile-dist */
  mobileDir?: string;
  /** Extra top-level names to exclude from the generic copy (e.g. "config.example.js"). */
  extraSpecialFiles?: string[];
  /** Config keys that must be non-empty in a mobile build, else a warning is printed. */
  mobileRequiredKeys?: string[];
  /** Human label for the mobile warning, e.g. "Supabase/MapTiler". */
  mobileMissingLabel?: string;
  /**
   * npm packages whose unpkg/jsDelivr `<script>` tags in index.html must pin
   * the exact installed version and carry an SRI hash equal to the installed
   * file's sha384 — checked before anything is built (see verifyCdnIntegrity).
   * Default: [] (no check).
   */
  sriPackages?: string[];
  /**
   * Where the app is served on the shared domain, e.g. "/citizens/connect"
   * (take it from `basePathFromEnv` in @citizens/ecosystem). Default '' = the
   * site root, and the output is exactly what it was before this option existed.
   * When set on a web build: index.html's `<base href="/">` becomes
   * `<base href="/citizens/connect/">`, an empty API_BASE_URL defaults to the
   * prefix, and config.js gains a last `BASE_PATH` key. Ignored (with a
   * warning) on a mobile build. Must be lower-case path segments of letters,
   * digits and hyphens with no trailing slash, or the build throws.
   */
  basePath?: string;
  /**
   * More real-ESM entry files of the host app, at the top of the frontend source
   * (e.g. ["engine-world.js"]). Each is bundled like the Capacitor bridge (imports
   * resolve from the host's node_modules) into one content-hashed IIFE,
   * `engine-world.<hash>.js`, and loaded where its own
   * `<script src="engine-world.js"></script>` tag stands in index.html. The raw entry is
   * never copied. The build throws when index.html has no such tag, or more than one.
   * Default: [] (output unchanged).
   */
  browserBundles?: string[];
  /**
   * `app/*.jsx` files only some people need, in load order and in none of `appFileOrder`. They are compiled into
   * `app/later.<hash>.js`, which no tag loads: its address is the `data-later` attribute of the app bundle's tag, and the
   * host app fetches it when one of those screens opens. Default: [] (output unchanged).
   */
  laterFiles?: string[];
  /**
   * The same for screens that belong together, by a lower-case name: `{ do: ["do.tsx"] }` is compiled into
   * `app/later-do.<hash>.js`, named by the tag's `data-later-do`. A file stands in one list only. Default: {}.
   */
  laterGroups?: Record<string, string[]>;
  /**
   * Stylesheets the host generated (Connect's compiled Tailwind). Each is written as
   * `<dir>/<name>.<hash>.css` and replaces its own placeholder `<link href="<href>">` in
   * index.html, which must appear exactly once. `href` is relative and lower-case
   * ("assets/tailwind.css"). Default: [] (output unchanged).
   */
  stylesheets?: { href: string; css: string }[];
  /**
   * Scripts the host vendored or generated (Connect's React, supabase-js and trimmed lucide). Each is written
   * as `<dir>/<name>.<hash>.js` and replaces its own placeholder `<script src="<src>">`, which must appear
   * exactly once. `src` is relative and lower-case ("vendor/react.js"). Default: [] (output unchanged).
   */
  scripts?: { src: string; code: string }[];
  /** Env source. Default: process.env. */
  env?: Record<string, string | undefined>;
  /** Default: console.log */
  log?: (message: string) => void;
  /** Default: console.warn */
  warn?: (message: string) => void;
}

export interface BuildFrontendResult {
  /** Absolute output directory that was built (public/ or mobile-dist/). */
  dest: string;
  /** Content-hashed bundle filename, e.g. "bundle.f9a5ddcbaa.js" (lives in dest/app/). */
  bundleFile: string;
  /** Content-hashed bundle of `laterFiles`, "" without any (lives in dest/app/). */
  laterFile: string;
  /** Each `laterGroups` name → its content-hashed bundle (lives in dest/app/). */
  laterGroupFiles: Record<string, string>;
  /** Content-hashed auth client filename (lives in dest/). */
  authClientFile: string;
  /** Content-hashed Capacitor bridge filename (lives in dest/). */
  capacitorBridgeFile: string;
  /** Each `browserBundles` entry → its content-hashed filename (lives in dest/). */
  browserBundleFiles: Record<string, string>;
  /** Each `stylesheets` href → its content-hashed path ("assets/tailwind.<hash>.css"). */
  stylesheetFiles: Record<string, string>;
  /** Each `scripts` src → its content-hashed path ("vendor/react.<hash>.js"). */
  scriptFiles: Record<string, string>;
  /** The resolved config object written to dest/config.js. */
  config: Record<string, string>;
  /** Every CDN script URL whose pin + SRI hash was checked against node_modules. */
  sriVerified: VerifiedCdnScript[];
}

/** One CDN script URL checked by verifyCdnIntegrity. */
export interface VerifiedCdnScript {
  /** npm package name, e.g. "@supabase/supabase-js". */
  name: string;
  /** Exact pinned version, equal to the installed one. */
  version: string;
  /** File path inside the package, e.g. "/dist/umd/supabase.js". */
  file: string;
}

/** Files the pipeline compiles/generates itself — excluded from the generic copy. */
export declare const DEFAULT_SPECIAL_FILES: readonly string[];

/** Run the full pipeline (copy → compile → hash → index.html rewrite → config.js). */
export declare function buildFrontend(options: BuildFrontendOptions): BuildFrontendResult;

/** First 10 hex chars of the content's SHA-256 — the content-hash used in filenames. */
export declare function hashOf(content: string): string;

/** True for a public https origin such as "https://219.co.za" (see ConfigVar.validate). */
export declare function isHttpsOrigin(value: unknown): boolean;

/** True for a non-empty final base path such as "/citizens/connect" (see ConfigVar.validate). */
export declare function isBasePath(value: unknown): boolean;

/** The files `loadDotEnv` reads by default, in priority order: [".env.local", ".env"]. */
export declare const DEFAULT_DOTENV_FILES: readonly string[];

/**
 * Load the app's local env files into `env` (default `process.env`) for keys not set yet, so a
 * plain `node scripts/build-frontend.js` sees `.env.local` the way `next dev` does. The real
 * environment wins, then the files in order; within a file the first definition wins; one pair
 * of surrounding quotes is stripped. A no-op on Vercel (no `.env*.local` in a deployment).
 * Call it before anything reads the env. Returns the names of the keys it set, never values.
 */
export declare function loadDotEnv(
  rootDir: string,
  options?: {
    env?: Record<string, string | undefined>;
    files?: readonly string[];
  },
): string[];

/** Render the generated config.js source (pure). */
export declare function renderConfigJs(envGlobalName: string, cfg: Record<string, string>): string;

/**
 * Resolve the config.js values (pure) — see ConfigVar for precedence rules.
 * Skips `mobileOnly` vars on a web build and throws on a value that fails its `validate`.
 * With a web `basePath`, an empty API_BASE_URL becomes the prefix and BASE_PATH
 * is appended as the last key; without one (or on mobile) nothing changes.
 */
export declare function resolveConfigValues(args: {
  mobile: boolean;
  configVars: ConfigVar[];
  env: Record<string, string | undefined>;
  local: Record<string, string | undefined>;
  basePath?: string;
}): Record<string, string>;

/**
 * Rewrite index.html onto the hashed outputs (pure). Also swaps every
 * `<script data-prod-src data-prod-integrity>` development tag for its
 * production twin; throws if only one of the two attributes is declared.
 * With a `basePath`, `<base href="/">` becomes `<base href="<basePath>/">`
 * (a page with no `<base>` tag is left alone).
 */
export declare function rewriteIndexHtml(
  html: string,
  files: {
    bundleFile: string;
    /** Set: its address becomes `data-later` on the app bundle's tag. */
    laterFile?: string;
    /** `laterGroups` name → its hashed bundle; each address becomes `data-later-<name>` on the same tag. */
    laterGroupFiles?: Record<string, string>;
    authClientFile: string;
    capacitorBridgeFile: string;
    /** `browserBundles` entry → hashed filename; each replaces its own tag (exactly one). */
    browserBundleFiles?: Record<string, string>;
    /** Placeholder stylesheet href → hashed href; each placeholder must be linked exactly once. */
    stylesheetFiles?: Record<string, string>;
    /** Placeholder script src → hashed src; each placeholder must be loaded exactly once. */
    scriptFiles?: Record<string, string>;
    basePath?: string;
  },
): string;

/** Subresource Integrity value ("sha384-<base64>") of the exact bytes given. */
export declare function sriOf(content: string | Uint8Array): string;

/**
 * Check the unpkg/jsDelivr `<script>` URLs (`src` and `data-prod-src`) of the
 * listed packages against their installed copies (resolved from `rootDir`
 * upward): exact version = installed version, explicit existing file, SRI =
 * sha384 of that file, `crossorigin="anonymous"` on `src` tags, and every
 * listed package present at least once. Throws on the first violation.
 */
export declare function verifyCdnIntegrity(
  html: string,
  options: { rootDir: string; packages: string[] },
): VerifiedCdnScript[];
