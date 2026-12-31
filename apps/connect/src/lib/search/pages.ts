/** What each page says to a search engine: its title, its description, its words, its links and its data block. Pure; the wording is config/search-words.json. */
import type { SearchHead } from "../../../scripts/search-head";
import { sitePrefix } from "@/lib/siteUrl";
import type { Found, Listing, Offer } from "./listings";
import { where } from "./town";
import { categoryWords, COVER_IMAGE, DEFAULT_IMAGE, describe, fill, isKind, type Kind, KINDS, oneLine, OUR_NUMBER, type Part, partsOf, PUBLIC_SITE, SITE_NAME, words } from "./words";

export interface Link { name: string; path: string; line?: string; image?: string }
export interface Fact { label: string; text: string; href?: string }
export interface ReadPage {
  head: SearchHead;
  heading: string;
  lines: string[];
  facts: Fact[];
  groups: { heading: string; links: Link[]; more?: Link[] }[];
  /** Our own words before the lists, and after them. */
  parts?: Part[];
  after?: Part[];
}

const L = words.listing.labels;
const titled = (title: string) => `${title} · ${SITE_NAME}`;
const SHARED_MAX = 200;
const IMAGE_WIDTH = 1200;
/** Our own uploads at the size a shared link needs; any other picture as it is. */
export function shareImage(url: string): string {
  const store = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
  return store && url.startsWith(`${store}/storage/v1/object/public/`) ? `${PUBLIC_SITE}/_next/image?url=${encodeURIComponent(url)}&w=${IMAGE_WIDTH}&q=75` : url;
}

const date = (iso: string, timeZone: string, options: Intl.DateTimeFormatOptions) => {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(words.locale, { timeZone, ...options }).format(at);
  } catch {
    return new Intl.DateTimeFormat(words.locale, { timeZone: words.timeZone, ...options }).format(at); // a zone nobody knows
  }
};
export const dayOf = (e: Listing) => date(e.start, e.timeZone, { day: "numeric", month: "long", year: "numeric" });
export const whenOf = (e: Listing) => {
  const time = (iso: string) => date(iso, e.timeZone, { hour: "2-digit", minute: "2-digit", hour12: false });
  const day = (iso: string) => date(iso, e.timeZone, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const start = `${day(e.start)}, ${time(e.start)}`;
  if (!Date.parse(e.end)) return start;
  return day(e.end) === day(e.start) ? `${start} – ${time(e.end)}` : `${start} – ${day(e.end)}, ${time(e.end)}`;
};

const lineOf = (x: Listing) => (x.kind === "events" ? [whenOf(x), x.address].filter(Boolean).join(" · ") : oneLine(x.words, 140));
export const linkTo = (x: Listing): Link => ({ name: x.name, path: x.path, line: lineOf(x), image: x.image });

// ── data blocks (schema.org), only what the page itself says ─────────
const postal = (x: Listing) => (x.address ? { "@type": "PostalAddress", streetAddress: x.address, ...(x.town ? { addressLocality: x.town } : {}), addressCountry: words.country } : undefined);
const full = (path: string) => PUBLIC_SITE + path;
const orgData = (o: Listing) => ({
  "@type": "Organization", "@id": `${full(o.path)}#organisation`, name: o.name, url: full(o.path), ...(o.words ? { description: o.words } : {}), ...(o.image ? { image: shareImage(o.image) } : {}),
  ...(postal(o) ? { address: postal(o) } : {}), ...(o.links.length ? { sameAs: o.links } : {}),
});
const placeData = (p: Listing) => ({
  "@type": "Place", name: p.name, url: full(p.path), ...(p.words ? { description: p.words } : {}), ...(p.image ? { image: shareImage(p.image) } : {}), ...(postal(p) ? { address: postal(p) } : {}),
  ...(p.lat !== null && p.lng !== null ? { geo: { "@type": "GeoCoordinates", latitude: p.lat, longitude: p.lng } } : {}), ...(p.links.length ? { sameAs: p.links } : {}),
});
function eventData(e: Listing, owner: Listing | null, place: Listing | null) {
  if (!e.address) return null; // the rules for an event ask for an address
  return {
    "@type": "Event", name: e.name, description: e.words, url: full(e.path), startDate: new Date(e.start).toISOString(), ...(Date.parse(e.end) ? { endDate: new Date(e.end).toISOString() } : {}),
    eventStatus: "https://schema.org/EventScheduled", eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: { "@type": "Place", name: place?.name || e.address, address: postal(e) }, ...(e.image ? { image: [shareImage(e.image)] } : {}),
    ...(owner ? { organizer: { "@type": "Organization", name: owner.name, url: full(owner.path) } } : {}),
  };
}
const crumbs = (trail: { name: string; path: string }[]) => ({
  "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: trail.map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.name, item: full(t.path) })),
});
const inContext = (data: object) => ({ "@context": "https://schema.org", ...data });

// ── one listing ──────────────────────────────────────────────────────
const listPath = (kind: Kind, category?: string) => `/browse/${kind}${category ? `/${category}` : ""}`;

export function listingPage({ listing: x, owner, place, events, places }: Found): ReadPage {
  const at = where([x.town], words.locale);
  const what = categoryWords(x.kind, x.category)?.one ?? "";
  const template = x.kind === "events" ? words.listing.event : !what ? words.listing.plain : x.kind === "places" ? words.listing.place : words.listing.organisation;
  const title = fill(template, { name: x.name, what, where: at, day: x.kind === "events" ? dayOf(x) : "" });
  const own = x.kind === "events" ? [whenOf(x), x.words].filter(Boolean).join(". ") : x.words;
  const data = x.kind === "events" ? eventData(x, owner, place) : x.kind === "places" ? placeData(x) : orgData(x);
  const website = x.links[0] ?? "";
  return {
    head: {
      title: titled(title), description: describe(own, words.kinds[x.kind].more), url: full(x.path), image: shareImage(x.image) || DEFAULT_IMAGE, wide: !!x.photo, siteName: SITE_NAME, noindex: !x.open,
      // a shared link says the name and the first of their words, as the page editor shows it
      shared: { title: x.name, description: oneLine(own, SHARED_MAX) },
      jsonLd: x.open ? [...(data ? [inContext(data)] : []), crumbs([{ name: words.browse.heading, path: "/browse" }, { name: fill(words.kinds[x.kind].title, { where: "" }), path: listPath(x.kind) }, { name: x.name, path: x.path }])] : [],
    },
    heading: x.name,
    lines: [x.words].filter(Boolean),
    facts: [
      ...(x.kind === "events" ? [{ label: L.when, text: whenOf(x) }] : []),
      ...(x.address ? [{ label: L.where, text: x.address }] : []),
      ...(x.hours ? [{ label: L.hours, text: x.hours }] : []),
      ...(owner && x.kind !== "organisations" ? [{ label: L.host, text: owner.name, href: owner.path }] : []),
      ...(website ? [{ label: L.website, text: website.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, ""), href: website }] : []),
    ],
    groups: [
      { heading: L.events, links: events.map(linkTo) },
      { heading: L.places, links: (place ? [place, ...places] : places).map(linkTo) },
      { heading: L.lists, links: [{ name: fill(words.kinds[x.kind].title, { where: "" }), path: listPath(x.kind) }, { name: words.browse.heading, path: "/browse" }] },
    ].filter((g) => g.links.length),
  };
}

// ── the lists ────────────────────────────────────────────────────────
export interface Open { listings: Listing[]; offers: Offer[] }
const SHOWN = 200;

interface List { kind: Kind; category: string | null; path: string; title: string; towns: string; intro: string; count: number; links: Link[]; open: boolean }

/** One list: a kind, or one category of it. Null when there is no such page. It is open to search once enough real listings stand in it. */
export function listOf(open: Open, kind: Kind, category: string | null): List | null {
  const said = category ? categoryWords(kind, category) : null;
  if (category && !said) return null;
  let links: Link[];
  let towns: string[];
  if (kind === "services") {
    const owners = new Map(open.listings.filter((x) => x.kind === "organisations").map((o) => [o.id, o]));
    const offers = open.offers.flatMap((o) => { const by = owners.get(o.ownerId); return by && (!category || o.category === category) ? [{ o, by }] : []; });
    links = offers.map(({ o, by }) => ({ name: o.headline || by.name, path: by.path, line: [by.name, oneLine(o.details, 120)].filter(Boolean).join(" · "), image: by.image }));
    towns = offers.map(({ by }) => by.town);
  } else {
    const found = open.listings.filter((x) => x.kind === kind && (!category || x.category === category));
    links = found.map(linkTo);
    towns = found.map((x) => x.town);
  }
  const at = where(towns, words.locale);
  return {
    kind, category, path: listPath(kind, category ?? undefined), title: said ? said.many + at : fill(words.kinds[kind].title, { where: at }), towns: at, intro: said?.intro ?? words.kinds[kind].intro, count: links.length, links: links.slice(0, SHOWN),
    open: links.length >= (category ? words.openToSearch.category : words.openToSearch.list),
  };
}

/** Every list that is open to search, a kind before its categories. */
export const openLists = (open: Open): List[] => KINDS.flatMap((kind) => [null, ...Object.keys(words.categories[kind])].flatMap((c) => { const l = listOf(open, kind, c); return l?.open ? [l] : []; }));

const listLink = (l: List): Link => ({ name: l.title, path: l.path });
const staticHead = (title: string, description: string, path: string): SearchHead => ({ title: titled(title), description, url: full(path), image: COVER_IMAGE, wide: true, siteName: SITE_NAME });
/** The screens anyone can open, in their own words. */
const waysIn = (): Link[] => Object.entries(words.screens).map(([screen, said]) => ({ name: said.heading, path: screen === "home" ? "/" : `/${screen}`, line: said.lines.at(-1) }));

/** /browse, /browse/<kind>, /browse/<kind>/<category>: null for anything else. */
export function browsePage(open: Open, path: readonly string[]): ReadPage | null {
  const [kind, category, ...rest] = path;
  if (rest.length) return null;
  if (!kind) {
    const lists = openLists(open);
    return {
      head: { ...staticHead(words.browse.title, words.browse.description, "/browse"), noindex: !lists.length }, heading: words.browse.heading, lines: [words.browse.intro], facts: [],
      groups: [
        // the listings themselves, a few of each kind, then the way to the whole list and to its categories
        ...KINDS.flatMap((k) => {
          const [all, ...categories] = lists.filter((l) => l.kind === k);
          return all ? [{ heading: all.title, links: all.links.slice(0, words.browse.shown), more: [{ name: fill(words.browse.all, { list: all.title }), path: all.path }, ...categories.map(listLink)] }] : [];
        }),
        { heading: words.browse.waysIn, links: waysIn() },
      ],
      after: partsOf(words.browse.after),
    };
  }
  if (!isKind(kind)) return null;
  const list = listOf(open, kind, category ?? null);
  if (!list) return null;
  const said = words.kinds[kind];
  const others = openLists(open).filter((l) => l.kind === kind && l.path !== list.path);
  const trail = [{ name: words.browse.heading, path: "/browse" }, { name: list.title, path: list.path }];
  return {
    head: {
      ...staticHead(list.title, category ? oneLine(`${list.title}: ${list.links.slice(0, 3).map((x) => x.name).join(", ")}. ${list.intro}`, 158) : fill(said.description, { where: list.towns }), list.path),
      noindex: !list.open,
      jsonLd: list.open ? [crumbs(trail), inContext({ "@type": "ItemList", name: list.title, numberOfItems: list.count, itemListElement: list.links.map((x, i) => ({ "@type": "ListItem", position: i + 1, name: x.name, url: full(x.path) })) })] : [],
    },
    heading: list.title,
    lines: [list.count ? list.intro : said.empty],
    facts: [],
    groups: [{ heading: "", links: list.links }, { heading: L.lists, links: [...others.map(listLink), { name: words.browse.heading, path: "/browse" }] }].filter((g) => g.links.length),
  };
}

export function aboutPage(open: Open): ReadPage {
  const said = words.aboutPage;
  return {
    head: {
      ...staticHead(said.title, said.description, "/about"),
      jsonLd: [inContext({ "@type": "AboutPage", name: said.title, url: full("/about"), about: { "@type": "WebApplication", name: SITE_NAME, url: PUBLIC_SITE, slogan: words.tagline, description: said.intro, applicationCategory: "LifestyleApplication", operatingSystem: "Any", areaServed: { "@type": "City", name: words.city },
        provider: { "@type": "Organization", name: words.contact.name, contactPoint: { "@type": "ContactPoint", contactType: "customer service", telephone: OUR_NUMBER } } } })],
    },
    heading: said.heading, lines: [said.intro], facts: [], parts: partsOf(said.parts),
    groups: [{ heading: words.browse.heading, links: [...openLists(open).filter((l) => !l.category).map(listLink), { name: words.browse.heading, path: "/browse" }] }],
  };
}

/** Every address search should know: the screens, the open lists and the open listings. */
export function sitemapPaths(open: Open): string[] {
  const screens = Object.keys(words.screens).map((s) => (s === "home" ? "" : `/${s}`));
  const lists = openLists(open);
  return [...screens, "/about", ...(lists.length ? ["/browse"] : []), ...lists.map((l) => l.path), ...open.listings.map((x) => x.path)];
}

/** A path of the app as a link on this host ("" or /citizens/connect in front). An address elsewhere is left alone. */
export const onSite = (path: string) => (path.startsWith("/") ? sitePrefix() + path : path);
