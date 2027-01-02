import type { NextConfig } from "next";

// Next 16 compiles next.config.ts to CommonJS. Node 22 then loads that output
// as ESM when it contains require(), which throws "exports is not defined".
// This file stays free of runtime imports. __dirname is the CommonJS global
// the compiler preserves; two levels up from apps/connect is the monorepo root.
const outputFileTracingRoot = __dirname.replace(/\\/g, "/").split("/").slice(0, -2).join("/");

// The static HTML frontend loads every script, style and font from this origin since QA plan PRs F1 and F2
// (2026-11-25): Tailwind is compiled and the fonts, React, supabase-js and lucide are served from the build. No CDN
// is left in script-src or style-src.

// Content-hashed build outputs (scripts/build-frontend.js, @citizens/frontend-build): the name changes whenever the
// bytes do, so a browser may keep them for a year without asking again. Only names that carry a 10-hex hash match:
// index.html, config.js, maplibre-loader.js and the vendored MapLibre files must always be revalidated.
const HASHED = "[a-z][a-z0-9-]*\\.[0-9a-f]{10}";
const IMMUTABLE_SOURCES = [
  `/:file(${HASHED}\\.js)`, // auth-client, capacitor-bridge, engine-world
  `/app/:file(${HASHED}\\.js)`, // the screens' bundle
  `/assets/:file(${HASHED}\\.css)`, // compiled Tailwind
  `/vendor/:file(${HASHED}\\.js)`, // React, ReactDOM, supabase-js, lucide
  `/vendor/fonts/:file(${HASHED}\\.woff2)`, // the self-hosted fonts
];
const FRONTEND_IMG_CDN    = "https://images.unsplash.com";

// First path segments of the frontend's single-segment screens (see rewrites() below).
const APP_PAGES = [
  "map", "discover", "explore", "do", "lets", "community", "me", "messages", "notifications",
  "settings", "apply", "onboarding", "dashboard", "admin",
];

// The screens that read the same for everybody: the build writes each its own copy of the page, with its title, description and heading
// (scripts/build-frontend.js, writeSearchPages; the words are config/search-words.json). The map is index.html itself.
const SCREEN_PAGES = ["explore", "do", "lets", "community"];
// A person's own screens, and what the public API answers: never in a search result. Only /api/v1: /browse, /about, /sitemap.xml and the
// listings are answered from under /api too, and must never be told to stay out. (robots.txt closes the rest of /api: apps/hub/config.)
const NOT_FOR_SEARCH = [
  "/me", "/messages/:path*", "/notifications", "/settings", "/apply", "/onboarding", "/dashboard/:path*", "/admin/:path*", "/u/:handle", "/upgrade/:path*", "/api/v1/:path*",
];

// The legal pages, each served from public/legal/<page>.html (see rewrites() below).
export const LEGAL_PAGES = ["privacy", "terms", "data-deletion"] as const;

// Where this app is served on the shared domain: "" (NEXT_PUBLIC_BASE_PATH unset, as today) is the site root,
// "/citizens/connect" serves everything under that prefix. Do NOT set it in a Vercel project yet: read
// packages/ecosystem/README.md ("Rollout rule"). The rule is packages/ecosystem's resolveBasePath. This file
// cannot import it (see the note at the top), so it is copied here, and
// src/__tests__/frontend/basePath.test.ts fails if the copy and the package ever disagree.
const BASE_PATH = "/citizens/connect";
const rawBasePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? "").trim();
if (rawBasePath !== "" && rawBasePath !== "/" && rawBasePath.replace(/\/$/, "") !== BASE_PATH) {
  throw new Error(
    `[ecosystem] NEXT_PUBLIC_BASE_PATH=${JSON.stringify(rawBasePath)} is not valid for "connect": ` +
      `leave it unset to serve from the site root, or set it to exactly "${BASE_PATH}".`,
  );
}
const basePath = rawBasePath === "" || rawBasePath === "/" ? "" : BASE_PATH;

// ── Content-Security-Policy ──
// Where images, media, connections and workers may come from, and what may frame or post the page.
// i.ytimg.com: thumbnails of a listing's connected YouTube channel (migration 209; founder, 2026-12-16).
// *.cdninstagram.com, *.fbcdn.net: pictures of its connected Instagram account and Facebook Page (migration 210; founder,
// 2026-12-16), and its videos, which play here (founder, 2027-01-01). Never scripts or connections, and the <img> sends no referrer.
const CSP_SOURCES = [
  `img-src 'self' data: blob: ${FRONTEND_IMG_CDN} https://xyiajtrvhlxaeplsiajj.supabase.co https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://api.maptiler.com https://basemaps.cartocdn.com https://i.ytimg.com https://*.cdninstagram.com https://*.fbcdn.net`,
  "font-src 'self'",
  "media-src 'self' blob: https://xyiajtrvhlxaeplsiajj.supabase.co https://*.cdninstagram.com https://*.fbcdn.net",
  // the players of a connected account's videos, made only when somebody taps one (src/frontend/app/social-view.tsx)
  "frame-src https://www.youtube-nocookie.com https://www.facebook.com https://www.instagram.com https://www.tiktok.com",
  "connect-src 'self' https://xyiajtrvhlxaeplsiajj.supabase.co wss://xyiajtrvhlxaeplsiajj.supabase.co https://nominatim.openstreetmap.org https://api.maptiler.com https://tile.openstreetmap.org https://basemaps.cartocdn.com",
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
];
// Where browsers report what the policy blocked (src/app/api/csp-report): under the base path, like every API.
const CSP_REPORT_PATH = `${basePath}/api/csp-report`;
// The strict policy (QA plan PR F3; QA finding CCQA-0007), enforced since 2026-12-02 after a week as Report-Only. The
// page carries no inline script and no <style> element, so scripts and stylesheets come from this origin only; React
// and MapLibre still set element styles, so only the style ATTRIBUTE may be inline. No 'unsafe-eval', in development
// either: the frontend is static and never needed it. src/__tests__/frontend/csp.test.ts fails if 'unsafe-inline',
// eval or a host comes back.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  // older browsers without the -elem/-attr split fall back to this one
  "style-src 'self' 'unsafe-inline'",
  "style-src-elem 'self'",
  "style-src-attr 'unsafe-inline'",
  "object-src 'none'",
  ...CSP_SOURCES,
  `report-uri ${CSP_REPORT_PATH}`,
  "report-to csp",
].join("; ");

// The addresses that existed before the shared domain keep working while the prefix is on. The rule is packages/
// ecosystem's oldAddressRules("connect", basePath); like the base path above it is copied here, and
// src/__tests__/frontend/basePath.test.ts fails if the copy and the package ever disagree. Both lists are empty
// when the prefix is unset, so today's behaviour is untouched.
//   - www.citizenscentral.co.za (and the bare name): every page path, "/" included, is redirected permanently to
//     the same path on 219.co.za, query kept (printed QR codes /c/<slug>, /index.html?c=<slug>, /dashboard ...).
//     "/api", "/_next" and an already prefixed "/citizens/..." path are left out of that redirect.
//   - any host: the bare "/" goes to the prefix, and "/api/*" is REWRITTEN (never redirected: the Apps Script intake
//     POSTs there and a redirect can turn a POST into a GET). Next refuses a `basePath: false` rewrite to an
//     internal path, so the destination is this app's own production address: one extra hop into the same project.
const SITE_ORIGIN = "https://219.co.za";
const OLD_HOSTS_PATTERN = "(?:citizenscentral\\.co\\.za|www\\.citizenscentral\\.co\\.za)";
type OldRedirect = {
  source: string; destination: string; basePath: false; permanent: boolean;
  has?: { type: "host"; value: string }[];
};
type OldRewrite = { source: string; destination: string; basePath: false };

/** HUB_ORIGIN_CONNECT when set (a bare origin), otherwise this app's production address. */
function ownOrigin(): string {
  const raw = (process.env.HUB_ORIGIN_CONNECT ?? "").trim();
  if (raw === "") return "https://citizens-ecosystem-connect.vercel.app";
  let url: URL | undefined;
  try {
    url = new URL(raw);
  } catch {
    url = undefined;
  }
  const loopback = url !== undefined && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const schemeOk = url !== undefined && (url.protocol === "https:" || (url.protocol === "http:" && loopback));
  const bare = url !== undefined && url.pathname === "/" && url.search === "" && url.hash === "" && url.username === "" && url.password === "";
  if (url === undefined || !schemeOk || !bare) {
    throw new Error(
      `[ecosystem] HUB_ORIGIN_CONNECT=${JSON.stringify(raw)} is not valid: use a bare origin such as ` +
        `"https://example.vercel.app" (https only; http only for localhost), with no path, query or login.`,
    );
  }
  return url.origin;
}

function oldAddressRules(): { redirects: OldRedirect[]; rewrites: OldRewrite[] } {
  if (!basePath) return { redirects: [], rewrites: [] };
  const has = [{ type: "host" as const, value: OLD_HOSTS_PATTERN }];
  return {
    redirects: [
      { source: "/", has, basePath: false, destination: `${SITE_ORIGIN}${basePath}`, permanent: true },
      {
        source: "/:path((?!api(?:/|$)|_next(?:/|$)|citizens(?:/|$)).+)",
        has,
        basePath: false,
        destination: `${SITE_ORIGIN}${basePath}/:path`,
        permanent: true,
      },
      { source: "/", basePath: false, destination: basePath, permanent: false },
    ],
    rewrites: [{ source: "/api/:path*", basePath: false, destination: `${ownOrigin()}${basePath}/api/:path*` }],
  };
}
const oldAddress = oldAddressRules();

const nextConfig: NextConfig = {
  // Spread, so an unset value leaves the config exactly as it was (no `basePath` key at all). Next then prefixes
  // rewrites, headers, public/ files, _next and /api with it; the explicit rewrites below need no change.
  ...(basePath ? { basePath } : {}),
  // Do not let `next dev` write Next.js's agent-rules block into AGENTS.md. It does so whenever it detects an AI coding
  // agent, so every agent session left the file modified (and a new one in apps that have none). `false` also removes
  // the block if it is there. See apps/connect/RESUME_HERE.md, C38.
  agentRules: false,
  // Must be the MONOREPO root, not this app's own directory — pnpm hoists
  // Next's own compiled submodules (e.g. next/dist/compiled/source-map) up to
  // the workspace root's node_modules. Scoping this to apps/connect makes
  // Next's output-file-tracer miss them, so Vercel's serverless bundle for
  // every /api/* route ships without them and the Lambda crashes on cold
  // start with "Cannot find module 'next/dist/compiled/source-map'" — the
  // actual cause of prod's blank map/DB (turbo.json env-var work was real but
  // unrelated). Wear's next.config.js already uses this same pattern.
  outputFileTracingRoot,
  // The pages search reads are the app's own page with words put in, so the file travels with the routes that read it (src/lib/search/shell.ts).
  outputFileTracingIncludes: { "/api/page/**": ["./public/index.html"], "/api/browse/**": ["./public/index.html"] },
  poweredByHeader: false,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "xyiajtrvhlxaeplsiajj.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
  experimental: {
    // Node.js 24 breaks webpack's WasmHash in worker threads
    webpackBuildWorker: false,
  },
  // Every screen of the static frontend has its own address (src/frontend/app/routes.tsx
  // is the table): /, /discover, /e/<id>, /p/<id>, /c/<slug>, /dashboard/<tab>, ...
  // They are REWRITES, not redirects: the same index.html is served while the
  // address bar keeps the path, and store.tsx reads window.location to open the
  // right screen, so a refresh keeps you where you were and a link can be shared.
  // (index.html loads its scripts through <base href="/">, so a nested path such as
  // /e/<id> cannot break them; that is why /c/<slug> used to have to REDIRECT.)
  // Under a basePath every source below is served under the prefix (/citizens/connect/e/<id>), the build
  // writes <base href="/citizens/connect/"> instead, and the frontend (routes.tsx stripBase / withBase,
  // C39 PR B) converts between the address bar and the app-relative paths of this table.
  //
  // The list is EXPLICIT on purpose, and must never become a catch-all: that would
  // shadow /api/*, /auth/*, /_next/* and every static file. An unknown path keeps
  // Next's own 404. __tests__/frontend/routeRewrites.test.ts keeps this list equal to
  // routes.tsx's PREFIXES. /index.html itself is still served as a file, so old
  // bookmarks and /index.html?c=<slug> links keep working (the app rewrites the
  // address bar to the new form on load).
  async rewrites() {
    const toApp = (source: string) => ({ source, destination: "/index.html" });
    const toScreen = (source: string, screen = source.split("/")[1]) => ({ source, destination: `/screens/${screen}.html` });
    // One listing: the same page with its name, words and links already in it (src/app/api/page).
    const toListing = (source: string, kind: string) => ({ source, destination: `/api/page/${kind}/:key` });
    return [
      toApp("/"),
      ...APP_PAGES.filter((page) => !SCREEN_PAGES.includes(page) && page !== "discover").map((page) => toApp(`/${page}`)),
      ...SCREEN_PAGES.map((page) => toScreen(`/${page}`)),
      toScreen("/discover", "explore"), // its old address
      toApp("/messages/:id"),
      toApp("/dashboard/:tab"),
      toApp("/admin/:tab"),
      toScreen("/lets/:slug"),
      toListing("/e/:key", "e"),
      toListing("/e/:key/updates/:update", "e"),
      toListing("/p/:key", "p"),
      toListing("/c/:key", "c"),
      // A course, playlist or recording of an organisation, and one part of it (migration 240).
      toApp("/s/:slug"),
      toApp("/s/:slug/:item"),
      toApp("/u/:handle"),
      // Token is required. A bare /upgrade is not a screen and stays a 404.
      toApp("/upgrade/:token"),
      toApp("/upgrade/:token/decline"),
      // The plain legal pages (Connected accounts, Phase 2): static HTML that needs no JavaScript, so Meta's review and
      // any crawler can read them. Built from src/frontend/legal/ into public/legal/.
      ...LEGAL_PAGES.map((page) => ({ source: `/${page}`, destination: `/legal/${page}.html` })),
      // Plain pages that need no script: the lists of real listings, About, and the addresses search should know (src/lib/search).
      { source: "/browse", destination: "/api/browse" },
      { source: "/browse/:kind", destination: "/api/browse/:kind" },
      { source: "/browse/:kind/:category", destination: "/api/browse/:kind/:category" },
      { source: "/about", destination: "/api/browse/about" },
      { source: "/sitemap.xml", destination: "/api/sitemap" },
      // Old address: "/api/*" (empty until NEXT_PUBLIC_BASE_PATH is set).
      ...oldAddress.rewrites,
    ];
  },
  // Old addresses (empty until NEXT_PUBLIC_BASE_PATH is set); see oldAddressRules above.
  ...(basePath ? { redirects: async () => oldAddress.redirects } : {}),

  async headers() {
    return [
      {
        // `/:path*`, NOT `/(.*)`: under a basePath Next prefixes the pattern, and `/citizens/connect/(.*)` needs a
        // slash after the prefix, so the bare `/citizens/connect` (the app's front door) got no headers at all.
        // `/:path*` matches the bare prefix too. Pinned by src/__tests__/frontend/basePath.test.ts.
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          // What it blocks is reported to /api/csp-report (Vercel runtime logs, "[csp-report]").
          { key: "Content-Security-Policy", value: CSP },
          { key: "Reporting-Endpoints", value: `csp="${CSP_REPORT_PATH}"` },
        ],
      },
      ...NOT_FOR_SEARCH.map((source) => ({ source, headers: [{ key: "X-Robots-Tag", value: "noindex" }] })),
      // Hashed build outputs: cached for a year (QA plan PR F2). After the security rule, which stays first.
      ...IMMUTABLE_SOURCES.map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      })),
      // CORS for `/api/*` moved to src/middleware.ts (multi-origin allow-list:
      // deployed frontend + Capacitor shells + localhost dev — addendum §B2).
      // Static headers can only echo ONE origin, which broke the mobile shells.
    ];
  },
};

export default nextConfig;
