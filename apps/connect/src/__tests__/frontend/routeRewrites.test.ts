/**
 * C15: the server must serve index.html for exactly the paths routes.tsx owns,
 * and nothing else. If next.config.ts's list drifts from the route table a deep
 * link 404s; if it ever becomes a catch-all it shadows /api, /auth and the static
 * files. This keeps the two in lockstep.
 */
import { describe, it, expect, beforeAll } from "vitest";
import nextConfig, { LEGAL_PAGES } from "../../../next.config";
import words from "../../../config/search-words.json";
import { loadFrontend } from "./support/loadFrontend";

type Nav = { page: string; params: Record<string, unknown> };
type Routes = { pathFor: (nav: Nav) => string | null; PREFIXES: string[] };
type Rewrite = { source: string; destination: string; has?: { type: string; key: string; value: string }[] };

let R: Routes;
let rewrites: Rewrite[];
/** The rewrites to the legal pages (static HTML), kept apart from the app's own. */
let legal: Rewrite[];
/** The plain pages that need no script (src/lib/search), apart from the app's own too. */
let plain: Rewrite[];
const isPlain = (r: Rewrite) => /^\/api\/(browse|sitemap)(\/|$)/.test(r.destination);

const escapeRegExp = (literal: string) => literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Does a Next.js `source` pattern (`/e/:id`) match this concrete path? One segment per `:param`. */
const matches = (source: string, path: string) =>
  new RegExp("^" + source.split(/:[A-Za-z]+/).map(escapeRegExp).join("[^/]+") + "$").test(path);

beforeAll(async () => {
  R = loadFrontend("routes.tsx").CC_ROUTES as Routes;
  const all = (await nextConfig.rewrites!()) as Rewrite[];
  legal = all.filter((r) => r.destination.startsWith("/legal/"));
  plain = all.filter(isPlain);
  rewrites = all.filter((r) => !r.destination.startsWith("/legal/") && !isPlain(r));
});

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";

describe("next.config.ts rewrites ↔ routes.tsx", () => {
  it("serves the app's page for every route: index.html, a screen's own copy of it, or one with a listing's words in it", () => {
    expect(rewrites.length).toBeGreaterThan(10);
    const to = Object.fromEntries(rewrites.map((r) => [r.source, r.destination]));
    const own = Object.fromEntries(Object.entries(to).filter(([, d]) => d !== "/index.html"));
    expect(own).toEqual({
      "/explore": "/screens/explore.html", "/discover": "/screens/explore.html", "/do": "/screens/do.html", "/lets": "/screens/lets.html", "/lets/:slug": "/screens/lets.html", "/community": "/screens/community.html",
      "/c/:key": "/api/page/c/:key", "/p/:key": "/api/page/p/:key", "/e/:key": "/api/page/e/:key", "/e/:key/updates/:update": "/api/page/e/:key",
    });
    // each of those copies is one the build writes: a screen with words of its own (config/search-words.json)
    for (const d of Object.values(own)) if (d.startsWith("/screens/")) expect(Object.keys(words.screens)).toContain(d.slice(9, -5));
    expect(Object.keys(words.screens).filter((s) => s !== "home").sort()).toEqual([...new Set(Object.values(own).filter((d) => d.startsWith("/screens/")).map((d) => d.slice(9, -5)))].sort());
  });

  it("the plain pages for search have addresses no screen uses", () => {
    expect(plain.map((r) => r.source)).toEqual(["/browse", "/browse/:kind", "/browse/:kind/:category", "/about", "/sitemap.xml"]);
    for (const r of plain) expect(R.PREFIXES).not.toContain(r.source.split("/")[1]);
  });

  it("asks search to leave a person's own screens and the API alone, and nothing else", async () => {
    const quiet = (await nextConfig.headers!()).filter((r) => r.headers.some((x) => x.key === "X-Robots-Tag"));
    for (const r of quiet) expect(r.headers).toEqual([{ key: "X-Robots-Tag", value: "noindex" }]);
    const firsts = quiet.map((r) => r.source.split("/")[1]).sort();
    expect(firsts).toEqual(["admin", "api", "apply", "dashboard", "me", "messages", "notifications", "onboarding", "settings", "u", "upgrade"]);
    // the pages search is meant to read are answered from under /api as well: a rule for all of /api could keep them out
    expect(quiet.map((r) => r.source).filter((x) => x.startsWith("/api"))).toEqual(["/api/v1/:path*"]);
  });

  it("covers every path the route table can produce", () => {
    const navs: Nav[] = [
      { page: "home", params: {} },
      { page: "explore", params: {} },
      { page: "do", params: {} },
      { page: "lets", params: {} },
      { page: "community", params: {} },
      { page: "series", params: { slug: "open-your-table-1a2b" } },
      { page: "series", params: { slug: "open-your-table-1a2b", item: ID } },
      { page: "messages", params: {} },
      { page: "messages", params: { convId: ID } },
      { page: "notifications", params: {} },
      { page: "settings", params: {} },
      { page: "apply", params: {} },
      { page: "onboarding", params: {} },
      { page: "dashboard", params: {} },
      { page: "dashboard", params: { tab: "events" } },
      { page: "admin", params: {} },
      { page: "admin", params: { tab: "contributors" } },
      { page: "admin", params: { tab: "citizens" } },
      { page: "event", params: { id: ID } },
      { page: "place", params: { id: ID } },
      { page: "profile", params: { slug: "impact-radio" } },
      { page: "profile", params: { id: ID } },
      { page: "profile", params: {} },
      { page: "intake-upgrade", params: { token: "ab".repeat(32) } },
      { page: "intake-upgrade", params: { token: "cd".repeat(32), intent: "decline" } },
    ];
    for (const n of navs) {
      const path = R.pathFor(n)!;
      expect(
        rewrites.some((r) => matches(r.source, path)),
        `${path} has no rewrite`,
      ).toBe(true);
    }
    // the legacy alias too
    expect(rewrites.some((r) => matches(r.source, "/map"))).toBe(true);
  });

  it("owns exactly the first path segments routes.tsx declares", () => {
    const first = new Set(rewrites.filter((r) => r.source !== "/").map((r) => r.source.split("/")[1]));
    expect([...first].sort()).toEqual([...R.PREFIXES].sort());
  });

  it("is never a catch-all and never touches the API, auth or static files", () => {
    for (const r of rewrites) {
      expect(r.source, r.source).not.toMatch(/\*|\(|\.\./);
      expect(r.source, r.source).not.toMatch(/^\/(api|auth|_next|vendor|app|assets|icons|index\.html|sw\.js|manifest\.json|config\.js)(\/|$)/);
    }
    for (const p of ["/api/v1/events", "/auth/callback", "/_next/static/x.js", "/vendor/maplibre-gl/maplibre-gl.mjs", "/app/store.tsx", "/index.html", "/sw.js", "/foo", "/dashboard/a/b"]) {
      expect(
        rewrites.some((r) => matches(r.source, p)),
        `${p} must NOT be rewritten`,
      ).toBe(false);
    }
  });

  it("serves exactly the three legal pages from public/legal/, one fixed path each", () => {
    expect(legal).toEqual(LEGAL_PAGES.map((p) => ({ source: `/${p}`, destination: `/legal/${p}.html` })));
    expect([...LEGAL_PAGES].sort()).toEqual(["data-deletion", "privacy", "terms"]);
    for (const p of LEGAL_PAGES) expect(R.PREFIXES).not.toContain(p);
  });

  it("no longer redirects / or /c/<slug> to /index.html?c= (they are rewrites now, so the path stays in the bar)", () => {
    expect(nextConfig.redirects).toBeUndefined();
  });
});
