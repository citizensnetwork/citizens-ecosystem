import React from "react";
import ReactDOM from "react-dom";
import { vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserJs } from "./browserJs";
import { citizensApps, citizensWorld } from "./loadFrontend";

/**
 * Explore's own files, loaded into this test's window as index.html loads them, with listings shaped as the app holds them
 * (store.tsx, `mapEvent` and its siblings). Only what the rest of the app would answer is stood in for.
 */
export const NOW = Date.UTC(2026, 11, 26, 8, 0, 0);   // Saturday 26 December 2026, 10:00 in Pretoria
const HOUR = 3600000;
const iso = (ms: number) => new Date(ms).toISOString();
const PTA = { lat: -25.7479, lng: 28.2293 };
const at = (km: number) => ({ lat: PTA.lat + km / 111.2, lng: PTA.lng });

export type Any = Record<string, unknown>;
export const events: Any[] = [
  { id: "e-today", type: "event", title: "Carols in the park", category: "church-services", status: "published", location: "1 Park Street, Hatfield, Pretoria", ...at(2), startsAt: iso(NOW + 5 * HOUR), endsAt: iso(NOW + 7 * HOUR), organizerId: "c-church", coverPhoto: "https://pics.test/carols.jpg", createdAt: iso(NOW - 30 * 24 * HOUR) },
  { id: "e-run1", type: "event", title: "Saturday run", category: "sport-recreation", status: "published", location: "Union Buildings, Arcadia, Pretoria", ...at(4), startsAt: iso(NOW + 48 * HOUR), endsAt: iso(NOW + 49 * HOUR), seriesId: "s1", organizerId: "u-person", organizerName: "Sam", createdAt: iso(NOW - HOUR) },
  { id: "e-run2", type: "event", title: "Saturday run", category: "sport-recreation", status: "published", location: "Union Buildings, Arcadia, Pretoria", ...at(4), startsAt: iso(NOW + 9 * 24 * HOUR), endsAt: iso(NOW + 9 * 24 * HOUR + HOUR), seriesId: "s1", organizerId: "u-person", organizerName: "Sam" },
  { id: "e-off", type: "event", title: "Cancelled talk", category: "education-equipping", status: "cancelled", ...at(1), startsAt: iso(NOW + 48 * HOUR) },
  { id: "e-far", type: "event", title: "Cape Town course", category: "education-equipping", status: "published", location: "Long Street, Cape Town", lat: -33.92, lng: 18.42, startsAt: iso(NOW + 72 * HOUR), endsAt: iso(NOW + 74 * HOUR) },
];
export const places: Any[] = [
  { id: "p-cafe", type: "place", name: "Olive Cafe", category: "hospitality-cafes", address: "12 Main Road, Hatfield, Pretoria", ...at(1), openHours: "Mon–Sat 07:00–16:00", website: "olive.test", organizerId: "c-cafe", coverPhoto: "https://pics.test/olive.jpg", createdAt: iso(NOW - 90 * 24 * HOUR) },
];
export const contributors: Any[] = [
  { id: "c-church", type: "contributor", name: "Hillside Church", kind: "ministry", category: "churches-ministries", location: "Hatfield, Pretoria", ...at(2), slug: "hillside", profilePhoto: "", createdAt: iso(NOW - 2 * 24 * HOUR) },
  { id: "c-cafe", type: "contributor", name: "Olive Cafe", kind: "business", category: "christian-businesses", location: "Hatfield, Pretoria", slug: "olive", createdAt: iso(NOW - 90 * 24 * HOUR) },
];

export interface AppStub extends Any { go: ReturnType<typeof vi.fn>; toast: ReturnType<typeof vi.fn>; writeMessage: ReturnType<typeof vi.fn> }
export function appStub(over: Any = {}): AppStub {
  const none = () => new Set<string>();
  return {
    events, places, contributors, newsPosts: [], feedsSettled: { events: true, places: true, contributors: true }, user: { id: "me", name: "Stephen Tester" }, realUser: { id: "me" }, ownListings: [],
    connected: none(), considering: none(), followedPlaces: none(), followedOrgs: none(), savedPlaces: none(), savedContributors: none(),
    toggleConsider: vi.fn(), toggleFollow: vi.fn(), togglePlaceFollow: vi.fn(), toggleSave: vi.fn(), shareLink: vi.fn(), openCreate: vi.fn(), showSignIn: vi.fn(),
    go: vi.fn(), toast: vi.fn(), writeMessage: vi.fn(async () => true), ...over,
  } as AppStub;
}

const files = ["data.tsx", "later.tsx", "map-v2-strings.tsx", "map-v2-lib.tsx", "look.tsx", "map-v2-time.tsx", "location-lib.tsx", "routes.tsx", "cohost-lib.tsx", "pop-ups-lib.tsx", "lets-lib.tsx", "serving-areas-lib.tsx", "map-v2-nearby.tsx", "map-v2-card.tsx", "map-v2-row.tsx", "social-posts.tsx", "series-lib.tsx", "map-v2-gallery.tsx", "map-v2-news.tsx", "map-v2-sheet.tsx", "portal-lib.tsx", "listing-details.tsx", "engagement.tsx", "event-updates.tsx", "contact-connect.tsx", "listing-actions.tsx", "pull-up.tsx", "map-v2-switch.tsx", "map-v2-explore.tsx", "services-lib.tsx",
  "quiet-corner.tsx", "tags-lib.tsx", "explore-lib.tsx", "explore-kit.tsx", "explore-sheets.tsx", "explore-moments.tsx", "connect-explore.tsx", "explore-kingdom.tsx", "map-search.tsx", "explore-listing.tsx", "explore-pin.tsx", "explore-near.tsx"];
export const w = window as unknown as Record<string, unknown>;
let app: AppStub;
export const setApp = (a: AppStub) => { app = a; };
export const setPopUps = (list: Any[]) => { w.PopUps = { useLive: () => list, useRunning: (id: string) => list.find((p) => p.contributorId === id) || null, SpotCard: ({ popUp }: { popUp: Any }) => React.createElement("p", { "data-here-now": popUp.id }) }; };
/** What the server answers, by the end of its path. Anything else is empty. */
export const answers: Record<string, unknown> = {};
export const asked: { path: string; body: unknown }[] = [];
const answer = async (path: string, opts?: { body?: string }) => {
  asked.push({ path, body: opts && opts.body ? JSON.parse(opts.body) : null });
  const key = Object.keys(answers).find((k) => path.endsWith(k));
  return { ok: !key || answers[key] !== false, status: 200, json: async () => (key ? answers[key] : { data: {} }) };
};
export const connected = vi.fn();
export const setWide = (wide: boolean) => { (w.ConnectChrome as Any).useWide = () => wide; };

export function loadExplore() {
  w.WORLD = citizensWorld;
  w.UI = { safeUrl: (u: unknown) => (typeof u === "string" && u.startsWith("https://") ? u : ""), initials: (n: string) => n.split(" ").map((x) => x[0]).join("").slice(0, 2), logoFit: (kind?: string) => (kind === "individual" ? "cover" : "contain") };
  w.CCMoments = { ringOf: () => "", idsOf: () => [], live: () => [], about: () => [], ringAbout: () => "", onChange: () => () => {} };
  w.MomentView = { face: vi.fn(), open: vi.fn() };
  w.Icon = function Icon({ name }: { name: string }) { return React.createElement("svg", { "data-icon": name }); };
  w.CITIZENS = citizensApps;
  w.CrownMark = function CrownMark({ size }: { size: number }) { return React.createElement("img", { src: "/assets/citizens-crown.png", alt: "", width: size }); };
  w.useApp = () => app;
  w.useBackGuard = () => {};
  w.useKept = function useKept(_key: string, start: unknown) { const [v, set] = React.useState(start); return [v, set, () => set(start)]; };
  w.ConnectChrome = { useArea: () => "Pretoria", useWide: () => false, Icon: ({ kind }: { kind: string }) => React.createElement("svg", { "data-kind": kind }) };
  w.ListingPages = { DEMO_OWNER_ID: "demo", isDemo: (i: Any) => i.organizerId === "demo" };
  w.ContributorProfile = { httpsUrl: (u: string) => (u.startsWith("https://") ? u : "") };
  w.EntityCardUtils = { profileTarget: ({ type, id }: { type: string; id: string }) => ({ page: type === "contributor" ? "profile" : type, params: { id } }) };
  w.authedFetch = answer;
  vi.stubGlobal("fetch", answer);
  setPopUps([]);
  setApp(appStub());
  Element.prototype.scrollIntoView = function scrollIntoView() {};
  (Element.prototype as unknown as { scrollTo: unknown }).scrollTo = function scrollTo() {};
  for (const f of files) new Function("window", "React", "ReactDOM", "document", browserJs(readFileSync(join(process.cwd(), "src/frontend/app/" + f), "utf8")))(window, React, ReactDOM, document);
  // the question an event's Connect asks is its own test (contactConnect)
  Object.assign(w.ContactConnect as Any, { useConnect: () => ({ connect: connected, dialog: null }) });
}
