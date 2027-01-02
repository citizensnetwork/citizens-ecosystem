import type { Page, Route } from "@playwright/test";
import { FAKE_PROJECT, FAKE_PROJECT_CORS, mockAppShell, signInToFakeProject } from "./fake-project";

// ════════════════════════════════════════════════════════════════════
//  A Contributor with a full page, for the portal, the pull-up preferences
//  and "Catch us here" (migration 225): two places' worth of rows, events of
//  every state, the display tables, and a pop-up that really starts and ends.
//  Invented names and .example hosts only.
// ════════════════════════════════════════════════════════════════════

export const OWNER = { id: "55555555-5555-4555-8555-555555555555", email: "owner@owner.example", fullName: "Copper Kettle Coffee" };
/** The person who signs in. They own the organisation above, which has an id and a name of its own (migration 229). */
export const PERSON = { id: "66666666-6666-4666-8666-666666666666", email: OWNER.email, fullName: "Ann Baker" };
export const SLUG = "copper-kettle-coffee";
export const EVENTS = {
  soon: "e0000000-0000-4000-8000-000000000001",
  past: "e0000000-0000-4000-8000-000000000002",
  cancelled: "e0000000-0000-4000-8000-000000000003",
};
export const PLACE = "a0000000-0000-4000-8000-000000000001";
export const POP_UP = "b0000000-0000-4000-8000-000000000001";
const DAY = 86_400_000;
const at = (days: number, hours = 0) => new Date(Date.now() + days * DAY + hours * 3_600_000).toISOString();
// An event starts at ten in the morning in South Africa, whatever the hour the suite runs: two hours on from a late evening is the next day, and the form
// rightly refuses an end before the start (every run between 22:00 and midnight failed on it).
const tenOn = (days: number, hours = 0) => { const d = new Date(Date.now() + days * DAY + 7_200_000); d.setUTCHours(8 + hours, 0, 0, 0); return d.toISOString(); };

export type World = {
  popUp: Record<string, unknown> | null;
  applied: boolean;                                   // is migration 225 live in this world?
  choices: { surface: string; part: string; keys: string[]; titles?: Record<string, string> }[];
  details: Record<string, Record<string, unknown>> | null;   // what each listing says (migration 227), or null before it is live
  /** Does the database hold how a page looks (migration 235)? The row of each place that has a look of its own, or null before it is live. */
  looks: Record<string, Record<string, unknown>> | null;
  /** Is there room for the two colours that go with a page's own (migration 241), and what the organisation wears. null before it is live. */
  colours: { page_colour: string | null; page_accent: string | null; page_ground: string | null } | null;
  /** Can every button be put in order, and an event have an order of its own (migration 237)? */
  orders: boolean;
  /** The accounts they connected, as the public page answers them. */
  social: Record<string, unknown>;
  /** What they posted themselves. */
  news: { id: string; contributor_id: string; title: string; body: string; image_url: string | null; post_date: string }[];
  updates: { id: string; body: string; image_url: string | null; image_alt: string | null; comments_open: boolean; created_at: string }[];
  calls: string[];
  events: Record<string, unknown>[];
  /** Places beside The roastery, for an organisation with many. */
  more: { name: string; address: string }[];
};
export const morePlace = (n: number) => `c0000000-0000-4000-8000-${String(n + 1).padStart(12, "0")}`;

const OPTIONS: Record<string, { most: number | null; keys: string[]; off?: string[] }> = {
  "profile.button": { most: null, keys: ["message", "volunteer", "apply", "share"] },
  "page.section": { most: null, keys: ["places", "events", "past", "services", "activity", "about", "serve", "contact", "gallery", "socials", "posts"] },
  "profile.social": { most: null, keys: ["youtube", "instagram", "facebook", "tiktok"] },
  "pull_up.social": { most: 2, keys: ["youtube", "instagram", "facebook", "tiktok"] },
  "contributor.section": { most: null, keys: ["gallery", "events", "posts", "socials"] },
  "contributor.button": { most: 2, keys: ["message", "volunteer", "apply", "website"] },
  "place.section": { most: null, keys: ["gallery", "events", "posts", "socials"] },
  "place.button": { most: 2, keys: ["directions", "contact", "message", "volunteer", "website"] },
  "event.section": { most: null, keys: ["gallery", "events", "posts", "socials"], off: ["events", "posts", "socials"] },
  "event.button": { most: 2, keys: ["consider", "directions", "volunteer", "message", "website"] },
};
/** What migration 237 adds: the buttons after the main ones, every one of them as a main one, and what an event says about itself. */
const ORDERS: typeof OPTIONS = {
  ...OPTIONS,
  "contributor.button": { most: 2, keys: [...OPTIONS["contributor.button"].keys, "directions", "email", "save", "share", "qr"], off: ["directions", "email", "save", "share", "qr"] },
  "place.button": { most: 2, keys: [...OPTIONS["place.button"].keys, "save", "share"], off: ["save", "share"] },
  "event.button": { most: 2, keys: [...OPTIONS["event.button"].keys, "calendar", "share"], off: ["calendar", "share"] },
  "event.section": { most: null, keys: ["details", "updates", ...OPTIONS["event.section"].keys], off: OPTIONS["event.section"].off },
  "contributor.rest": { most: null, keys: ["save", "directions", "share", "message", "volunteer", "apply", "website", "email", "qr"] },
  "place.rest": { most: null, keys: ["save", "directions", "share", "contact", "message", "volunteer", "website"] },
  "event.rest": { most: null, keys: ["consider", "directions", "share", "message", "volunteer", "website", "calendar"] },
};
const detail = (kind: string, part: string, list: [string, string][]) => list.map(([key, label], sort) => ({ kind, part, key, label, sort }));
const DETAIL_OPTIONS = [
  ...detail("event", "cost", [["free", "Free"], ["paid", "Costs money"], ["gift", "Donation"]]),
  ...detail("event", "know", [["parking", "Parking"], ["step_free", "Step-free"], ["kids", "Kids welcome"]]),
  ...detail("place", "know", [["parking", "Parking"], ["wifi", "Wi-Fi"], ["toilets", "Toilets"]]),
];
/** What the database offers: the order of the full page is there once migration 235 is. */
const offered = (world: World) => Object.entries(world.orders ? ORDERS : OPTIONS).filter(([k]) => k !== "page.section" || !!world.looks);
const split = (k: string) => { const [surface, part] = k.split("."); return { surface, part }; };

/** What display_for(contributor) answers. */
export function displayFor(world: World) {
  const out: Record<string, Record<string, unknown>> = {};
  for (const [k, g] of offered(world)) {
    const { surface, part } = split(k);
    const own = world.choices.find((c) => c.surface === surface && c.part === part);
    (out[surface] ??= {})[part] = { show: own ? own.keys : g.keys.filter((x) => !g.off?.includes(x)), most: g.most, chosen: !!own, ...(world.details ? { titles: own?.titles ?? {} } : {}) };
  }
  return out;
}

export async function openPortalWorld(page: Page, patch: Partial<World> = {}): Promise<World> {
  const event = (id: string, title: string, days: number, status: string, extra = {}) => ({
    id, title, description: "Coffee, cinnamon and a long table.", date: tenOn(days), end_time: tenOn(days, 2), location: "Hatfield, Pretoria",
    category: "church-services", image_url: `https://img.example/${id}.svg`, latitude: -25.75, longitude: 28.23, created_by: OWNER.id,
    created_at: at(-40), status, visibility: "public", volunteering_enabled: true, ...extra,
  });
  const world: World = {
    popUp: null, applied: true, choices: [], details: null, looks: null, colours: null, orders: false, social: {}, news: [], updates: [], calls: [], more: [],
    events: [event(EVENTS.soon, "Carols and coffee", 2, "published"), event(EVENTS.past, "Latte art evening", -20, "published"), event(EVENTS.cancelled, "Rained-out brunch", 5, "cancelled")],
    ...patch,
  };
  const place = {
    id: PLACE, name: "The roastery", description: "Watch the beans go in.", address: "14 Example Lane, Hatfield, Pretoria", category_id: null,
    custom_category: "churches-ministries", image_url: "https://img.example/place.svg", latitude: -25.755, longitude: 28.24, created_by: OWNER.id,
    created_at: at(-60), status: "published", categories: null,
  };
  const placeNow = () => (world.looks ? { ...place, place_looks: world.looks[PLACE] ?? null } : place);
  const placesNow = () => [placeNow(), ...world.more.map((m, i) => ({ ...place, ...m, id: morePlace(i), ...(world.looks ? { place_looks: world.looks[morePlace(i)] ?? null } : {}) }))];
  const profile = {
    id: OWNER.id, full_name: OWNER.fullName, role: "contributor", contributor_kind: "business", category: "food-hospitality", contributor_slug: SLUG,
    bio: "Small-batch coffee from a trailer.", avatar_url: "https://img.example/logo.svg", logo_url: null, website_url: "https://kettle.example/",
    physical_address: "Hatfield, Pretoria", physical_latitude: -25.75, physical_longitude: 28.23, no_fixed_location: false, open_to_collaborate: true,
    gallery_urls: ["https://img.example/g1.svg", "https://img.example/g2.svg"], cover_photo_urls: [{ url: "https://img.example/cover.svg" }],
    contact_email: "hello@kettle.example", created_at: at(-90), contributor_status: "approved",
    ...(world.looks ? { page_colour: null, page_plain: false } : {}), ...world.colours,
  };

  await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
  await signInToFakeProject(page, {
    user: PERSON, profile: { role: "contributor", contributor_status: "approved" }, listing: profile,
    rpc: (fn) => {
      world.calls.push(`rpc ${fn}`);
      if (fn === "start_pop_up") {
        world.popUp = { id: POP_UP, contributor_id: OWNER.id, spot: "At the north gate", latitude: -25.752, longitude: 28.232, started_at: at(0), moved_at: at(0), ends_at: at(0, 3), asked_at: null, hidden_at: null };
        return { ok: true, id: POP_UP };
      }
      if (fn === "end_pop_up") { world.popUp = null; return { ok: true }; }
      if (fn === "confirm_pop_up" || fn === "report_pop_up") return { ok: true };
      return [];
    },
  });
  await page.route("https://img.example/**", (route: Route) => {
    const n = [...route.request().url()].reduce((t, c) => t + c.charCodeAt(0), 0) % 360;
    return route.fulfill({
      contentType: "image/svg+xml",
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><defs><linearGradient id="a" x2="0" y2="1"><stop stop-color="hsl(${n} 60% 72%)"/><stop offset="1" stop-color="hsl(${(n + 50) % 360} 55% 42%)"/></linearGradient></defs><rect width="800" height="800" fill="url(#a)"/><circle cx="560" cy="260" r="130" fill="hsl(${(n + 180) % 360} 70% 80%)"/></svg>`,
    });
  });
  await page.route("**/api/contributor/claim", (route: Route) => route.fulfill({ status: 404, json: { error: "nothing_to_claim" } }));
  await page.route("**/api/v1/events**", (route: Route) => route.fulfill({ json: { data: world.events.filter((e) => e.status === "published") } }));
  await page.route("**/api/v1/places**", (route: Route) => route.fulfill({ json: { data: placesNow() } }));
  await page.route(/\/api\/v1\/contributors(\?|$)/, (route: Route) => route.fulfill({ json: { data: [profile] } }));
  await page.route(new RegExp(`/api/v1/contributors/${SLUG}`), (route: Route) => route.fulfill({
    json: { data: { profile, upcoming_events: [], past_events: [], places: [place], services: ["Coffee cart"], moments: [], posts: [], social: world.social, display: world.applied ? displayFor(world) : null, counts: { followers: 0, events_total: 2, places_total: 1 } } },
  }));
  await page.route(/\/api\/contributor\/[^/]+\/analytics\?/, (route: Route) => {
    const kind = new URL(route.request().url()).searchParams.get("entity_type");
    const today = new Date().toISOString().slice(0, 10);
    const totals = kind === "event" ? { rsvps: 12, comments: 3, shares: 4 } : kind === "place" ? { follows: 5, shares: 1 } : { follows: 9, shares: 2 };
    return route.fulfill({ json: { totals, series: { rsvps: kind === "event" ? [{ date: today, value: 12 }] : [] } } });
  });
  await page.route(/\/api\/contributor\/[^/]+\/team$/, (route: Route) => route.fulfill({ json: { members: [], volunteers: [] } }));
  await page.route(/\/api\/contributor\/[^/]+\/drafts/, (route: Route) => route.fulfill({ json: { drafts: [] } }));
  await page.route(/\/api\/events\/[^/]+\/updates(\/[^/]+)?$/, (route: Route) => {
    const r = route.request();
    if (r.method() === "POST") {
      const update = { id: `f0000000-0000-4000-8000-00000000000${world.updates.length + 1}`, body: (r.postDataJSON() as { body: string }).body, image_url: null, image_alt: null, comments_open: true, created_at: at(0) };
      world.updates.unshift(update);
      return route.fulfill({ status: 201, json: { update, told: 2 } });
    }
    if (r.method() === "DELETE") { world.updates.shift(); return route.fulfill({ json: { ok: true } }); }
    return route.fulfill({ json: { updates: world.updates } });
  });
  await page.route(/\/api\/(listing-taps|shares)$/, (route: Route) => { world.calls.push(`${route.request().url().split("/api/")[1]} ${route.request().postData()}`); return route.fulfill({ json: { ok: true } }); });

  const missing = { status: 404, headers: FAKE_PROJECT_CORS, json: { code: "PGRST205", message: "not found" } };
  const table = (name: string, get: (url: URL) => unknown, write?: (route: Route) => unknown) => page.route(`${FAKE_PROJECT}/rest/v1/${name}**`, (route: Route) => {
    const r = route.request();
    if (r.method() === "OPTIONS") return route.fallback();
    if (["contributor_pop_ups", "display_groups", "display_options", "contributor_display", "listing_taps"].includes(name) && !world.applied || name.startsWith("listing_detail") && !world.details) return route.fulfill(missing);
    if (r.method() !== "GET") { world.calls.push(`${r.method()} ${name} ${r.postData() ?? ""}`); if (write) write(route); return route.fulfill({ status: 201, headers: FAKE_PROJECT_CORS, json: [] }); }
    return route.fulfill({ headers: FAKE_PROJECT_CORS, json: get(new URL(r.url())) });
  });
  const mine = (rows: Record<string, unknown>[]) => (url: URL) => {
    const owner = url.searchParams.get("contributor_id");
    return owner?.startsWith("eq.") ? rows.filter((r) => r.created_by === owner.slice(3)).map((r) => ({ ...r, created_by: PERSON.id, contributor_id: OWNER.id })) : [];
  };
  await table("events", mine(world.events), (route) => {
    const id = new URL(route.request().url()).searchParams.get("id")?.replace(/^eq\./, "");
    const row = world.events.find((e) => e.id === id);
    if (row) Object.assign(row, route.request().postDataJSON());
  });
  await page.route((url) => url.origin + url.pathname === `${FAKE_PROJECT}/rest/v1/places`, (route: Route) => {
    const r = route.request();
    if (r.method() === "OPTIONS") return route.fallback();
    const url = new URL(r.url());
    if (!world.looks && (url.searchParams.get("select") ?? "").includes("place_looks")) return route.fulfill({ status: 400, headers: FAKE_PROJECT_CORS, json: { code: "PGRST200", message: "no relationship" } });
    if (r.method() !== "GET") {
      world.calls.push(`${r.method()} places ${r.postData() ?? ""}`);
      Object.assign(place, r.postDataJSON());
      return route.fulfill({ headers: FAKE_PROJECT_CORS, json: { ...place, created_by: PERSON.id, contributor_id: OWNER.id } });
    }
    return route.fulfill({ headers: FAKE_PROJECT_CORS, json: mine(placesNow())(url) });
  });
  await page.route(`${FAKE_PROJECT}/rest/v1/place_looks**`, (route: Route) => {
    const r = route.request();
    if (r.method() === "OPTIONS") return route.fallback();
    if (!world.looks) return route.fulfill(missing);
    world.calls.push(`${r.method()} place_looks ${r.postData() ?? ""}`);
    if (r.method() === "POST") { const row = r.postDataJSON() as Record<string, unknown>; world.looks[String(row.place_id)] = row; }
    return route.fulfill({ status: 201, headers: FAKE_PROJECT_CORS, json: [] });
  });
  await table("contributor_pop_ups", () => (world.popUp ? [world.popUp] : []));
  await table("display_groups", () => offered(world).map(([k, g]) => ({ ...split(k), most: g.most })));
  await table("display_options", () => offered(world).flatMap(([k, g]) => g.keys.map((key, sort) => ({ ...split(k), key, sort, is_default: !g.off?.includes(key) }))));
  await table("contributor_display", () => world.choices, (route) => {
    if (route.request().method() === "DELETE") { world.choices = []; return; }
    const row = route.request().postDataJSON() as World["choices"][number];
    world.choices = world.choices.filter((c) => c.surface !== row.surface || c.part !== row.part).concat({ surface: row.surface, part: row.part, keys: row.keys, titles: row.titles });
  });
  await table("listing_detail_options", () => DETAIL_OPTIONS);
  await table("news_posts", () => world.news);
  // one row for each listing that says something: an update finds it or answers with nothing, and then the app makes one
  await page.route(`${FAKE_PROJECT}/rest/v1/listing_details**`, (route: Route) => {
    const r = route.request();
    if (r.method() === "OPTIONS") return route.fallback();
    const says = world.details;
    if (!says) return route.fulfill(missing);
    const url = new URL(r.url());
    const id = (url.searchParams.get("event_id") ?? url.searchParams.get("place_id") ?? "").replace(/^eq\./, "");
    const one = (r.headers().accept ?? "").includes("vnd.pgrst.object");
    if (r.method() === "GET") return route.fulfill({ headers: FAKE_PROJECT_CORS, json: one ? says[id] ?? null : says[id] ? [says[id]] : [] });
    const row = r.postData() ? r.postDataJSON() as Record<string, unknown> : {};
    world.calls.push(`${r.method()} listing_details ${r.postData() ?? ""}`);
    if (r.method() === "PATCH") { if (!says[id]) return route.fulfill({ headers: FAKE_PROJECT_CORS, json: [] }); Object.assign(says[id], row); return route.fulfill({ headers: FAKE_PROJECT_CORS, json: [{ id }] }); }
    if (r.method() === "DELETE") delete says[id];
    if (r.method() === "POST") says[String(row.event_id ?? row.place_id)] = row;
    return route.fulfill({ status: 201, headers: FAKE_PROJECT_CORS, json: [] });
  });
  await table("listing_taps", () => [
    { entity_type: "event", entity_id: EVENTS.past, kind: "open", platform: "", taps: 31 },
    { entity_type: "place", entity_id: PLACE, kind: "directions", platform: "", taps: 7 },
    { entity_type: "contributor", entity_id: OWNER.id, kind: "social", platform: "instagram", taps: 14 },
  ]);
  return world;
}
