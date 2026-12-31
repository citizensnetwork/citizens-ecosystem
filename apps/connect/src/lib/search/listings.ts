/**
 * The listings a search engine may read, as a guest reads them.
 * ----------------------------------------------------------------
 * The reads use the public key and nobody's session, ask for the same rows /api/v1 gives everybody (approved and not hidden, published,
 * public), and never a phone number, an e-mail address or a person's name. So an answer can be kept for everyone.
 *
 * `open` decides whether search may list it: never a demo listing (lib/demoOwner) or a test organisation's (config), never one with hardly a word of its own, never an event
 * that is over. A listing that is not open still opens for people; it only carries "noindex".
 */
import { createClient } from "@supabase/supabase-js";
import { coercePublicUrl } from "@/lib/publicUrl";
import { isDemoOwner } from "@/lib/demoOwner";
import { isValidUUID } from "@/lib/validation";
import { categoryWords, words } from "./words";
import { townOf, type Town } from "./town";

export interface Listing {
  kind: "events" | "places" | "organisations";
  id: string;
  /** The page's address inside the app. */
  path: string;
  name: string;
  words: string;
  category: string | null;
  address: string;
  town: string;
  lat: number | null;
  lng: number | null;
  /** Its cover, "" for none or when its owner chose a page that opens without one; its logo; and the one of the two it is shown with. */
  photo: string;
  logo: string;
  image: string;
  plain: boolean;
  /** Its own pages elsewhere: website first. https only. */
  links: string[];
  hours: string;
  start: string;
  end: string;
  ownerId: string | null;
  placeId: string | null;
  timeZone: string;
  open: boolean;
}
export interface Offer { category: string; headline: string; details: string; ownerId: string }

type Row = Record<string, unknown>;
type Client = ReturnType<typeof guestClient>;

/** A checkout with no database set up (a fresh one, or the browser tests) has nothing to read: the app opens as it is. */
export const hasDatabase = () => !!process.env.NEXT_PUBLIC_SUPABASE_URL;

export function guestClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder-key-for-prerender",
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
  );
}

const ORG = "id,full_name,contributor_slug,contributor_category,bio,logo_url,avatar_url,cover_photo_urls,page_plain,website_url,instagram_handle,facebook_url,tiktok_handle,youtube_url,x_handle,linkedin_url,physical_address,physical_latitude,physical_longitude,contributor_no_fixed_location,timezone";
const PLACE = "id,name,description,address,latitude,longitude,image_url,website,open_hours,contributor_id,categories(slug),place_looks(logo_url,plain)";
const EVENT = "id,title,description,date,end_time,location,latitude,longitude,category,image_url,website_url,contributor_id,place_id";

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const https = (v: unknown) => {
  const url = coercePublicUrl(v);
  return url && url.startsWith("https://") ? url : "";
};
/** A handle or an address of theirs as a link. */
const social = (v: unknown, base: string) => (/^[\w.-]+$/.test(text(v).replace(/^@/, "")) ? base + text(v).replace(/^@/, "") : https(v));
/** Photo before logo, and no photo on a page that opens without one (the page editor's choice: contributors.page_plain, place_looks). */
const pictures = (cover: string, logo: string, plain: boolean) => ({ photo: plain ? "" : cover, logo, image: (!plain && cover) || logo, plain });
const one = (v: unknown) => (Array.isArray(v) ? v[0] : v) as Row | null | undefined;
/** Whose listings search may hear of: not the demo owner's, and not an organisation kept for trying things out (config, testOrganisations). */
const forSearch = (ownerId: string | null) => !!ownerId && !isDemoOwner(ownerId) && !words.testOrganisations.ids.includes(ownerId);
const enough = (own: string) => own.length >= words.openToSearch.ownWords;

export function orgFrom(r: Row, towns: readonly Town[]): Listing {
  const settled = r.contributor_no_fixed_location !== true;
  const address = settled ? text(r.physical_address) : "";
  const covers = Array.isArray(r.cover_photo_urls) ? (r.cover_photo_urls as { url?: unknown }[]) : [];
  const own = text(r.bio);
  const id = text(r.id);
  return {
    kind: "organisations", id, path: `/c/${text(r.contributor_slug) || id}`, name: text(r.full_name), words: own, category: text(r.contributor_category) || null, address,
    town: settled ? townOf(address, num(r.physical_latitude), num(r.physical_longitude), towns) : "",
    lat: null, lng: null, ...pictures(https(covers[0]?.url), https(r.logo_url) || https(r.avatar_url), r.page_plain === true),
    links: [
      https(r.website_url), social(r.facebook_url, "https://www.facebook.com/"), social(r.instagram_handle, "https://www.instagram.com/"), social(r.youtube_url, "https://www.youtube.com/@"),
      social(r.tiktok_handle, "https://www.tiktok.com/@"), social(r.x_handle, "https://x.com/"), https(r.linkedin_url),
    ].filter(Boolean),
    hours: "", start: "", end: "", ownerId: id, placeId: null, timeZone: text(r.timezone) || words.timeZone,
    open: !!text(r.full_name) && enough(own) && forSearch(id),
  };
}

export function placeFrom(r: Row, towns: readonly Town[]): Listing {
  const own = text(r.description);
  const address = text(r.address);
  const lat = num(r.latitude);
  const lng = num(r.longitude);
  const look = one(r.place_looks);
  const ownerId = text(r.contributor_id) || null;
  return {
    kind: "places", id: text(r.id), path: `/p/${text(r.id)}`, name: text(r.name), words: own, category: text(one(r.categories)?.slug) || null, address, town: townOf(address, lat, lng, towns), lat, lng,
    ...pictures(https(r.image_url), https(look?.logo_url), look?.plain === true), links: [https(r.website)].filter(Boolean), hours: text(r.open_hours), start: "", end: "", ownerId, placeId: null, timeZone: words.timeZone,
    open: !!text(r.name) && enough(own) && forSearch(ownerId),
  };
}

/** An event is over at its end, or at the end of a day when nobody said when it ends. */
const DAY = 86_400_000;
export const isOver = (e: Pick<Listing, "start" | "end">, now: number) => (Date.parse(e.end) || Date.parse(e.start) + DAY) < now;

export function eventFrom(r: Row, towns: readonly Town[], now: number): Listing {
  const own = text(r.description);
  const address = text(r.location);
  const lat = num(r.latitude);
  const lng = num(r.longitude);
  const ownerId = text(r.contributor_id) || null;
  const e: Listing = {
    kind: "events", id: text(r.id), path: `/e/${text(r.id)}`, name: text(r.title), words: own, category: text(r.category) || null, address, town: townOf(address, lat, lng, towns), lat, lng,
    ...pictures(https(r.image_url), "", false), links: [https(r.website_url)].filter(Boolean), hours: "", start: text(r.date), end: text(r.end_time), ownerId, placeId: text(r.place_id) || null,
    timeZone: words.timeZone, open: false,
  };
  // An event with no organisation behind it is somebody's own: it opens from a link and stays out of search. So does a members' evening (no words for it).
  e.open = !!e.name && enough(own) && forSearch(ownerId) && !!categoryWords("events", e.category) && !isOver(e, now);
  return e;
}

class ReadFailed extends Error {}
const PAGE = 1000;
const PAGES = 20;
type Answer = { data: unknown; error: { message: string } | null };
async function every(read: (from: number, to: number) => PromiseLike<Answer>): Promise<Row[]> {
  const all: Row[] = [];
  for (let i = 0; i < PAGES; i += 1) {
    const { data, error } = await read(i * PAGE, (i + 1) * PAGE - 1);
    if (error) throw new ReadFailed(error.message);
    const got = (data ?? []) as Row[];
    all.push(...got);
    if (got.length < PAGE) break;
  }
  return all;
}

const readTowns = (db: Client) => every((a, b) => db.from("service_areas").select("name,centroid_lat,centroid_lng,bbox_south,bbox_west,bbox_north,bbox_east").eq("level", "place").order("id").range(a, b)) as unknown as Promise<Town[]>;
const orgs = (db: Client) => db.from("contributors").select(ORG).eq("contributor_status", "approved").eq("contributor_hidden", false).is("deleted_at", null);
const places = (db: Client) => db.from("places").select(PLACE).eq("status", "published");
const events = (db: Client) => db.from("events").select(EVENT).eq("status", "published").eq("visibility", "public");

/** Everything search may list, newest rules applied: what the lists and the sitemap are made of. */
export async function readOpen(now: number, db: Client = guestClient()): Promise<{ listings: Listing[]; offers: Offer[] }> {
  const since = new Date(now - DAY).toISOString();
  const [towns, orgRows, placeRows, eventRows, offerRows] = await Promise.all([
    readTowns(db),
    every((a, b) => orgs(db).order("id").range(a, b)),
    every((a, b) => places(db).order("id").range(a, b)),
    every((a, b) => events(db).or(`date.gte.${since},end_time.gte.${since}`).order("date").order("id").range(a, b)),
    every((a, b) => db.from("offered_services").select("category_id,headline,details,contributor_id").eq("status", "live").not("contributor_id", "is", null).order("id").range(a, b)),
  ]);
  const organisations = orgRows.map((r) => orgFrom(r, towns)).filter((x) => x.open);
  const shown = new Set(organisations.map((o) => o.id));
  // a listing whose organisation is hidden or gone is not search's business either
  const theirs = (x: Listing) => x.open && !!x.ownerId && shown.has(x.ownerId);
  const byName = (a: Listing, b: Listing) => a.name.localeCompare(b.name, words.locale);
  return {
    listings: [...eventRows.map((r) => eventFrom(r, towns, now)).filter(theirs), ...placeRows.map((r) => placeFrom(r, towns)).filter(theirs).sort(byName), ...organisations.sort(byName)],
    offers: offerRows.map((r) => ({ category: text(r.category_id), headline: text(r.headline), details: text(r.details), ownerId: text(r.contributor_id) })).filter((o) => shown.has(o.ownerId)),
  };
}

export interface Found { listing: Listing; owner: Listing | null; place: Listing | null; events: Listing[]; places: Listing[] }
const AROUND = 12;

/** One listing by the address of its page, with what stands around it: null when a guest would find nothing there. */
export async function readListing(kind: string, key: string, now: number, db: Client = guestClient()): Promise<Found | null> {
  const id = isValidUUID(key) ? key.toLowerCase() : null;
  const readOne = async (query: PromiseLike<Answer>): Promise<Row | null> => {
    const { data, error } = await query;
    if (error) throw new ReadFailed(error.message);
    return (data as Row | null) ?? null;
  };
  if (kind !== "c" && !id) return null;
  if (kind === "c" && !id && !/^[a-z0-9-]{1,120}$/.test(key)) return null;
  const [towns, row] = await Promise.all([
    readTowns(db),
    kind === "c" ? readOne(orgs(db).eq(id ? "id" : "contributor_slug", id ?? key).maybeSingle())
      : kind === "p" ? readOne(places(db).eq("id", id!).maybeSingle())
        : kind === "e" ? readOne(events(db).eq("id", id!).maybeSingle()) : null,
  ]);
  if (!row) return null;
  const listing = kind === "c" ? orgFrom(row, towns) : kind === "p" ? placeFrom(row, towns) : eventFrom(row, towns, now);
  const upcoming = (column: string, value: string) => every((a) => events(db).eq(column, value).gte("date", new Date(now - DAY).toISOString()).order("date").range(a, a + AROUND - 1));
  const [ownerRow, placeRow, eventRows, placeRows] = await Promise.all([
    kind !== "c" && listing.ownerId ? readOne(orgs(db).eq("id", listing.ownerId).maybeSingle()) : null,
    listing.placeId ? readOne(places(db).eq("id", listing.placeId).maybeSingle()) : null,
    kind === "e" ? [] : upcoming(kind === "c" ? "contributor_id" : "place_id", listing.id),
    kind === "c" ? every((a) => places(db).eq("contributor_id", listing.id).order("name").range(a, a + AROUND - 1)) : [],
  ]);
  const owner = ownerRow ? orgFrom(ownerRow, towns) : null;
  // the same rule as the lists: with its organisation hidden or gone, a listing leaves search
  if (kind !== "c" && !owner) listing.open = false;
  return {
    listing: { ...listing, ...pictures(listing.photo || owner?.photo || "", listing.logo || owner?.logo || "", listing.plain), timeZone: owner?.timeZone ?? listing.timeZone },
    owner,
    place: placeRow ? placeFrom(placeRow, towns) : null,
    events: eventRows.map((r) => eventFrom(r, towns, now)).filter((e) => !isOver(e, now)),
    places: placeRows.map((r) => placeFrom(r, towns)),
  };
}
