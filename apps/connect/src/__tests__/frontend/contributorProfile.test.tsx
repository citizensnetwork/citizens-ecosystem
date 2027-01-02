/**
 * The Contributor profile page (`src/frontend/app/contributor-profile.tsx`): the one layout behind every "View full profile".
 *
 * Pinned here: the pure helpers (https-only links, the social logos, the gallery of connected accounts, services, area, the
 * contributions list, the tabs that have something), the rendered page (verified tick in a circle, logos first in About, no pill
 * badges, a ring and Today notes for a live Moment, sections hidden when empty) and the wiring (every profile entry point renders it).
 */
import React from "react";
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { render, cleanup, within, act } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserJs } from "./support/browserJs";

type Link = { key: string; label: string; icon: string; href: string; text: string };
type Api = {
  httpsUrl: (u: unknown) => string;
  socialLinks: (socials: Record<string, string> | null, connected: unknown) => Link[];
  socialGalleryFrom: (social: unknown) => { id: string; platform: string; url: string; thumbnail: string | null; kind: string }[];
  servicesFrom: (list: unknown) => string[];
  areaOf: (a: unknown) => string;
  badgesFor: (f: { openToCollaborate: boolean; events: number; onMap: boolean; createdAt?: string }) => { id: string; icon: string; label: string }[];
  atmospheresFor: (c: { notes: number; posts: number; accounts: number }) => string[];
  serveFrom: (places: unknown, events: unknown) => { type: string; id: string; name: string }[];
  Page: React.ComponentType<{ id: string }>;
};

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");
const load = (file: string) => new Function("window", "React", "document", browserJs(read("src/frontend/app/" + file)))(window, React, document);
const w = window as unknown as Record<string, unknown>;
let P: Api;

beforeAll(() => {
  w.Icon = function Icon({ name }: { name: string }) {
    return React.createElement("svg", { "data-icon": name });
  };
  w.UI = {
    safeUrl: (u: unknown) => (/^https:\/\//i.test(String(u || "").trim()) ? String(u).trim() : ""),
    logoFit: () => "contain",
    Avatar: ({ name }: { name: string }) => React.createElement("span", { "data-avatar": name }),
    SmartImage: ({ alt }: { alt: string }) => React.createElement("img", { alt, src: "" }),
    Empty: ({ title }: { title: string }) => React.createElement("p", null, title),
  };
  load("data.tsx");
  load("map-v2-strings.tsx");
  load("map-v2-time.tsx");
  load("map-v2-card.tsx");
  load("map-v2-sheet.tsx");
  load("map-v2-lib.tsx");
  load("look.tsx");
  load("moments-lib.tsx");
  load("map-v2-switch.tsx");
  load("portal-lib.tsx");
  load("pop-ups-lib.tsx");
  load("page-hero.tsx");
  load("pop-ups.tsx");
  load("listing-lines.tsx");
  load("citizens-posts.tsx");
  load("contributor-profile.tsx");
  P = w.ContributorProfile as Api;
});
afterEach(() => cleanup());

describe("httpsUrl: an address that is safe to link to, or nothing", () => {
  it("keeps https with a host, drops every other scheme, user names and junk", () => {
    expect(P.httpsUrl("https://example.org/a?b=1")).toBe("https://example.org/a?b=1");
    for (const bad of ["http://example.org", "javascript:alert(1)", "data:text/html,x", "//example.org", "https://user:pw@example.org", "https://", "", null, undefined, 5, {}, "ftp://example.org", " javascript:alert(1)"]) {
      expect(P.httpsUrl(bad), String(bad)).toBe("");
    }
  });
});

describe("socialLinks: the logos at the head of About", () => {
  it("lists the stored handles in the table's order, each with a safe https link", () => {
    const links = P.socialLinks({ instagram: "@fellowship", facebook: "fellowship", youtube: "@fellowshiptv" }, null);
    expect(links.length).toBeGreaterThan(0);
    for (const l of links) {
      expect(l.href).toMatch(/^https:\/\//);
      expect(l.label).toBeTruthy();
      expect(l.icon).toBeTruthy();
    }
  });

  it("adds a connected account whose platform is not stored, once, and never an unsafe link", () => {
    const links = P.socialLinks({ instagram: "@fellowship" }, {
      youtube: { url: "https://www.youtube.com/@probe", handle: "probe" },
      facebook: { url: "javascript:alert(1)", handle: "evil" },
      instagram: { url: "https://www.instagram.com/other", handle: "other" },
    });
    expect(links.filter((l) => l.key === "instagram")).toHaveLength(1);
    expect(links.find((l) => l.key === "youtube")?.href).toBe("https://www.youtube.com/@probe");
    expect(links.find((l) => l.key === "youtube")?.text).toBe("@probe");
    expect(links.find((l) => l.key === "facebook")).toBeUndefined();
  });

  it("shows nothing when there is nothing, whatever the input", () => {
    expect(P.socialLinks(null, null)).toEqual([]);
    expect(P.socialLinks({}, {})).toEqual([]);
    expect(P.socialLinks({ instagram: "   " }, "x")).toEqual([]);
  });
});

describe("socialGalleryFrom: photos and videos of the connected accounts", () => {
  const item = (over: Record<string, unknown>) => ({
    id: "aaa", kind: "video", title: "A sermon", url: "https://www.youtube.com/watch?v=aaa",
    thumbnail: "https://i.ytimg.com/vi/aaa/mqdefault.jpg", published_at: "2026-12-10T09:00:00Z", starts_at: null, ...over,
  });

  it("merges the platforms, live now first, then newest, every item once and https only", () => {
    const g = P.socialGalleryFrom({
      youtube: { title: "TV", url: "https://www.youtube.com/@tv", items: [item({ id: "old", published_at: "2026-11-01T00:00:00Z" }), item({ id: "live", kind: "live_now", starts_at: "2026-12-17T08:00:00Z", published_at: null })] },
      instagram: { title: "IG", url: "https://www.instagram.com/tv", items: [item({ id: "new", kind: "post", url: "https://www.instagram.com/p/new", published_at: "2026-12-16T00:00:00Z" })] },
    });
    expect(g.map((x) => x.id)).toEqual(["youtube:live", "instagram:new", "youtube:old"]);
    expect(g.every((x) => x.url.startsWith("https://"))).toBe(true);
  });

  it("drops an item whose link or picture is not https, and never invents one", () => {
    const g = P.socialGalleryFrom({
      youtube: { title: "TV", url: "https://www.youtube.com/@tv", items: [
        item({ id: "bad", url: "javascript:alert(1)" }), item({ id: "http", url: "http://www.youtube.com/watch?v=x" }),
        item({ id: "pic", thumbnail: "http://i.ytimg.com/x.jpg" }),
      ] },
    });
    expect(g.map((x) => x.id)).toEqual(["youtube:pic"]);
    expect(g[0].thumbnail).toBeNull();
  });

  it("is empty for anything that is not the expected shape", () => {
    for (const bad of [null, undefined, "x", 5, [], {}, { youtube: null }, { youtube: { items: "no" } }]) expect(P.socialGalleryFrom(bad), String(bad)).toEqual([]);
  });

  it("holds at most 24 items", () => {
    const items = Array.from({ length: 40 }, (_, i) => item({ id: "v" + String(i).padStart(3, "0"), url: "https://www.youtube.com/watch?v=v" + i }));
    expect(P.socialGalleryFrom({ youtube: { title: "TV", url: "https://www.youtube.com/@tv", items } })).toHaveLength(24);
  });
});

describe("servicesFrom, areaOf, badgesFor, atmospheresFor and serveFrom", () => {
  it("services: trimmed strings, each once in any case, capped, non-strings dropped", () => {
    expect(P.servicesFrom([" Counselling ", "counselling", "", 5, null, "Food parcels", "x".repeat(101)])).toEqual(["Counselling", "Food parcels"]);
    expect(P.servicesFrom(Array.from({ length: 50 }, (_, i) => "s" + i))).toHaveLength(24);
    expect(P.servicesFrom(null)).toEqual([]);
    expect(P.servicesFrom("x")).toEqual([]);
  });

  it("area: the last part of an address, only when there is more than one", () => {
    expect(P.areaOf("12 Church St, Hatfield, Pretoria")).toBe("Pretoria");
    expect(P.areaOf("Pretoria")).toBe("");
    expect(P.areaOf(null)).toBe("");
  });

  it("contributions come only from the listing's own data, in a fixed order, each with an icon", () => {
    const all = P.badgesFor({ openToCollaborate: true, events: 2, onMap: true, createdAt: "2024-03-01T00:00:00Z" });
    expect(all.map((b) => b.id)).toEqual(["collaborate", "hostsEvents", "onMap", "since"]);
    expect(all.every((b) => b.icon && b.label)).toBe(true);
    expect(all[3].label).toContain("2024");
    expect(P.badgesFor({ openToCollaborate: false, events: 0, onMap: false, createdAt: "" })).toEqual([]);
  });

  it("atmospheres: Profile always, Socials only when it would hold something", () => {
    expect(P.atmospheresFor({ notes: 0, posts: 0, accounts: 0 })).toEqual(["profile"]);
    expect(P.atmospheresFor({ notes: 1, posts: 0, accounts: 0 })).toEqual(["profile", "socials"]);
    expect(P.atmospheresFor({ notes: 0, posts: 2, accounts: 0 })).toEqual(["profile", "socials"]);
    expect(P.atmospheresFor({ notes: 0, posts: 0, accounts: 3 })).toEqual(["profile", "socials"]);
  });

  it("where to serve: open places first, then open events, never a cancelled one", () => {
    const places = [{ id: "p1", name: "Hall", volunteeringEnabled: true }, { id: "p2", name: "Closed", volunteeringEnabled: false }, { id: "p3", name: "Gone", volunteeringEnabled: true, status: "cancelled" }];
    const events = [{ id: "e1", title: "Feast", volunteeringEnabled: true }, { id: "e2", title: "Quiet", volunteeringEnabled: false }];
    expect(P.serveFrom(places, events)).toEqual([{ type: "place", id: "p1", name: "Hall" }, { type: "event", id: "e1", name: "Feast" }]);
    expect(P.serveFrom(null, undefined)).toEqual([]);
  });
});

describe("the page", () => {
  const C = {
    id: "c1", slug: "fellowship", name: "Fixture Fellowship", kind: "ministry", category: "churches-ministries",
    profilePhoto: "", coverPhoto: "", bio: "We gather every Sunday.", website: "https://fellowship.example", contactEmail: "hello@fellowship.example",
    location: "1 Main St, Pretoria", lat: -25.75, lng: 28.19, noFixedLocation: false, openToCollaborate: true,
    followerCount: 0, socials: { instagram: "@fellowship" }, gallery: [], collaborators: [], members: [], createdAt: "2024-03-01T00:00:00Z",
  };
  let n = 0;
  const mountPage = async (over: Record<string, unknown> = {}, detail: Record<string, unknown> = {}) => {
    const slug = "fellowship-" + ++n;
    w.useApp = () => ({
      contributors: [{ ...C, slug, ...over }], events: [], places: [], newsPosts: [], followedOrgs: new Set(), toggleFollow: vi.fn(), go: vi.fn(),
      startConversationWith: vi.fn(), entityStatus: () => "ok", shareLink: vi.fn(),
    });
    w.WORLD = { term: () => "Contributor" };
    w.ProfileParts = { Loading: () => React.createElement("p", null, "loading"), Scroll: ({ children }: { children: React.ReactNode }) => React.createElement("div", null, children) };
    w.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ data: { counts: { followers: 1250 }, services: ["Counselling"], moments: [], social: null, ...detail } }) }));
    const Page = P.Page;
    let out!: ReturnType<typeof render>;
    await act(async () => { out = render(React.createElement(Page, { id: "c1" })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    return out;
  };

  it("shows the tick inside a circle, not a pill, the abbreviated followers and the name", async () => {
    const { container } = await mountPage();
    expect(container.querySelector("[data-mv2='cp-tick']")).not.toBeNull();
    expect(container.querySelector("[data-mv2='cp-title'] h1")?.textContent).toBe("Fixture Fellowship");
    expect(container.querySelector("[data-mv2='followers']")?.textContent).toMatch(/1\.2k/);
    expect(container.textContent).not.toMatch(/1,?250/);
  });

  it("shows no follower number below 1,000", async () => {
    const { container } = await mountPage({}, { counts: { followers: 999 } });
    expect(container.querySelector("[data-mv2='followers']")).toBeNull();
  });

  it("puts the social logos first in the profile and the activity as quiet rows (no list of buttons)", async () => {
    const { container } = await mountPage();
    const panel = container.querySelector("[data-mv2='cp-panel']")!;
    expect(panel.firstElementChild?.getAttribute("data-mv2")).toBe("cp-socials");
    const badges = container.querySelector("[data-mv2='cp-badges']")!;
    expect(badges.querySelectorAll("button, a, [role='button']")).toHaveLength(0);
    expect(badges.querySelectorAll("li svg").length).toBeGreaterThan(0);
    expect(panel.contains(badges)).toBe(true);
    expect(container.querySelector("[data-mv2='cp-hero'] [data-mv2='cp-badges']")).toBeNull();
    expect(container.querySelector("[data-section='contributions'] h2")?.textContent).toBe("Activity in the community");
  });

  it("hides every empty section, and the Atmosphere switch, when there is nothing", async () => {
    const { container } = await mountPage({ website: "", contactEmail: "", location: "", socials: {}, bio: "", openToCollaborate: false, createdAt: "", lat: null, lng: null }, { services: [] });
    for (const id of ["services", "contact", "team", "collaborates", "places", "upcoming", "serve", "gallery", "contributions"]) expect(container.querySelector(`[data-section='${id}']`), id).toBeNull();
    expect(container.querySelector("[data-mv2='cp-tabs']")).toBeNull();
  });

  it("draws a ring and the Today notes only for a live Moment", async () => {
    const live = { id: "m1", body: "Open air service tonight", created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 3600_000).toISOString(), image_url: null };
    // Ring is unread-state (moment on the contributor), not merely "a Moment row exists".
    const on = await mountPage({ moment: "new" }, { moments: [live] });
    expect(on.container.querySelector("[data-mv2='cp-logo'] [data-mv2='moment-ring']")).not.toBeNull();
    await act(async () => { (on.container.querySelector("#cp-tab-socials") as HTMLElement).click(); });
    expect(within(on.container.querySelector("[data-section='today']") as HTMLElement).getByText("Open air service tonight")).toBeTruthy();
    cleanup();
    const off = await mountPage({ moment: "" }, { moments: [] });
    expect(off.container.querySelector("[data-mv2='moment-ring']")).toBeNull();
    expect(off.container.querySelector("[data-section='today']")).toBeNull();
  });

  it("links out safely: https only, new tab, noopener noreferrer, no embed", async () => {
    const { container } = await mountPage({ website: "javascript:alert(1)" });
    for (const a of Array.from(container.querySelectorAll("a[target='_blank']"))) {
      expect(a.getAttribute("href")).toMatch(/^https:\/\//);
      expect(a.getAttribute("rel")).toBe("noopener noreferrer");
    }
    expect(container.querySelector("iframe, script, embed, object")).toBeNull();
    expect(container.querySelector("a[href^='javascript']")).toBeNull();
    expect(container.textContent).not.toContain("javascript");
  });
});

describe("wiring", () => {
  it("every Contributor profile entry point renders this page", () => {
    expect(read("src/frontend/app/profiles.tsx")).toContain("window.ContributorProfile.Page");
    const html = read("src/frontend/index.html");
    const build = read("scripts/build-frontend.js");
    expect(html.indexOf("app/map-v2-switch.tsx")).toBeLessThan(html.indexOf("app/map-v2-explore.tsx"));
    expect(html.indexOf("app/contributor-profile.tsx")).toBeLessThan(html.indexOf("app/profiles.tsx"));
    expect(build.indexOf("'map-v2-switch.tsx'")).toBeLessThan(build.indexOf("'map-v2-explore.tsx'"));
    expect(build.indexOf("'contributor-profile.tsx'")).toBeLessThan(build.indexOf("'profiles.tsx'"));
  });

  it("reports the person, and a Moment, through the shared report action", () => {
    const src = read("src/frontend/app/contributor-profile.tsx");
    expect(src).toContain("targetType: 'user'");
    expect(src).toContain("targetType: 'moment'");
  });
});
