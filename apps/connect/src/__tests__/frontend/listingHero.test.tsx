/**
 * A listing's own page (`src/frontend/app/listing-pages.tsx`) and the four buttons under its name (`listing-actions.tsx`), drawn with
 * the real modules around them. The listing in a pull-up or a sheet is exploreListing.test.tsx. Founder, 2026-12-23: places show everything,
 * events only their gallery, and the Contributor's own choice (contributor_display, migration 225) decides from there.
 */
import React from "react";
import ReactDOM from "react-dom";
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent, act, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserJs } from "./support/browserJs";

type Any = Record<string, unknown>;
const w = window as unknown as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const load = (file: string) =>
  new Function("window", "React", "ReactDOM", "document", browserJs(readFileSync(join(process.cwd(), "src/frontend/app", file), "utf8")))(window, React, ReactDOM, document);

const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString();
const pic = (n: string) => `https://img.example.org/${n}.jpg`;
const owner = {
  id: "c1", slug: "hope-centre", name: "Hope Centre", kind: "organization", category: "church", bio: "We serve Hatfield.", contactEmail: "hi@hope.example.org",
  coverPhoto: pic("c-cover"), coverPhotos: [pic("c-cover")], socials: {}, openToCollaborate: true,
};
const other = { id: "c2", slug: "friends", name: "Friends of Hope", kind: "organization", category: "church", socials: {} };
const place = {
  id: "p1", name: "Hope Hall", category: "church", organizerId: "c1", description: "A hall for everyone.", address: "12 Park Street, Hatfield",
  phone: "+27 12 555 0100", website: "hope.example.org", openHours: "", lat: -25.75, lng: 28.23, coverPhoto: pic("p1"), gallery: [pic("p1"), pic("p2")], socials: {},
};
const event = {
  id: "e1", title: "Open evening", category: "church", organizerId: "c1", coHostIds: ["c2"], placeId: "p1", description: "Come and see.", startsAt: inDays(3), date: inDays(3).slice(0, 10),
  time: "18:00", location: "Hope Hall", lat: -25.75, lng: 28.23, connectCount: 4, considerCount: 2, volunteeringEnabled: true, coverPhoto: pic("e1"), socials: {},
};
const later = { ...event, id: "e2", title: "Second evening", startsAt: inDays(9), coHostIds: [] };
const post = { id: "n1", contributorId: "c1", title: "Roof is up", body: "Thank you.", date: "2026-12-01" };

let app: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let detail: Any;

beforeAll(() => {
  const Icon = ({ name }: { name: string }) => React.createElement("svg", { "data-icon": name });
  Object.assign(w, {
    Icon, scrollTo: () => {},
    useApp: () => app,
    useBackGuard: () => {},
    UI: {
      safeUrl: (u: unknown) => (/^https:\/\//i.test(String(u || "").trim()) ? String(u).trim() : ""),
      logoFit: () => "contain", followerBucket: () => "",
      Avatar: ({ name }: { name: string }) => React.createElement("span", { "data-avatar": name }),
      SmartImage: ({ alt, src }: { alt: string; src: string }) => React.createElement("img", { alt, src }),
      Empty: ({ title }: { title: string }) => React.createElement("p", null, title),
      SocialLinks: () => null,
    },
    EntityCardUtils: { fmtDate: (d: string) => d, profileTarget: ({ type, id }: { type: string; id: string }) => ({ page: type === "contributor" ? "profile" : type, params: { id } }) },
    WORLD: { term: () => "Citizen", t: () => "Citizen" },
    CCConvince: { eligibleEvent: () => false },
    ProfileParts: { Scroll: ({ children }: { children: React.ReactNode }) => React.createElement("div", null, children), Loading: () => null },
  });
  [
    "kept-lib.tsx", "routes.tsx", "map-v2-lib.tsx", "look.tsx", "cohost-lib.tsx", "moments-lib.tsx", "location-lib.tsx", "data.tsx", "event-extras.tsx", "listing-details.tsx", "listing-lines.tsx", "portal-lib.tsx", "studio-lib.tsx", "pop-ups-lib.tsx", "map-v2-strings.tsx", "map-v2-time.tsx",
    "map-v2-qr.tsx", "map-v2-gallery.tsx", "citizens-posts.tsx", "map-v2-card.tsx", "map-v2-row.tsx", "map-v2-nearby.tsx", "map-v2-sheet.tsx", "map-v2-switch.tsx", "page-hero.tsx",
    "pop-ups.tsx", "engagement.tsx", "event-updates.tsx", "listing-actions.tsx", "pull-up.tsx", "map-v2-explore.tsx", "contributor-profile.tsx", "contact-connect.tsx", "me-person.tsx", "profiles.tsx", "listing-pages.tsx",
  ].forEach((f) => load(f));
});

const every = { section: ["gallery", "events", "posts", "socials"], button: {
  place: ["directions", "contact", "message", "volunteer", "website"], event: ["consider", "directions", "volunteer", "message", "website"], contributor: ["message", "volunteer", "apply", "website"],
} };
const surface = (sections: string[], buttons: string[]) => ({
  section: { show: sections, most: null, chosen: false }, button: { show: buttons, most: 2, chosen: false },
});
const defaults = () => ({
  place: surface(every.section, every.button.place), event: surface(["gallery"], every.button.event), contributor: surface(every.section, every.button.contributor),
  pull_up: { social: { show: ["youtube", "instagram", "facebook", "tiktok"], most: 2, chosen: false } },
});

beforeEach(() => {
  const fn = () => vi.fn();
  app = {
    contributors: [owner, other], places: [place], events: [event, later], newsPosts: [post], realUser: null, user: null,
    connected: new Set(), considering: new Set(), followedOrgs: new Set(), followedPlaces: new Set(), savedContributors: new Set(), savedPlaces: new Set(),
    go: fn(), goBack: fn(), toast: fn(), toggleFollow: fn(), togglePlaceFollow: fn(), toggleConsider: fn(), toggleSave: fn(), shareLink: fn(), startConversationWith: fn(), applyToVolunteer: fn(),
    trackImpression: fn(), entityStatus: () => "missing",
    findEvent: (id: string) => app.events.find((e: { id: string }) => e.id === id), findPlace: (id: string) => app.places.find((p: { id: string }) => p.id === id),
  };
  detail = { profile: {}, counts: {}, display: defaults(), social: null, moments: [] };
  w.MapV2Sheet.forgetDetail("hope-centre");
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ data: detail }) })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const q = (sel: string) => document.querySelector<HTMLElement>(sel);
const all = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const tiles = () => all("[data-mv2='hero-tile']").map((t) => t.dataset.action);
const page = async (name: string, id: string) => { await act(async () => { render(React.createElement(w.ListingPages[name], { id })); }); };

describe("the four buttons", () => {
  it("are Connect, the two chosen ones that have something behind them, and More with all the others", async () => {
    await page("PlacePage", "p1");
    expect(tiles()).toEqual(["connect", "directions", "contact", "more"]);
    fireEvent.click(q("[data-action='more']")!);
    expect(all("[data-mv2='la-row']").map((r) => r.dataset.action)).toEqual(["message", "website", "save", "share"]);
    const site = q("[data-mv2='la-row'][data-action='website']")!;
    expect(site.getAttribute("href")).toBe("https://hope.example.org/");
    expect(site.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("follow the Contributor's order", async () => {
    detail.display = { ...defaults(), event: surface(["gallery"], ["volunteer", "message"]) };
    app.contributors = [{ ...owner, slug: "hope-order" }, other];         // a page keeps what it has read of an owner
    await page("EventPage", "e1");
    expect(tiles()).toEqual(["connect", "volunteer", "message", "more"]);
    fireEvent.click(q("[data-action='volunteer']")!);
    expect(app.applyToVolunteer).toHaveBeenCalledWith("event", "e1", "hope-order");
  });

  it("hold two empty places while the choice is on its way, so nothing jumps", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    app.contributors = [{ ...owner, slug: "hope-slow" }, other];
    await page("PlacePage", "p1");
    expect(all("[data-mv2='hero-tile'][data-skeleton]")).toHaveLength(2);
  });

  it("list the ways to reach a place, and give focus back when that closes", async () => {
    await page("PlacePage", "p1");
    const contact = q("[data-action='contact']")!;
    await act(async () => { fireEvent.click(contact); });
    expect(all("[data-mv2='la-row']").map((r) => r.getAttribute("href"))).toEqual(expect.arrayContaining(["tel:+27125550100", "mailto:hi@hope.example.org"]));
    await act(async () => { fireEvent.keyDown(document, { key: "Escape" }); });
    expect(q("[data-mv2='la-dialog']")).toBeNull();
    expect(document.activeElement).toBe(contact);
  });
});

describe("the full pages", () => {
  const tabs = () => all("[role='tab']").map((t) => t.dataset.tab);

  it("draw a place in parts, leaving out a part with nothing in it", async () => {
    await page("PlacePage", "p1");
    expect(tabs()).toEqual(["visit", "on", "socials"]);
    expect(q("h1")!.textContent).toBe("Hope Hall");
    fireEvent.click(q("[data-tab='on'][role='tab']")!);
    expect(q("[data-section='events-here']")!.textContent).toContain("Open evening");
    cleanup();
    app.events = [];
    app.newsPosts = [];
    await page("PlacePage", "p1");
    expect(tabs()).toEqual([]);
    expect(q("[data-section='gallery']")).not.toBeNull();
  });

  it("draw an event's details with everyone who hosts it, then who is going, then its photos", async () => {
    await page("EventPage", "e1");
    expect(tabs()).toEqual(["details", "people", "photos"]);
    expect(all("[data-lp='host']").map((b) => b.querySelector("b")!.textContent)).toEqual(["Hope Centre", "Friends of Hope"]);
    fireEvent.click(q("[data-owner], [data-mv2='cp-by'][data-link]")!);
    expect(app.go).toHaveBeenCalledWith("profile", { id: "c1" });
    fireEvent.click(q("[data-tab='people'][role='tab']")!);
    expect(q("[data-lp='counts']")!.textContent).toBe("4 connected · 2 considering");
  });

  it("give each part a picture of its own while there are enough", async () => {
    await page("PlacePage", "p1");
    expect(all("[data-mv2='cp-bg-layer'] img").map((i) => i.getAttribute("src"))).toEqual([pic("p1"), pic("p2"), pic("p1")]);
  });

  it("close the pop-up from its own button, and lead back to the screen before from the arrow", async () => {
    await page("EventPopup", "e1");
    fireEvent.click(q("[data-lp='close']")!);
    expect(app.goBack).toHaveBeenCalledTimes(1);
    cleanup();
    await page("EventPage", "e1");
    fireEvent.click(q("[data-mv2='cp-back']")!);
    cleanup();
    await page("PlacePage", "p1");
    fireEvent.click(q("[data-mv2='cp-back']")!);
    expect(app.goBack).toHaveBeenCalledTimes(3);
    expect(app.go).not.toHaveBeenCalledWith("home");
  });
});

describe("a Citizen's page, on the same top", () => {
  const person = { id: "u9", full_name: "Grace Walker", avatar_url: "https://example.org/grace.jpg", bio: "Walks and prays.", handle: "grace_walker", discoverable: true, profile_video_url: null, moments: [], is_self: false };
  const open = async (over: Any = {}) => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ data: { ...person, ...over } }) })));
    await act(async () => { render(React.createElement(w.CitizenProfilePage, { handle: "grace_walker" })); });
  };

  it("shows the name, handle and words, their picture's colours behind, and Message", async () => {
    await open();
    expect(q("[data-citizen='grace_walker'] h1")!.textContent).toBe("Grace Walker");
    expect(q("[data-mv2='cp-meta']")!.textContent).toContain("@grace_walker");
    expect(q("[data-mv2='cp-bg'][data-soft] img")!.getAttribute("src")).toBe(person.avatar_url);
    fireEvent.click(screen.getByRole("button", { name: "Message" }));
    expect(app.startConversationWith).toHaveBeenCalledWith("Grace Walker", person.avatar_url, false, "u9");
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(app.shareLink).toHaveBeenCalledWith({ page: "profile", params: { handle: "grace_walker" } });
    expect(q("[data-citizen='moments']")).toBeNull();
    expect(q("[data-citizen='intro-video']")).toBeNull();
  });

  it("shows the area and links they gave, and can be followed", async () => {
    await open({ details: { home_area: "Hatfield", website_url: "https://grace.example/", instagram_handle: "grace", whatsapp_number: null } });
    expect(q("[data-mv2='cp-meta']")!.textContent).toContain("Hatfield");
    expect([...document.querySelectorAll("[data-me='links'] a")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["grace.example", "https://grace.example/"], ["@grace", "https://instagram.com/grace"]]);
    fireEvent.click(screen.getByRole("button", { name: "Follow" }));
    expect(app.toggleFollow).toHaveBeenCalledWith("u9", "Grace Walker");
  });

  it("is only what others see: nothing on it is changed here, and no link is offered while it is private", async () => {
    await open({ is_self: true, discoverable: false });
    expect(screen.queryByRole("button", { name: /Edit/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Message" })).toBeNull();
  });

  it("says so when there is nobody to show", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, json: async () => ({}) })));
    await act(async () => { render(React.createElement(w.CitizenProfilePage, { handle: "grace_walker" })); });
    expect(document.body.textContent).toContain("Citizen not found");
  });
});

describe("Who's going", () => {
  it("says who would show there when nobody can be listed, instead of an empty part", async () => {
    load("people-attending.tsx");
    const sb = { rpc: async () => ({ data: [], error: null }) };
    const { container, rerender } = render(React.createElement(w.PeopleAttending, { sb, eventId: "0f8fad5b-d9cb-469f-a165-70867728950e", empty: w.MapV2Strings.sheet.lp.peopleNone }));
    await screen.findByText("People who connect and choose to be seen show here.");
    await act(async () => { rerender(React.createElement(w.PeopleAttending, { sb, eventId: "0f8fad5b-d9cb-469f-a165-70867728950e" })); });
    expect(container.textContent).toBe("");
  });
});
