// @vitest-environment node
/** /c, /p, /e, /browse, /about and /sitemap.xml as a visitor without a script reads them (src/app/api/page, browse, sitemap). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_OWNER_ID } from "@/lib/demoOwner";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, fail: false, asked: [] as string[] }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from(table: string) {
      const tests: ((r: Row) => boolean)[] = [];
      const run = () => (db.fail ? { data: null, error: { message: "down" } } : { data: (db.tables[table] ?? []).filter((r) => tests.every((t) => t(r))), error: null });
      const b: Record<string, unknown> = {
        select: (c: string) => (db.asked.push(c), b), order: () => b, range: () => b, or: () => b, not: () => b,
        eq: (c: string, v: unknown) => (tests.push((r) => r[c] === v), b), is: (c: string, v: unknown) => (tests.push((r) => (r[c] ?? null) === v), b), gte: (c: string, v: string) => (tests.push((r) => String(r[c]) >= v), b),
        maybeSingle: async () => { const got = run(); return { ...got, data: got.data?.[0] ?? null }; },
        then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, no),
      };
      return b;
    },
  }),
}));
const limit = vi.hoisted(() => ({ success: true }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: async () => ({ success: limit.success, resetMs: 0 }) }));
vi.mock("@/lib/search/shell", () => ({ readShell: async () => '<html><head><!--search:head--><title>x</title><!--/search:head--></head><body><div id="root"><!--search:read--><!--/search:read--></div><script src="app/all.js"></script></body></html>' }));

const ORG = "11111111-1111-4111-8111-000000000001";
const PLACE = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const EVENT = "0f8fad5b-d9cb-469f-a165-70867728950e";
const LONG = "A long enough line of their own words about what they really do.";
const later = new Date(Date.now() + 3 * 86_400_000).toISOString();
const org = (over: Row = {}): Row => ({ id: ORG, full_name: "Anchor Radio", contributor_slug: "anchor-radio", contributor_category: "media-broadcasting", bio: LONG, contributor_status: "approved", contributor_hidden: false, deleted_at: null, physical_address: "Hatfield, Pretoria", whatsapp_number: "+27710000000", contributor_contact_email: "a@b.test", ...over });
const place = (over: Row = {}): Row => ({ id: PLACE, name: "Anchor House", description: LONG, status: "published", contributor_id: ORG, address: "Hatfield, Pretoria", phone: "0120000000", ...over });
const event = (over: Row = {}): Row => ({ id: EVENT, title: "Open Evening", description: LONG, date: later, end_time: null, location: "Hatfield, Pretoria", category: "worship-prayer", status: "published", visibility: "public", contributor_id: ORG, place_id: PLACE, ...over });

const visit = async (kind: string, key: string) => {
  const { GET } = await import("@/app/api/page/[kind]/[key]/route");
  const res = await GET(new Request("http://x.test/"), { params: Promise.resolve({ kind, key }) });
  return { res, html: await res.text() };
};
const browse = async (...path: string[]) => {
  const { GET } = await import("@/app/api/browse/[[...path]]/route");
  const res = await GET(new Request("http://x.test/"), { params: Promise.resolve({ path }) });
  return { res, html: await res.text() };
};
const sitemap = async () => {
  const { GET } = await import("@/app/api/sitemap/route");
  const res = await GET(new Request("http://x.test/"));
  return { res, xml: await res.text() };
};

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.test");
  db.fail = false;
  db.asked = [];
  limit.success = true;
  db.tables = { contributors: [org()], places: [place()], events: [event()], offered_services: [], service_areas: [{ name: "Pretoria", level: "place" }] };
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("one listing", () => {
  it("is the app's own page with the listing's words and links in it, kept for everybody", async () => {
    const { res, html } = await visit("c", "anchor-radio");
    expect(res.status).toBe(200);
    expect(html).toContain("<title>Anchor Radio: Christian media in Pretoria · Citizens Connect</title>");
    expect(html).toContain("<h1>Anchor Radio</h1>");
    expect(html).toContain(`href="/e/${EVENT}"`);
    expect(html).toContain(`href="/p/${PLACE}"`);
    expect(html).toContain('<script src="app/all.js">');
    expect(res.headers.get("cache-control")).toContain("s-maxage");
  });
  it("a place and an event name who is behind them", async () => {
    for (const [kind, key] of [["p", PLACE], ["e", EVENT]]) expect((await visit(kind, key)).html).toContain('<a href="/c/anchor-radio">Anchor Radio</a>');
  });
  it("a place with no photo of its own is shared with its organisation's, unless it opens without one", async () => {
    db.tables.contributors = [org({ cover_photo_urls: [{ url: "https://i.example/cover.jpg" }], logo_url: "https://i.example/logo.png" })];
    expect((await visit("p", PLACE)).html).toContain('og:image" content="https://i.example/cover.jpg"');
    db.tables.places = [place({ image_url: "https://i.example/own.jpg", place_looks: { logo_url: null, plain: true } })];
    expect((await visit("p", PLACE)).html).toContain('og:image" content="https://i.example/logo.png"');
  });
  it("never asks for a phone number, an e-mail address or whose account it is", async () => {
    for (const [kind, key] of [["c", "anchor-radio"], ["p", PLACE], ["e", EVENT]]) await visit(kind, key);
    await browse();
    expect(db.asked.join(",")).not.toMatch(/phone|email|whatsapp|created_by|provider_id/);
  });
  it("what a guest cannot see answers 404, says nothing about it and is not kept", async () => {
    db.tables = { ...db.tables, contributors: [org({ contributor_hidden: true })], places: [place({ status: "cancelled" })], events: [event({ visibility: "private", title: "Secret" })] };
    for (const [kind, key] of [["c", "anchor-radio"], ["p", PLACE], ["e", EVENT], ["e", "not-an-id"], ["c", "Bad Name"], ["x", EVENT]]) {
      const { res, html } = await visit(kind, key);
      expect([res.status, res.headers.get("cache-control")], key).toEqual([404, "no-store"]);
      expect(html).toContain('content="noindex"');
      expect(html).toContain("app/all.js"); // the app still opens: an owner sees their own hidden listing
      expect(html).not.toMatch(/Secret|Anchor/);
    }
  });
  it("a demo listing opens for people and tells search to leave it", async () => {
    db.tables.places = [place({ contributor_id: DEMO_OWNER_ID })];
    const { res, html } = await visit("p", PLACE);
    expect(res.status).toBe(200);
    expect(html).toContain('content="noindex"');
    expect(html).not.toContain("ld+json");
  });
  it("a listing whose organisation is hidden leaves search with it", async () => {
    db.tables.contributors = [org({ contributor_hidden: true })];
    expect((await visit("e", EVENT)).html).toContain('content="noindex"');
  });
  it("still opens the app when the database is away or somebody asks too much, without calling the listing gone", async () => {
    db.fail = true;
    const away = await visit("c", "anchor-radio");
    db.fail = false;
    limit.success = false;
    const busy = await visit("c", "anchor-radio");
    for (const { res, html } of [away, busy]) {
      expect([res.status, res.headers.get("cache-control")]).toEqual([503, "no-store"]);
      expect(html).toContain("app/all.js");
      expect(html).not.toContain("noindex");
    }
  });
});

describe("a checkout with no database", () => {
  it("opens the app and says nothing about the address", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const { res, html } = await visit("c", "anchor-radio");
    expect([res.status, res.headers.get("cache-control")]).toEqual([200, "no-store"]);
    expect(html).not.toMatch(/noindex|Anchor/);
  });
});

describe("the lists, About and the sitemap", () => {
  it("lists real listings as links, and nothing of the demo account", async () => {
    db.tables.contributors.push(org({ id: DEMO_OWNER_ID, full_name: "Demo", contributor_slug: "demo" }));
    db.tables.places.push(place({ id: "demo-place", name: "Demo Café", contributor_id: DEMO_OWNER_ID }));
    const { xml } = await sitemap();
    expect(xml).toContain("<loc>https://219.co.za/citizens/connect/c/anchor-radio</loc>");
    expect(xml).toContain("<loc>https://219.co.za/citizens/connect/browse/events</loc>");
    for (const text of [xml, (await browse("places")).html, (await browse("organisations")).html, (await browse()).html]) expect(text).not.toMatch(/demo/i);
    expect((await browse("events")).html).toContain(`href="/e/${EVENT}"`);
  });
  it("About always opens, and a list that does not exist is a 404", async () => {
    const about = await browse("about");
    expect(about.html).toContain("<h1>What is Citizens Connect?</h1>");
    expect((await browse("jobs")).res.status).toBe(404);
    db.fail = true;
    expect((await browse("about")).res.status).toBe(200);
    expect((await browse("events")).res.status).toBe(503);
  });
  it("a sitemap that cannot be read is a 503, so a crawler keeps the one it has", async () => {
    db.fail = true;
    expect((await sitemap()).res.status).toBe(503);
  });
});
