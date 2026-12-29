/**
 * C15: the server must serve index.html for exactly the paths routes.tsx owns,
 * and nothing else. If next.config.ts's list drifts from the route table a deep
 * link 404s; if it ever becomes a catch-all it shadows /api, /auth and the static
 * files. This keeps the two in lockstep.
 */
import { describe, it, expect, beforeAll } from "vitest";
import nextConfig, { LEGAL_PAGES } from "../../../next.config";
import { LINK_READER_PATTERN, LINK_READERS } from "../../lib/contributors/shareCard";
import { loadFrontend } from "./support/loadFrontend";

type Nav = { page: string; params: Record<string, unknown> };
type Routes = { pathFor: (nav: Nav) => string | null; PREFIXES: string[] };
type Rewrite = { source: string; destination: string; has?: { type: string; key: string; value: string }[] };

let R: Routes;
let rewrites: Rewrite[];
/** The rewrites to the legal pages (static HTML), kept apart from the app's own. */
let legal: Rewrite[];
/** The rewrites for the apps that draw a link before it is opened (api/share), and where they stand in the list. */
let cards: Rewrite[];
let order: string[];

const escapeRegExp = (literal: string) => literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Does a Next.js `source` pattern (`/e/:id`) match this concrete path? One segment per `:param`. */
const matches = (source: string, path: string) =>
  new RegExp("^" + source.split(/:[A-Za-z]+/).map(escapeRegExp).join("[^/]+") + "$").test(path);

beforeAll(async () => {
  R = loadFrontend("routes.tsx").CC_ROUTES as Routes;
  const all = (await nextConfig.rewrites!()) as Rewrite[];
  legal = all.filter((r) => r.destination.startsWith("/legal/"));
  cards = all.filter((r) => r.destination.startsWith("/api/share/"));
  order = all.map((r) => r.destination);
  rewrites = all.filter((r) => !r.destination.startsWith("/legal/") && !r.destination.startsWith("/api/share/"));
});

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";

describe("next.config.ts rewrites ↔ routes.tsx", () => {
  it("serves the same index.html for every route, and for nothing else", () => {
    expect(rewrites.length).toBeGreaterThan(10);
    for (const r of rewrites) expect(r.destination, r.source).toBe("/index.html");
  });

  it("sends only the apps that draw a link to the card of an organisation, a place or an event, before the page", () => {
    expect(cards.map((r) => [r.source, r.destination])).toEqual([
      ["/c/:key", "/api/share/c/:key"], ["/p/:key", "/api/share/p/:key"], ["/e/:key", "/api/share/e/:key"],
    ]);
    expect(order.lastIndexOf("/api/share/e/:key")).toBeLessThan(order.indexOf("/index.html"));
    for (const r of cards) expect(r.has).toEqual([{ type: "header", key: "user-agent", value: LINK_READER_PATTERN }]);
    const reads = new RegExp(`^${LINK_READER_PATTERN}$`);
    for (const name of LINK_READERS) expect(reads.test(`Mozilla/5.0 (compatible; ${name}/1.0)`), name).toBe(true);
    for (const person of [
      "Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/490.0]",
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    ]) expect(reads.test(person), person).toBe(false);
  });

  it("covers every path the route table can produce", () => {
    const navs: Nav[] = [
      { page: "home", params: {} },
      { page: "explore", params: {} },
      { page: "do", params: {} },
      { page: "lets", params: {} },
      { page: "community", params: {} },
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
