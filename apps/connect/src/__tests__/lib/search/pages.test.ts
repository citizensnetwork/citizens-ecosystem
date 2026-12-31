/** What Connect says to search engines (src/lib/search, config/search-words.json): which listings, which lists, and in whose words. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { APP_SLUGS, COMING_SOON } from "@citizens/ecosystem";
import { CONTRIBUTOR_TYPES, EVENT_CATEGORIES, PLACE_CATEGORIES } from "@/lib/categories";
import { DEMO_OWNER_ID } from "@/lib/demoOwner";
import { eventFrom, isOver, type Listing, orgFrom, placeFrom } from "@/lib/search/listings";
import { aboutPage, browsePage, listingPage, listOf, type Open, openLists, sitemapPaths } from "@/lib/search/pages";
import { townOf, type Town, where } from "@/lib/search/town";
import { describe as describeIn, words } from "@/lib/search/words";
import { plainPage } from "@/lib/search/render";
import { headHtml, withHead } from "../../../../scripts/search-head";

const NOW = Date.parse("2026-12-29T10:00:00Z");
const town = (name: string, lat: number, lng: number): Town => ({ name, centroid_lat: lat, centroid_lng: lng, bbox_south: lat - 0.2, bbox_north: lat + 0.2, bbox_west: lng - 0.2, bbox_east: lng + 0.2 });
const TOWNS = [town("Pretoria", -25.75, 28.23), town("Centurion", -25.86, 28.19), town("George", -33.96, 22.46), town("Durban", -29.86, 31.02)];
const LONG = "A long enough line of their own words about what they really do every week.";
const ORG = "11111111-1111-4111-8111-000000000001";
const org = (over: object = {}) => orgFrom({ id: ORG, full_name: "Anchor Radio", contributor_slug: "anchor-radio", contributor_category: "media-broadcasting", bio: LONG, physical_address: "1 Main Rd, Hatfield, Pretoria", ...over }, TOWNS);
const event = (over: object = {}) => eventFrom({ id: "0f8fad5b-d9cb-469f-a165-70867728950e", title: "Widows Breakfast", description: LONG, date: "2026-12-30T07:30:00Z", end_time: "2026-12-30T10:00:00Z", location: "Anchor Radio, Hatfield, Pretoria", category: "care-recovery", contributor_id: ORG, ...over }, TOWNS, NOW);
const place = (over: object = {}) => placeFrom({ id: "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed", name: "Anchor House", description: LONG, address: "Hatfield, Pretoria", latitude: -25.75, longitude: 28.23, contributor_id: ORG, categories: { slug: "media-broadcasting" }, ...over }, TOWNS);
const open = (listings: Listing[], offers: Open["offers"] = []): Open => ({ listings, offers });
const found = (listing: Listing) => ({ listing, owner: null, place: null, events: [], places: [] });

describe("which listings search may have", () => {
  it("never a demo listing, whatever it says about itself", () => {
    expect(org().open && event().open && place().open).toBe(true);
    expect(org({ id: DEMO_OWNER_ID }).open).toBe(false);
    expect(event({ contributor_id: DEMO_OWNER_ID }).open).toBe(false);
    expect(place({ contributor_id: DEMO_OWNER_ID }).open).toBe(false);
  });
  it("never a test organisation, its places or its events, while a visitor still opens them", () => {
    for (const id of words.testOrganisations.ids) {
      expect([org({ id }).open, event({ contributor_id: id }).open, place({ contributor_id: id }).open]).toEqual([false, false, false]);
      expect(listingPage(found(org({ id }))).heading).toBe("Anchor Radio");
    }
  });
  it("the demo owner is the one the app itself marks", () => {
    expect(readFileSync(join(process.cwd(), "src/frontend/app/listing-pages.tsx"), "utf8")).toContain(`DEMO_OWNER_ID = '${DEMO_OWNER_ID}'`);
  });
  it("never one with hardly a word of its own, one nobody stands behind, or a members' evening", () => {
    expect(event({ description: "Testing A1234" }).open).toBe(false);
    expect(org({ bio: null }).open).toBe(false);
    expect(place({ contributor_id: null }).open).toBe(false);
    expect(event({ contributor_id: null }).open).toBe(false);
    expect(event({ category: "members-only" }).open).toBe(false);
  });
  it("never an event that is over: at its end, or a day after it began", () => {
    expect(isOver({ start: "2026-12-29T07:00:00Z", end: "2026-12-29T09:00:00Z" }, NOW)).toBe(true);
    expect(isOver({ start: "2026-12-29T07:00:00Z", end: "" }, NOW)).toBe(false);
    expect(event({ date: "2026-12-01T07:00:00Z", end_time: null }).open).toBe(false);
  });
});

describe("the page of one listing", () => {
  it("has its own title, its own words first, one address, and a data block that says what the page says", () => {
    const { head } = listingPage(found(org()));
    expect(head.title).toBe("Anchor Radio: Christian media in Pretoria · Citizens Connect");
    expect(head.description.startsWith(LONG)).toBe(true);
    expect(head.description.length).toBeLessThanOrEqual(158);
    expect(head.url).toBe("https://219.co.za/citizens/connect/c/anchor-radio");
    expect(head.noindex).toBe(false);
    expect(JSON.stringify(head.jsonLd)).toContain('"@type":"Organization"');
  });
  it("an event says its day in the town's own time, and is an Event only with an address", () => {
    const page = listingPage({ ...found(event()), owner: org() });
    expect(page.head.title).toBe("Widows Breakfast, 30 December 2026 in Pretoria · Citizens Connect");
    expect(page.facts[0].text).toBe("Wednesday, 30 December 2026, 09:30 – 12:00");
    expect(JSON.stringify(page.head.jsonLd)).toContain('"startDate":"2026-12-30T07:30:00.000Z"');
    expect(JSON.stringify(listingPage(found(event({ location: "" }))).head.jsonLd)).not.toContain('"@type":"Event"');
  });
  it("a shared link says the name, the first of their words, and the picture they chose for their page", () => {
    const cover = [{ url: "https://i.example/cover.jpg" }];
    const logo_url = "https://i.example/logo.png";
    const shown = (x: Listing) => { const { head } = listingPage(found(x)); return [head.shared?.title, head.shared?.description, head.image, head.wide]; };
    expect(shown(org({ cover_photo_urls: cover, logo_url }))).toEqual(["Anchor Radio", LONG, "https://i.example/cover.jpg", true]);
    expect(shown(org({ cover_photo_urls: cover, logo_url, page_plain: true }))).toEqual(["Anchor Radio", LONG, logo_url, false]);
    expect(shown(place({ image_url: "https://i.example/p.jpg", place_looks: [{ logo_url, plain: true }] }))).toEqual(["Anchor House", LONG, logo_url, false]);
    const html = headHtml(listingPage(found(org())).head);
    expect(html).toContain("<title>Anchor Radio: Christian media in Pretoria · Citizens Connect</title>");
    expect(html).toContain('<meta property="og:title" content="Anchor Radio" />');
  });
  it("one that is not open says noindex and carries no data block", () => {
    const { head } = listingPage(found(place({ contributor_id: DEMO_OWNER_ID })));
    expect(head.noindex).toBe(true);
    expect(head.jsonLd).toEqual([]);
  });
  it("a listing with no fixed place gives no address and no town", () => {
    const x = org({ contributor_no_fixed_location: true });
    expect([x.address, x.town]).toEqual(["", ""]);
  });
  it("only https links of theirs, whether they gave a handle or an address", () => {
    const x = org({ website_url: "javascript:alert(1)", instagram_handle: "@anchor.radio", facebook_url: "https://facebook.com/anchor", x_handle: "a b" });
    expect(x.links).toEqual(["https://facebook.com/anchor", "https://www.instagram.com/anchor.radio"]);
  });
});

describe("the lists", () => {
  const many = (n: number) => open(Array.from({ length: n }, (_, i) => org({ id: `11111111-1111-4111-8111-00000000000${i}`, contributor_slug: `org-${i}` })));
  it("a category is offered to search only once enough real listings stand in it", () => {
    const need = words.openToSearch.category;
    expect(listOf(many(need - 1), "organisations", "media-broadcasting")!.open).toBe(false);
    expect(listOf(many(need), "organisations", "media-broadcasting")!.open).toBe(true);
    expect(browsePage(many(need - 1), ["organisations", "media-broadcasting"])!.head.noindex).toBe(true);
    expect(sitemapPaths(many(need - 1))).not.toContain("/browse/organisations/media-broadcasting");
    expect(sitemapPaths(many(need))).toContain("/browse/organisations/media-broadcasting");
  });
  it("is named after the towns its listings are in", () => {
    expect(listOf(many(1), "organisations", null)!.title).toBe("Christian organisations and businesses in Pretoria");
    expect(browsePage(many(3), ["organisations", "media-broadcasting"])!.lines).toEqual([words.categories.organisations["media-broadcasting"].intro]);
  });
  it("What's on shows the listings themselves, a few of each kind, then the whole list, the screens and how to join", () => {
    const page = browsePage(many(words.browse.shown + 1), [])!;
    const [orgs, ways] = page.groups;
    expect(orgs.links).toHaveLength(words.browse.shown);
    expect(orgs.more!.map((l) => l.path)).toEqual(["/browse/organisations", "/browse/organisations/media-broadcasting"]);
    expect(ways.links.map((l) => l.path)).toEqual(["/", "/explore", "/do", "/lets", "/community"]);
    expect(page.after!.flatMap((x) => x.links ?? []).map((l) => l.path)).toEqual(["/apply", "/about"]);
    // with nothing real to show it still says where to go, and stays out of search
    expect(browsePage(open([]), [])!.groups.map((g) => g.heading)).toEqual([words.browse.waysIn]);
    expect(browsePage(open([]), [])!.head.noindex).toBe(true);
  });
  it("an address that names no list is no page, and an empty list still opens but stays out of search", () => {
    for (const path of [["jobs"], ["events", "members-only"], ["events", "constructor"], ["events", "kids", "x"], ["toString"]]) expect(browsePage(open([]), path), path.join("/")).toBeNull();
    const empty = browsePage(open([]), ["events"])!;
    expect([empty.head.noindex, empty.lines[0]]).toEqual([true, words.kinds.events.empty]);
  });
  it("a service is listed under the organisation that offers it, and only while that organisation is", () => {
    const offers = [{ category: "photography", headline: "Wedding photos", details: "", ownerId: ORG }, { category: "photography", headline: "Hidden", details: "", ownerId: "gone" }];
    expect(listOf(open([org()], offers), "services", "photography")!.links.map((l) => [l.name, l.path])).toEqual([["Wedding photos", "/c/anchor-radio"]]);
  });
  it("the sitemap holds the screens, About, open lists and open listings, each once", () => {
    const paths = sitemapPaths(open([event(), place(), org()]));
    expect(paths).toEqual(["", "/explore", "/do", "/lets", "/community", "/about", "/browse", "/browse/events", "/browse/places", "/browse/organisations", event().path, place().path, "/c/anchor-radio"]);
    expect(new Set(paths).size).toBe(paths.length);
    expect(openLists(open([]))).toEqual([]);
  });
});

describe("About", () => {
  const page = aboutPage(open([]));
  it("names every Citizens app there is, built or planned", () => {
    const said = JSON.stringify(page.parts);
    for (const name of [...APP_SLUGS, ...COMING_SOON.map((a) => a.slug)]) expect(said.toLowerCase(), name).toContain(name);
  });
  it("says our number once, the same in the words, the chat link and the data block", () => {
    const { whatsapp } = words.contact;
    const digits = whatsapp.replace(/\D/g, "");
    expect(page.parts!.flatMap((x) => x.lines ?? []).filter((l) => l.includes(whatsapp))).toHaveLength(1);
    expect(page.parts!.flatMap((x) => x.links ?? []).filter((l) => l.path === `https://wa.me/${digits}`)).toHaveLength(1);
    expect(JSON.stringify(page.head.jsonLd)).toContain(`"telephone":"+${digits}"`);
    expect(plainPage(page)).not.toContain("{whatsapp}");
  });
  it("leads to screens of this app, the front door's own pages and our own chat, nowhere else", () => {
    const hub = readFileSync(join(process.cwd(), "../hub/config/hub-config.js"), "utf8");
    const links = page.parts!.flatMap((x) => x.links ?? []).map((l) => l.path);
    for (const to of links.filter((l) => !l.startsWith("/") && !l.startsWith("https://wa.me/"))) {
      expect(to).toMatch(/^https:\/\/219\.co\.za\/citizens\/[a-z-]+$/);
      expect(hub).toContain(`\${PATH_ROOT}/${to.split("/").pop()}\``);
    }
    const html = plainPage(page);
    for (const to of links) expect(html).toContain(`href="${to}"`);
  });
});

describe("the words", () => {
  it("every category the app has can have a list, and no word is kept for a category it lacks", () => {
    const slugs = (list: readonly { value: string }[]) => list.map((c) => c.value).sort();
    expect(Object.keys(words.categories.events).sort()).toEqual(slugs(EVENT_CATEGORIES).filter((c) => c !== "members-only"));
    expect(Object.keys(words.categories.places).sort()).toEqual(slugs(PLACE_CATEGORIES));
    expect(Object.keys(words.categories.organisations).sort()).toEqual(slugs(CONTRIBUTOR_TYPES));
  });
  it("no two pages share a title, so none competes with another", () => {
    const titles = [...Object.values(words.screens).map((s) => s.title), words.aboutPage.title, words.browse.title, ...Object.values(words.kinds).map((k) => k.title), ...Object.values(words.categories).flatMap((c) => Object.values(c).map((x) => x.many))];
    expect(titles.filter((t, i) => titles.indexOf(t) !== i)).toEqual([]);
  });
  it("descriptions fit what a result shows", () => {
    for (const s of [...Object.values(words.screens), words.aboutPage, words.browse]) expect(s.description.length, s.title).toBeLessThanOrEqual(160);
    expect(describeIn("Short.", "And ours.")).toBe("Short. And ours.");
    expect(describeIn("", "And ours.")).toBe("And ours.");
  });
});

describe("the town", () => {
  it("the last town named wins, then the pin, and part of a word is no town", () => {
    expect(townOf("5 George Street, Pretoria", null, null, TOWNS)).toBe("Pretoria");
    expect(townOf("Georgetown Hall", -25.86, 28.19, TOWNS)).toBe("Centurion");
    expect(townOf("", null, null, TOWNS)).toBe("");
  });
  it("up to three are said, more are not", () => {
    expect(where(["Pretoria", "", "Durban", "Pretoria"], "en-ZA")).toBe(" in Durban and Pretoria");
    expect(where(["a", "b", "c", "d"], "en-ZA")).toBe("");
  });
});

describe("nothing a listing says can become part of the page", () => {
  const BAD = '</script><img src=x onerror=alert(1)>"\'';
  it("not in the head, not in a data block, not in a list or About", () => {
    const x = org({ full_name: BAD, bio: BAD + LONG });
    const html = [headHtml(listingPage(found(x)).head), plainPage(browsePage(open([x]), ["organisations"])!), plainPage(aboutPage(open([x])))].join("");
    expect(html).not.toContain("<img src=x");
    expect(html.match(/<\/script>/g)!.length).toBe(html.match(/<script /g)!.length);
  });
  it("a page that lost its marks is an error, not a page without a title", () => {
    expect(() => withHead("<html></html>", listingPage(found(org())).head)).toThrow(/search:head/);
  });
});
