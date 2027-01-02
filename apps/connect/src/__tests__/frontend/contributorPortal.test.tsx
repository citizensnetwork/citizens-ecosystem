/**
 * The Contributor portal (`portal.tsx`, `portal-kit.tsx`), the page editor (`studio.tsx`) and the making of a new listing
 * (`create.tsx`), drawn with the real pages around them. Founder, 2026-12-24: every item has its own menu, a card shows the very
 * section it is about with one Edit button, what is changed is changed on the page people see, and nothing is there just for show.
 */
import React from "react";
import ReactDOM from "react-dom";
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent, act, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserJs } from "./support/browserJs";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const w = window as unknown as Any;
const load = (file: string) =>
  new Function("window", "React", "ReactDOM", "document", browserJs(readFileSync(join(process.cwd(), "src/frontend/app", file), "utf8")))(window, React, ReactDOM, document);
const el = React.createElement;

const at = (days: number, hour = 18) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d; };
const pad = (n: number) => String(n).padStart(2, "0");
const day = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const pic = (n: string) => `https://img.example.org/${n}.jpg`;
const C1 = "11111111-1111-4111-8111-111111111111";
const C2 = "22222222-2222-4222-8222-222222222222";

const owner = {
  id: C1, slug: "hope-centre", name: "Hope Centre", kind: "organization", category: "church", bio: "We serve Hatfield.", contactEmail: "hi@hope.example.org", website: "hope.example.org",
  location: "12 Park Street, Hatfield", coverPhoto: pic("cover"), coverPhotos: [{ url: pic("cover"), caption: "" }], gallery: [pic("g1")], socials: { instagram: "hope" }, profilePhoto: pic("logo"),
};
const other = { id: C2, slug: "friends", name: "Friends of Hope", kind: "organization", category: "church", socials: {} };
const place = {
  id: "p1", name: "Hope Hall", category: "church", organizerId: C1, description: "A hall for everyone.", address: "12 Park Street, Hatfield", phone: "+27 12 555 0100", website: "",
  openHours: "", lat: -25.75, lng: 28.23, coverPhoto: pic("p1"), gallery: [], socials: {}, status: "published",
};
const ev = (id: string, title: string, days: number, more: Any = {}) => ({
  id, title, category: "worship", organizerId: C1, coHostIds: [], placeId: "p1", description: "Come and see.", startsAt: at(days).toISOString(), endsAt: "", date: day(at(days)), time: "6:00 PM", time24: "18:00", endTime24: "",
  location: "Hope Hall", lat: -25.75, lng: 28.23, coverPhoto: pic(id), gallery: [], socials: {}, bringItems: [], status: "published", visibility: "public", connectCount: 4, considerCount: 2, ...more,
});

let app: Any;
let fetched: { url: string; method: string; body: Any }[];
let drafts: Any[];
let auto: Any;
let visits: Any;
let services: Any;
let moments: Any;
// what store.tsx keeps: who answers Back, the last one first; one that says "stay" is still open
let guards: { back: () => unknown }[] = [];
const back = async () => { await act(async () => { const g = guards.pop(); if (g && g.back() === "stay") guards.push(g); }); };

beforeAll(() => {
  const Icon = ({ name }: { name: string }) => el("svg", { "data-icon": name });
  const ui = {
    safeUrl: (u: unknown) => (/^https:\/\//i.test(String(u || "").trim()) ? String(u).trim() : ""), logoFit: () => "contain", followerBucket: () => "", cx: (...a: unknown[]) => a.filter(Boolean).join(" "), inputCls: "",
    Avatar: ({ name }: { name: string }) => el("span", { "data-avatar": name }), SmartImage: ({ alt, src }: { alt: string; src: string }) => el("img", { alt, src }),
    Empty: ({ title }: { title: string }) => el("p", null, title), SocialLinks: () => null, Button: ({ children, onClick }: Any) => el("button", { onClick }, children),
    Field: ({ children }: Any) => el("div", null, children), Input: (p: Any) => el("input", p), Textarea: (p: Any) => el("textarea", p), MediaPicker: () => null,
  };
  const Ctx = React.createContext<Any>({});
  const useBackGuard = (active: boolean, onBack: () => unknown) => {
    const latest = React.useRef(onBack);
    latest.current = onBack;
    React.useEffect(() => {
      if (!active) return undefined;
      const g = { back: () => latest.current() };
      guards.push(g);
      return () => { guards = guards.filter((x) => x !== g); };
    }, [active]);
  };
  Object.assign(w, {
    useBackGuard,
    Icon, UI: ui, scrollTo: () => {}, AppContext: Ctx, useApp: () => React.useContext(Ctx),
    EntityCardUtils: { fmtDate: (d: string) => d, profileTarget: ({ type, id }: Any) => ({ page: type === "contributor" ? "profile" : type, params: { id } }) },
    WORLD: { term: () => "Citizen", t: () => "Citizen" }, CCConvince: { eligibleEvent: () => false },
    ProfileParts: { Scroll: ({ children }: Any) => el("div", null, children), Loading: () => null },
    LocationPicker: ({ onChange }: Any) => el("button", { type: "button", "data-testid": "pin", onClick: () => onChange({ lat: -25.7, lng: 28.2, address: "Somewhere the map guessed", needsConfirm: false }) }, "pin"),
    CohostPanel: () => el("div", { "data-testid": "cohosts" }),
    uploadImage: vi.fn(async () => pic("new")),
    ConnectChrome: { useArea: () => "", useWide: () => false, groupHex: () => "" },
    ConnectExplore: { MapSnapshot: () => null }, MapV2Pins: { eventIcon: () => "" }, CrownMark: () => null,
  });
  [
    "kept-lib.tsx", "photo-lib.tsx", "routes.tsx", "map-v2-lib.tsx", "look.tsx", "cohost-lib.tsx", "moments-lib.tsx", "serving-areas-lib.tsx", "location-lib.tsx", "data.tsx", "lets-lib.tsx", "event-extras.tsx", "listing-details.tsx", "listing-lines.tsx", "portal-lib.tsx", "tags-lib.tsx", "studio-lib.tsx", "pop-ups-lib.tsx", "services-lib.tsx", "map-v2-strings.tsx", "map-v2-strings-later.tsx", "map-v2-time.tsx",
    "map-v2-qr.tsx", "map-v2-gallery.tsx", "map-v2-news.tsx", "map-v2-card.tsx", "map-v2-row.tsx", "series-lib.tsx", "map-v2-nearby.tsx", "map-v2-sheet.tsx", "map-v2-switch.tsx", "page-hero.tsx", "engagement.tsx", "report.tsx", "moments.tsx", "posts-composer.tsx", "services.tsx", "connected-accounts.tsx", "place-posts.tsx", "event-updates.tsx",
    "pop-ups.tsx", "listing-actions.tsx", "pull-up.tsx", "map-v2-explore.tsx", "me-photo.tsx", "me-identity.tsx", "connect-me.tsx", "about-sections.tsx", "contributor-profile.tsx", "contact-connect.tsx", "profiles.tsx", "listing-pages.tsx",
    "services-lib.tsx", "explore-lib.tsx", "explore-kit.tsx", "explore-sheets.tsx", "explore-listing.tsx",
    "wheel.tsx", "portal-kit.tsx", "tool-frame.tsx", "dashboard.tsx", "tags.tsx", "studio.tsx", "wizard-lib.tsx", "create.tsx", "which-one.tsx", "details-lib.tsx", "details-read-lib.tsx", "details-data.tsx", "details-lines.tsx", "details.tsx", "page-look-lib.tsx", "arrange.tsx", "page-look.tsx", "automation.tsx", "series-edit.tsx", "portal-items.tsx", "portal.tsx",
  ].forEach(load);
  // what the reads of these answer; what is asked of them is what a press is worth
  w.useAutomation = () => auto;
  w.CCPlacePosts.useWaiting = () => visits;
  w.CCServices.useMine = () => services;
  w.MomentsBox.useMine = () => moments;
});

const answer = (json: unknown, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => json });
beforeEach(() => {
  fetched = [];
  drafts = [];
  auto = { pending: [], autoPublished: [], sources: [], status: "ready", settings: { level: "suggest" }, busy: false, publish: vi.fn(async () => true), dismiss: vi.fn(async () => true) };
  visits = { waiting: [], showing: [], busy: false, act: vi.fn(async () => {}) };
  services = { list: [], state: "ready", busy: false, show: vi.fn(async () => true), remove: vi.fn(async () => true), save: vi.fn(async () => true) };
  moments = { list: [], status: "ok", reload: vi.fn(async () => {}) };
  const events = [ev("e1", "Open evening", 3, { coHostIds: [C2] }), ev("e2", "Harvest supper", -5), ev("e3", "Cancelled walk", 6, { status: "cancelled" })];
  app = {
    nav: { page: "dashboard", params: {} }, activeContributor: owner, activeContributorId: C1, listingRole: "owner", isContributor: true, role: "contributor", realUser: { id: C1 }, user: { name: "Hope Centre" },
    contributors: [owner, other], places: [place], events, ownEvents: events, ownPlaces: [place], newsPosts: [{ id: "n1", contributorId: C1, title: "Roof is up", body: "Thank you.", date: "2026-12-01" }],
    conversations: [{ id: "t1", participantId: C2, participantName: "Friends of Hope", lastMessage: "See you there", unread: 2 }], volunteerApps: [], cityReach: [], teamListings: [], contributorDash: null,
    connected: new Set(), considering: new Set(), followedOrgs: new Set(), followedPlaces: new Set(), savedContributors: new Set(), savedPlaces: new Set(), entityStatus: () => "ready",
    findEvent: (id: string) => app.events.find((e: Any) => e.id === id) || null, findPlace: (id: string) => app.places.find((p: Any) => p.id === id) || null,
    createKind: null, createPreset: null, byPress: () => false,
  };
  w.useKept.clear();
  guards = [];
  ["go", "goBack", "toast", "openCreate", "closeCreate", "shareLink", "setEventStatus", "setPlaceStatus", "openMessagesPanel", "startConversationWith", "deleteNewsPost", "createEvent", "createPlace", "updateEvent", "updatePlace", "updateContributorProfile", "sendBroadcast", "trackImpression", "reviewVolunteer", "createNewsPost", "updateNewsPost", "openConversation", "muteConversation", "unmuteConversation", "blockUser", "readNotification"].forEach((k) => { app[k] = vi.fn(); });
  app.feedsSettled = { events: true, places: true, contributors: true };
  w.CC_SUPABASE = undefined;
  w.authedFetch = vi.fn(async (url: string, init: RequestInit = {}) => {
    const body = init.body ? JSON.parse(String(init.body)) : {};
    fetched.push({ url, method: init.method || "GET", body });
    if (url.includes("/drafts")) return answer(init.method ? { id: "d1" } : { drafts });
    if (url.includes("/team")) return answer({ members: [{ id: "m1", role: "editor", status: "active", member: { full_name: "Thandi Example" } }] });
    if (url.endsWith("/updates") && init.method === "POST") return answer({ update: { id: "77777777-7777-4777-8777-777777777777", body: body.body, comments_open: true, created_at: at(0).toISOString() }, told: 2 });
    if (url.includes("/analytics")) return answer({ totals: { rsvps: 7 }, series: {} });
    return answer({ data: [] });
  });
  vi.stubGlobal("fetch", vi.fn(async () => answer({ data: { profile: {}, counts: {}, display: null, social: null, moments: [] } })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

/** A database that answers every question with nothing. */
const quietDb = () => {
  const chain: Any = new Proxy(() => {}, { get: (_, k) => (k === "then" ? (done: () => void) => Promise.resolve({ data: [], error: null }).then(done) : () => chain), apply: () => chain });
  return { from: () => chain, rpc: () => chain, channel: () => chain, removeChannel: () => {} };
};
const show = async (node: React.ReactNode) => { let out: ReturnType<typeof render>; await act(async () => { out = render(el(w.AppContext.Provider, { value: app }, node)); }); return out!; };
const portal = async (tab?: string, change: Any = {}) => { Object.assign(app, change); app.nav = { page: "dashboard", params: tab ? { tab } : {} }; await show(el(w.DashboardPage)); };
const q = (sel: string, root: ParentNode = document) => root.querySelector<HTMLElement>(sel);
const press = async (node: Element | null) => { expect(node).not.toBeNull(); await act(async () => { fireEvent.click(node!); }); };
const top = () => { const all = document.querySelectorAll<HTMLElement>("[role='dialog']"); return all[all.length - 1]; };
const row = (name: RegExp | string) => within(top()).getByRole("button", { name });
const titles = (root: ParentNode = top()) => [...root.querySelectorAll("[data-mv2='portal-row-text'] > b, [data-mv2='portal-tile']")].map((n) => n.textContent);
const headings = () => [...top().querySelectorAll("h3")].map((n) => n.textContent);

const editor = (props: Any) => show(el(w.CreateFlow, props));

describe("an event's menu", () => {
  it("opens from its row, shows the event as the map does, and puts posting an update first among what tells people", async () => {
    await portal("events");
    await press(q("[data-manage-card='e1']", top()));
    expect(q("[data-mv2='studio-card'][data-preview]", top())!.textContent).toContain("Open evening");
    expect(titles()).toEqual(["See this event and change it there", "Share", "Copy it", "Add to my own calendar", "Post an update", "Numbers for this event"]);
    expect(headings()).toEqual([]);
    await press(row(/^See this event/));
    expect(app.openCreate).toHaveBeenLastCalledWith("event", app.ownEvents[0], {});
    expect(titles().join()).not.toMatch(/announce/i);   // one kind of update (migration 226)
  });
  it("posts the update to the event itself and lists what was posted", async () => {
    await portal("events");
    await press(q("[data-manage-card='e1']", top()));
    await press(row(/^Post an update/));
    const box = within(top()).getByRole("textbox", { name: "Your update" });
    expect(row("Post update")).toHaveProperty("disabled", true);
    fireEvent.change(box, { target: { value: " Doors open at 17:30. " } });
    await press(row("Post update"));
    expect(fetched.find((f) => f.method === "POST")).toMatchObject({ url: "/api/events/e1/updates", body: { body: "Doors open at 17:30." } });
    expect(app.toast).toHaveBeenCalledWith(expect.stringContaining("Your update is on the event."), "gold");
    expect(q("[data-mv2='portal-pull-bar'] p", top())!.textContent).toContain("people going are told");
  });
  it("offers a past event thanks and photos, and a cancelled one only its way back", async () => {
    await portal("events");
    await press(q("[data-manage-card='e2']", top()));
    expect(titles()).toEqual(["See this event and change it there", "Share", "Copy it", "Add to my own calendar", "Thank the people who came", "Numbers for this event"]);
    expect(row(/^See this event/).textContent).toContain("Add photos from the day");
    await press(within(top()).getByRole("button", { name: "Close" }));
    await press(q("[data-manage-card='e3']", top()));
    expect(titles()).toEqual(["See this event and change it there", "Copy it", "Numbers for this event"]);
    await press(row("Restore this event"));
    expect(app.setEventStatus).toHaveBeenCalledWith("e3", "published");
  });
  it("asks once more before cancelling", async () => {
    await portal("events");
    await press(q("[data-manage-card='e1']", top()));
    await press(row("Cancel this event"));
    expect(app.setEventStatus).not.toHaveBeenCalled();
    await press(row("Yes, cancel it"));
    expect(app.setEventStatus).toHaveBeenCalledWith("e1", "cancelled");
  });
  it("lets an editor post an update (migration 226) but not choose co-hosts (the database would refuse them), and gives a viewer nothing to change", async () => {
    await portal("events", { listingRole: "editor", realUser: { id: C2 } });
    await press(q("[data-manage-card='e1']", top()));
    expect(titles()).toContain("See this event and change it there");
    expect(titles()).toContain("Post an update");
    cleanup();
    await editor({ kind: "event", editing: app.ownEvents[0] });
    expect(q("[data-part='guests']")).not.toBeNull();
    expect(q("[data-part='cohosts']")).toBeNull();
    cleanup();
    await portal("events", { listingRole: "viewer" });
    await press(q("[data-manage-card='e1']", top()));
    expect(titles()).toEqual(["Share", "Add to my own calendar", "Numbers for this event"]);
    expect(within(top()).queryByRole("button", { name: "Cancel this event" })).toBeNull();
  });
});

// founder, 2026-12-30: "some orgs may have only 1 location, but could also have even up to 50"
describe("fifty places", () => {
  it("are eight rows and one that finds the rest, by name or area", async () => {
    const was = app.ownPlaces;
    app.ownPlaces = Array.from({ length: 50 }, (_, i) => ({ ...place, id: "p" + (i + 1), name: "Branch " + (i + 1), address: i === 41 ? "1 Main Road, Hatfield" : "2 Side Street, Arcadia" }));
    await portal("page");
    expect(document.querySelectorAll("[data-section='places'] [data-manage-card]")).toHaveLength(8);
    await press(screen.getByRole("button", { name: /^All your places/ }));
    expect(top().querySelectorAll("[data-manage-card]")).toHaveLength(50);
    fireEvent.change(within(top()).getByRole("textbox", { name: "Find one by name or area" }), { target: { value: "hatfield" } });
    expect([...top().querySelectorAll("[data-manage-card] b")].map((x) => x.textContent)).toEqual(["Branch 42"]);
    app.ownPlaces = was;
  });
});

describe("the other menus", () => {
  it("a place: the same two ways in as the page, its visitors, its numbers, and off the map after a question", async () => {
    await portal("page");
    await press(q("[data-section='places'] [data-manage-card='p1']"));
    expect(titles()).toEqual(["See this place and change it there", "Details", "Share", "Event here", "Posts from visitors", "Numbers for this place"]);
    await press(row(/^See this place/));
    expect(app.openCreate).toHaveBeenLastCalledWith("place", place, { part: "look" });
    await press(row(/^Details/));
    expect(app.openCreate).toHaveBeenCalledWith("place", place, { details: true });
    await press(row("Event here"));
    expect(app.openCreate).toHaveBeenCalledWith("event", null, { placeId: "p1" });
  });
  it("a conversation, somebody hosted with, somebody on the team, a post", async () => {
    await portal("people");
    await press(screen.getAllByRole("button", { name: /Friends of Hope/ })[0]);
    await press(row("Open the conversation"));
    expect(app.openMessagesPanel).toHaveBeenCalledWith("t1");
    await press(q("[data-host='" + C2 + "']"));
    expect(row("Stop hosting this together")).toBeTruthy();
    await press(within(top()).getByRole("button", { name: "Close" }));
    await press(screen.getByRole("button", { name: /Thandi Example/ }));
    await press(row("Viewer"));
    expect(fetched.find((f) => f.method === "PATCH")).toMatchObject({ url: "/api/contributor/hope-centre/team", body: { action: "change_role", membership_id: "m1", role: "viewer" } });
    cleanup();
    await portal("social");
    await press(q("[data-post='n1']"));
    await press(row("Remove this post"));
    await press(row("Yes, remove it"));
    expect(app.deleteNewsPost).toHaveBeenCalledWith("n1");
  });
  it("two ways in under Today: Create opens the wizard, Share the one share box; a viewer has neither (founder, 2026-12-29)", async () => {
    await portal();
    expect([...document.querySelectorAll("[data-section='start'] button")].map((b) => b.textContent)).toEqual(["Create", "Share"]);
    await press(screen.getByRole("button", { name: "Create" }));
    expect(app.openCreate).toHaveBeenCalledWith("event");
    await press(screen.getByRole("button", { name: "Share" }));
    expect(app.go).toHaveBeenLastCalledWith("dashboard", { tab: "social" }, expect.anything());
    cleanup();
    await portal("social");
    expect(q(`form.me-share[data-share-as='${C1}']`)).not.toBeNull();
    cleanup();
    await portal("social", { listingRole: "viewer" });
    expect(q("form.me-share")).toBeNull();
  });
  it("a post takes several photos, its own day, and can be a Moment about one event", async () => {
    w.URL.createObjectURL = () => "blob:x"; w.URL.revokeObjectURL = () => {};
    w.CCPhoto.shrink = async (f: File) => f;
    w.CC_SUPABASE = quietDb();
    await portal("social");
    const box = () => within(q("form.me-share")!);
    const fill = (name: string | RegExp, value: string) => act(async () => { fireEvent.change(box().getByLabelText(name), { target: { value } }); });
    await act(async () => { fireEvent.focus(box().getByRole("textbox")); });
    await press(q("[data-turn='on']"));
    expect(q("form.me-share")!.dataset.kindNow).toBe("post");
    await act(async () => { fireEvent.change(q("form.me-share input[type='file']")!, { target: { files: [new File(["a"], "a.jpg", { type: "image/jpeg" }), new File(["b"], "b.jpg", { type: "image/jpeg" })] } }); });
    await act(async () => { fireEvent.change(q("form.me-share textarea")!, { target: { value: "Thank you all" } }); });
    await fill("Title", "The roof is on");
    await fill("What\u2019s in photo 1?", "The roof");
    await press(box().getByRole("button", { name: "Publish post" }));
    expect(app.createNewsPost).not.toHaveBeenCalled();                       // the second photo has no words yet
    await fill("What\u2019s in photo 2?", "The team");
    await fill("Date", "2026-12-20");
    await press(box().getByRole("button", { name: "Moment too, for today" }));
    await fill("What is it about?", "event:e1");
    await press(box().getByRole("button", { name: "Publish post" }));
    const [form] = app.createNewsPost.mock.calls[0];
    expect(form).toMatchObject({ title: "The roof is on", body: "Thank you all", date: "2026-12-20", asMoment: true, aboutPlaceId: null, aboutEventId: "e1" });
    expect(form.photos.map((p: Any) => p.alt)).toEqual(["The roof", "The team"]);
  });
  it("a Moment can be about one place or event still to come", async () => {
    w.CC_SUPABASE = quietDb();
    const post = vi.fn(async () => ({ status: "posted" }));
    w.CCMoments.post = post;
    await portal("social");
    await act(async () => { fireEvent.change(q("form.me-share textarea")!, { target: { value: "Soup at six" } }); });
    const about = within(q("form.me-share")!).getByLabelText<HTMLSelectElement>("What is it about?");
    expect([...about.options].map((o) => o.textContent)).toEqual(["About all of us", "About " + place.name, "About Open evening"]);
    await act(async () => { fireEvent.change(about, { target: { value: "place:" + place.id } }); });
    await press(within(q("form.me-share")!).getByRole("button", { name: "Share moment" }));
    expect(post).toHaveBeenCalledWith(w.CC_SUPABASE, { contributorId: C1 }, "Soup at six", "", undefined, expect.objectContaining({ type: "place", id: place.id }));
  });
  it("says of every number how it is counted", async () => {
    await portal("numbers");
    const known = Object.keys(w.MapV2Strings.portal.numbers.counted);
    const rows = [...document.querySelectorAll<HTMLElement>("[data-mv2='portal-numbers'] li")];
    expect(rows.length).toBeGreaterThan(0);
    rows.forEach((r) => { expect(known).toContain(w.MapV2Strings.portal.numbers.metric[r.dataset.metric!] ? r.dataset.metric : r.dataset.metric!.split(":")[0]); expect(q("[data-mv2='portal-how']", r)).not.toBeNull(); });
    await press(q("[data-metric='rsvps'] [data-mv2='portal-how']"));
    expect(top().textContent).toContain("One for each person who connected to an event of yours.");
  });
});

describe("every smaller item has its own menu (founder, 2026-12-26)", () => {
  const moment = { id: "m1", body: "Soup is on.\nCome in.", image_url: null, created_at: at(0, 1).toISOString(), expires_at: at(1).toISOString(), news_post_id: null };
  const visit = (id: string, more: Any = {}) => ({ id, placeId: "p1", placeName: "Hope Hall", authorId: C2, name: "Sipho Example", photo: "", body: "Lovely welcome.", image: "", alt: "", status: "pending", createdAt: at(-1).toISOString(), ...more });
  const found = { id: "s1", kind: "event", source_url: "https://hope.example.org/diary", status: "pending", payload: { title: "Carol evening", start: at(9).toISOString(), location: "Hope Hall", description: "Bring a candle." } };
  it("a Moment: kept as a post, or taken down after a question", async () => {
    moments.list = [moment];
    w.CCMoments.takeDown = vi.fn(async () => {});
    await portal("social");
    await press(q("[data-section='now'] [data-moment-row='m1']"));
    expect(titles()).toEqual(["Share your page", "Keep it as a post"]);
    await press(row(/^Keep it as a post/));
    expect(app.createNewsPost.mock.calls[0][0]).toEqual({ title: "Soup is on.", body: moment.body, image: undefined });
    await press(row("Take it down now"));
    expect(w.CCMoments.takeDown).not.toHaveBeenCalled();
    await press(row("Yes, take it down"));
    expect(w.CCMoments.takeDown).toHaveBeenCalledWith(undefined, "m1");
    expect(moments.reload).toHaveBeenCalled();
  });
  it("a post: changed, seen where it stands, and shown as a Moment that knows its post", async () => {
    w.CCMoments.post = vi.fn(async () => ({ status: "posted" }));
    await portal("social");
    await press(q("[data-post='n1']"));
    expect(titles().slice(0, 3)).toEqual(["Edit", "See it", "Share"]);
    await press(row("See it"));
    expect(app.go).toHaveBeenCalledWith("profile", { id: C1, part: "posts" });
    await press(row(/^Share it as a moment too/));
    expect(w.CCMoments.post).toHaveBeenCalledWith(undefined, { contributorId: C1 }, "Roof is up", undefined, "n1");
    cleanup();
    moments.list = [{ ...moment, news_post_id: "n1" }];
    await portal("social");
    await press(q("[data-post='n1']"));
    expect(titles()).not.toContain("Share it as a moment too");
  });

  it("a visitor's post waits under Today with its two answers, and can be reported", async () => {
    visits.waiting = [visit("w1")];
    await portal();
    await press(q("[data-section='waiting'] [data-visit='w1']"));
    expect(top().textContent).toContain("From Sipho Example");
    await press(row("Show it"));
    expect(visits.act).toHaveBeenLastCalledWith(visits.waiting[0], "approve");
    await press(row("Leave it out"));
    expect(visits.act).toHaveBeenLastCalledWith(visits.waiting[0], "decline");
    await press(row("Report this post"));
    expect(top().textContent).toContain("Send report");
  });
  it("a place shows what waits and what is up from visitors; what is up is taken off after a question", async () => {
    visits.waiting = [visit("w1"), visit("w2", { placeId: "elsewhere" })];
    visits.showing = [visit("w3", { status: "approved" })];
    await portal("page");
    await press(q("[data-section='places'] [data-manage-card='p1']"));
    await press(row(/^Posts from visitors/));
    expect([...top().querySelectorAll("[data-visit]")].map((n) => n.getAttribute("data-visit"))).toEqual(["w1", "w3"]);
    await press(q("[data-visit='w3']", top()));
    expect(within(top()).queryByRole("button", { name: "Show it" })).toBeNull();
    await press(row("Take it off the page"));
    expect(visits.act).not.toHaveBeenCalled();
    await press(row("Yes, take it off"));
    expect(visits.act).toHaveBeenCalledWith(visits.showing[0], "decline");
  });
  it("what was found is answered one by one, and changed first when it is not quite right", async () => {
    auto.pending = [found];
    await portal();
    expect(q("[data-waiting='updates']")).toBeNull();         // the list to go through together is for more than one
    await press(q("[data-found='s1']"));
    expect(top().textContent).toContain("Bring a candle.");
    await press(row("Put it on the map"));
    expect(auto.publish).toHaveBeenCalledWith(found);
    await press(row("Skip it"));
    expect(auto.dismiss).toHaveBeenCalledWith("s1");
    await press(row("Change it first"));
    expect(q("[data-editing='event']", top())).not.toBeNull();
    expect(top().querySelectorAll("[data-editing]")).toHaveLength(1);
  });
  it("a menu whose item is gone closes by itself", async () => {
    auto.pending = [found];
    await portal();
    await press(q("[data-found='s1']"));
    auto.pending = [];
    await act(async () => { fireEvent.click(row("Choose what we look for")); });
    expect(q("[data-found-menu]")).toBeNull();
    expect(document.querySelectorAll("[role='dialog']")).toHaveLength(1);
  });
  it("a conversation: read, muted, reported, or the person blocked after a question", async () => {
    await portal("people");
    await press(screen.getAllByRole("button", { name: /Friends of Hope/ })[0]);
    await press(row("Mark as read"));
    expect(app.openConversation).toHaveBeenCalledWith("t1");
    await press(row(/^Mute/));
    expect(app.muteConversation).toHaveBeenCalledWith("t1");
    await press(row("Block this person"));
    expect(app.blockUser).not.toHaveBeenCalled();
    await press(row("Yes, block them"));
    expect(app.blockUser).toHaveBeenCalledWith(C2, "t1", true);
  });
  it("somebody who offered to help: yes, not this time, or a question first; the list keeps who said yes", async () => {
    app.volunteerApps = [
      { id: "a1", name: "Lerato Example", message: "I can cook.", status: "pending", userId: C2, eventId: "e1", isTeam: false, createdAt: at(-1).toISOString() },
      { id: "a2", name: "Pieter Example", message: "", status: "approved", userId: "u9", isTeam: true },
    ];
    await portal("volunteers");
    expect([...top().querySelectorAll("[data-helper]")].map((n) => n.getAttribute("data-helper"))).toEqual(["a1", "a2"]);
    await press(q("[data-helper='a1']", top()));
    expect(top().textContent).toContain("Wants to serve at Open evening");
    await press(row(/^Ask them something first/));
    expect(app.startConversationWith).toHaveBeenCalledWith("Lerato Example", undefined, false, C2);
    await press(row("Accept"));
    expect(app.reviewVolunteer).toHaveBeenCalledWith("a1", "approved");
  });
  it("the inbox holds the conversations and the notes from the people behind the app, nothing else", async () => {
    app.notifications = [{ id: "o1", kind: "contributor_approved", title: "You are on Connect", body: "Welcome.", time: "2 h", read: false }, { id: "o2", kind: "event_like", title: "Not for here" }];
    await portal("messages");
    expect(titles()).toEqual(["Friends of Hope", "You are on Connect"]);
    await press(q("[data-note='o1']", top()));
    await press(row("Mark as read"));
    expect(app.readNotification).toHaveBeenCalledWith("o1");
  });
  it("somebody they host with can be asked again for the next one", async () => {
    await portal("people");
    await press(q("[data-host='" + C2 + "']"));
    await press(row(/^Plan another event together/));
    expect(app.openCreate).toHaveBeenCalledWith("event", null, { cohost: { id: C2, name: "Friends of Hope" } });
  });
  it("a connected account is a row of the Social section, read only once that is open", async () => {
    const reads = () => fetched.filter((f) => f.url.includes("/social-accounts")).length;
    await portal();
    expect(reads()).toBe(0);
    cleanup();
    await portal("social");
    expect(reads()).toBe(1);
    expect(q("[data-section='accounts'] [data-account-row='youtube']")).not.toBeNull();
  });
});

describe("the page: one way in to how it looks, one to its details (founder, 2026-12-29)", () => {
  const ways = () => [...document.querySelectorAll("[data-section='look'] [data-mv2='portal-row']")];
  it("two large buttons, and no other way to either on any section", async () => {
    await portal("page");
    expect(ways().map((b) => b.querySelector("b")!.textContent)).toEqual(["See your page and change it there", "Details"]);
    await press(ways()[0]);
    expect(app.openCreate).toHaveBeenLastCalledWith("contributor", owner, { view: "page" });
    await press(ways()[1]);
    expect(app.openCreate).toHaveBeenLastCalledWith("contributor", owner, { details: true });
    for (const tab of ["today", "social", "people", "numbers"]) {
      cleanup();
      await portal(tab);
      expect(q("[data-details], [data-look]")).toBeNull();
      expect(q("[data-mv2='portal-row'][disabled]:not([data-mv2='portal-list'] *)")).toBeNull();
    }
  });
  it("the top holds their own words and their accounts, with share and settings across from Back", async () => {
    await portal("page");
    const head = q("[data-mv2='cp-head']")!;
    expect(q("[data-mv2='cp-bio']", head)!.textContent).toBe(owner.bio);
    expect([...head.querySelectorAll("[data-platform]")].map((a) => (a as HTMLElement).dataset.platform)).toEqual(["instagram"]);
    expect(q("button", head)).toBeNull();
    expect([...document.querySelectorAll("[data-mv2='cp-tools'] button")].map((b) => b.getAttribute("aria-label"))).toEqual(["Share your page", "Settings"]);
  });
  it("an account that was connected stands there too; with no words and no accounts nothing is made up", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => answer({ data: { social: { youtube: { url: "https://www.youtube.com/@hope", handle: "hope" } } } })));
    w.MapV2Sheet.forgetDetail(owner.slug);
    await portal("page", { activeContributor: { ...owner, bio: "", socials: {} } });
    expect([...document.querySelectorAll("[data-mv2='cp-head'] [data-platform]")].map((a) => (a as HTMLElement).dataset.platform)).toEqual(["youtube"]);
    cleanup();
    vi.stubGlobal("fetch", vi.fn(async () => answer({ data: { social: null } })));
    w.MapV2Sheet.forgetDetail(owner.slug);
    await portal("page", { activeContributor: { ...owner, bio: "", socials: {} } });
    expect(q("[data-mv2='cp-head'] [data-mv2='cp-bio'], [data-mv2='cp-head'] [data-mv2='cp-socials']")).toBeNull();
  });
  it("whoever may only look has the same two, and reads every part in one place", async () => {
    await portal("page", { listingRole: "viewer" });
    await press(ways()[0]);
    expect(app.go).toHaveBeenLastCalledWith("profile", { id: C1 });
    await press(ways()[1]);
    expect(app.openCreate).not.toHaveBeenCalled();
    expect([...top().querySelectorAll("[data-story]")].map((x) => (x as HTMLElement).dataset.story)).toEqual(["photos", "words", "where", "reach", "about"]);
    expect(top().textContent).toContain("hi@hope.example.org");
    expect(q("[data-details-read] [data-mv2^='cp-act'], [data-details-read] [data-mv2='cp-action']", top())).toBeNull();
    cleanup();
    await portal("page", { listingRole: "viewer", activeContributor: { ...owner, bio: "" } });
    await press(ways()[1]);
    expect(q("[data-story='words']", top())!.textContent).toContain("Nothing added yet");
  });
  it("a part that has its own address is changed on Details", async () => {
    await portal("about");
    await press(row("Edit"));
    expect(app.openCreate).toHaveBeenCalledWith("contributor", owner, { details: true, line: "story" });
  });
  it("all events is offered only when the strips do not hold them all", async () => {
    await portal("page");
    expect(q("[data-section='events']")!.textContent).toContain("All events");        // one was cancelled
    cleanup();
    await portal("page", { ownEvents: app.ownEvents.slice(0, 2) });
    expect(q("[data-section='events']")!.textContent).not.toContain("All events");
  });
});

describe("changing a listing on the page itself", () => {
  it("draws the real pull-up, page and card from what is being changed, and nothing in them acts or counts", async () => {
    w.CCTaps = { opened: vi.fn(), tapped: vi.fn() };
    await editor({ kind: "event", editing: app.ownEvents[0] });
    const stage = () => q("[data-mv2='studio-stage']")!;
    expect(q(".ex-pin[data-listing='event:e1']", stage())).not.toBeNull();
    expect(stage().textContent).not.toMatch(/4 connected|2 considering/i);
    fireEvent.click(q("[data-choice='page']")!);
    expect(stage().textContent).toContain("Come and see.");
    fireEvent.click(screen.getByRole("button", { name: "Card" }));
    expect(stage().textContent).toContain("Open evening");
    expect(app.go).not.toHaveBeenCalled();
    expect(app.trackImpression).not.toHaveBeenCalled();
    expect(w.CCTaps.opened).not.toHaveBeenCalled();
    delete w.CCTaps;
  });
  it("opens the part that was pressed, waits for its button, and can be undone", async () => {
    await editor({ kind: "event", editing: app.ownEvents[0] });
    await press(q("[data-mv2='studio-stage'] [data-mv2='pull-words']"));
    expect(within(top()).getByRole("heading", { name: "In your words" })).toBeTruthy();
    fireEvent.change(within(top()).getByRole("textbox", { name: "What should people expect?" }), { target: { value: "Soup and songs." } });
    await press(row("Done"));
    expect(q("[data-mv2='studio-stage']")!.textContent).toContain("Soup and songs.");
    expect(app.updateEvent).not.toHaveBeenCalled();
    await press(screen.getByRole("button", { name: "Put 1 change live" }));
    expect(app.updateEvent.mock.calls[0][0]).toBe("e1");
    expect(app.updateEvent.mock.calls[0][1]).toMatchObject({ description: "Soup and songs.", title: "Open evening" });
  });
  it("asks before leaving with changes, and never keeps them quietly", async () => {
    await editor({ kind: "event", editing: app.ownEvents[0] });
    await press(q("[data-part='name']"));
    fireEvent.change(within(top()).getByRole("textbox", { name: "What is it called?" }), { target: { value: "Hope House" } });
    await press(row("Done"));
    await press(screen.getAllByRole("button", { name: "Close" })[0]);
    expect(app.closeCreate).not.toHaveBeenCalled();
    await press(row("Leave them out"));
    expect(app.closeCreate).toHaveBeenCalled();
    expect(app.updateEvent).not.toHaveBeenCalled();
  });
  it("a place has no editor of its own here: its looks have one, and its name and the rest are on Details", async () => {
    await editor({ kind: "place", editing: place });
    expect(q("[data-studio]")).toBeNull();
    expect(q("[data-mv2='wz'][data-look]")).not.toBeNull();
    cleanup();
    app.createPreset = { part: "name" };                 // a press on its name in the preview
    await editor({ kind: "place", editing: place });
    const name = q("[data-line='name']")!;
    expect(name.hasAttribute("data-open")).toBe(true);
    fireEvent.change(within(name).getByRole("textbox", { name: "Name" }), { target: { value: " " } });
    await press(q("[data-live]"));
    expect(app.toast).toHaveBeenCalledWith("Give it a name first", "gold");
    expect(app.updatePlace).not.toHaveBeenCalled();
    fireEvent.change(within(name).getByRole("textbox", { name: "Name" }), { target: { value: "Hope House" } });
    await press(q("[data-live]"));
    expect(app.updatePlace.mock.calls[0]).toEqual(["p1", expect.objectContaining({ name: "Hope House" }), expect.any(Function)]);
  });
  it("a moved pin writes the address of its new spot, and the owner can still change the words (founder, 2026-12-26)", async () => {
    app.createPreset = { part: "where" };                 // whoever still asks for the part lands on its line
    await editor({ kind: "place", editing: place });
    await press(within(q("[data-line='where']")!).getByTestId("pin"));
    const address = within(q("[data-line='where']")!).getByRole("textbox", { name: "Address" }) as HTMLInputElement;
    expect(address.value).toBe("Somewhere the map guessed");
    fireEvent.change(address, { target: { value: "Unit 4, Somewhere the map guessed" } });
    expect((within(q("[data-line='where']")!).getByRole("textbox", { name: "Address" }) as HTMLInputElement).value).toBe("Unit 4, Somewhere the map guessed");
  });
  it("does the same for an event, and leaves its venue's name alone", async () => {
    await editor({ kind: "event", editing: app.ownEvents[0] });
    await press(q("[data-part='where']"));
    await press(within(top()).getByTestId("pin"));
    expect((within(top()).getByRole("textbox", { name: "Address" }) as HTMLInputElement).value).toBe("Somewhere the map guessed");
    expect((within(top()).getByRole("textbox", { name: "Venue name" }) as HTMLInputElement).value).toBe("Hope Hall");
  });
  describe("photos on their way (founder, 2026-12-26: they were lost when the form closed first)", () => {
    const file = (n: string) => new File(["x"], n + ".jpg", { type: "image/jpeg" });
    let sent: { done: (url: string) => void; fail: () => void }[];
    beforeEach(() => { sent = []; w.uploadImage = vi.fn(() => new Promise((done, no) => { sent.push({ done: done as (url: string) => void, fail: () => no(new Error("no")) }); })); });
    afterEach(() => { w.uploadImage = vi.fn(async () => pic("new")); });
    const add = async (...names: string[]) => {
      await editor({ kind: "event", editing: app.ownEvents[0] });
      await press(q("[data-part='photos']"));
      await act(async () => { fireEvent.change(q("[data-photo-input]", top())!, { target: { files: names.map(file) } }); });
    };
    it("says how far it is, shows each one as it lands, and Done waits for the last", async () => {
      await add("a", "b");
      expect(row("Adding 1 of 2")).toHaveProperty("disabled", true);
      expect(row("Done")).toHaveProperty("disabled", true);
      await act(async () => { sent[0].done(pic("a")); });
      expect(within(top()).getAllByRole("listitem")).toHaveLength(2);
      expect(row("Adding 2 of 2")).toBeTruthy();
      await act(async () => { sent[1].done(pic("b")); });
      await press(row("Done"));
      await press(screen.getByRole("button", { name: "Put 1 change live" }));
      expect(app.updateEvent.mock.calls[0][1]).toMatchObject({ coverPhoto: pic("e1"), gallery: [pic("a"), pic("b")] });
    });
    it("Back and Close say so once and stay; a second press leaves without them", async () => {
      await add("a");
      await back();
      expect(row("Adding it")).toBeTruthy();
      expect(app.toast).toHaveBeenLastCalledWith("Still adding your photos. Close again to leave them out.", "gold");
      await press(row("Close"));
      expect(screen.queryByRole("button", { name: "Adding it" })).toBeNull();
      await act(async () => { sent[0].done(pic("a")); });
      expect(screen.queryByRole("button", { name: /Put \d+ change/ })).toBeNull();
    });
    it("one that fails takes no other with it, and one taken out meanwhile stays out", async () => {
      await add("a", "b");
      await act(async () => { sent[0].fail(); });
      await press(row("Remove photo 1"));
      await act(async () => { sent[1].done(pic("b")); });
      expect(app.toast).toHaveBeenLastCalledWith("That photo did not upload. Please try again.", "red");
      await press(row("Done"));
      await press(screen.getByRole("button", { name: "Put 1 change live" }));
      expect(app.updateEvent.mock.calls[0][1]).toMatchObject({ coverPhoto: pic("b"), gallery: [] });
    });
  });
  it("opening hours are set day by day, and a place's page gets them as the text it always had", async () => {
    const set = vi.fn();
    await show(el(w.Studio.HoursEdit, { f: { openHours: "" }, set }));
    await press(screen.getByRole("switch", { name: /Mon/ }));
    const times = () => [...document.querySelectorAll<HTMLInputElement>("input[type='time']")];
    fireEvent.change(times()[0], { target: { value: "08:00" } });
    fireEvent.change(times()[1], { target: { value: "17:00" } });
    expect(set.mock.lastCall![0].openHours).toMatch(/Mon.*08:00.*17:00/);
  });
  it("the Contributor's own page saves every field together, so changing one clears none", async () => {
    app.createPreset = { part: "words", view: "page" };
    await editor({ kind: "contributor", editing: owner });
    fireEvent.change(within(top()).getByRole("textbox", { name: "About Hope Centre" }), { target: { value: "We serve Hatfield and Sunnyside." } });
    await press(row("See what changed and put it live"));
    await press(row("Put it live"));
    expect(app.updateContributorProfile.mock.calls[0][0]).toMatchObject({ bio: "We serve Hatfield and Sunnyside.", website: "hope.example.org", contactEmail: "hi@hope.example.org", gallery: [pic("g1")], socials: { instagram: "hope" } });
  });
});

describe("from one page to another in the editor", () => {
  it("offers their own page, their places and what is coming up, and opens the one pressed in the same look", async () => {
    await editor({ kind: "event", editing: app.ownEvents[0] });
    const which = within(screen.getByRole("group", { name: "Which page to look at" })).getAllByRole("button");
    expect(which.map((b) => b.textContent)).toEqual(["My page", "Hope Hall", "Open evening"]);
    expect(which[2].getAttribute("aria-pressed")).toBe("true");
    await press(q("[data-choice='page']")!);
    await press(which[1]);
    expect(app.openCreate).toHaveBeenCalledWith("place", expect.objectContaining({ id: "p1" }), { view: "page" });
  });
  it("asks first when there are changes that are not live, and then goes where they were going", async () => {
    await editor({ kind: "event", editing: app.ownEvents[0] });
    await press(q("[data-part='name']"));
    fireEvent.change(within(top()).getByRole("textbox", { name: "What is it called?" }), { target: { value: "Hope House" } });
    await press(row("Done"));
    await press(screen.getByRole("button", { name: "Hope Hall" }));
    expect(app.openCreate).not.toHaveBeenCalled();
    await press(row("Leave them out"));
    expect(app.openCreate).toHaveBeenCalledWith("place", expect.objectContaining({ id: "p1" }), { view: "pull" });
    expect(app.closeCreate).not.toHaveBeenCalled();
  });
  it("however many are looked at, one Back leaves them all and focus is where it started", async () => {
    const Flow = () => {
      const [at, setAt] = React.useState<Any | null>(null);
      Object.assign(app, { openCreate: (kind: string, editing: Any) => setAt({ kind, editing }), closeCreate: () => setAt(null) });
      return el("div", null, el("button", { onClick: () => setAt({ kind: "event", editing: app.ownEvents[0] }) }, "See and change"), at ? el(w.CreateFlow, at) : null);
    };
    await show(el(Flow));
    const opener = screen.getByRole("button", { name: "See and change" });
    opener.focus();
    await press(opener);
    const go = async (chip: HTMLElement) => { chip.focus(); await press(chip); };
    await go(within(screen.getByRole("group", { name: "Which page to look at" })).getByRole("button", { name: "Hope Hall" }));
    expect(q("[data-studio]")).toBeNull();
    const whose = () => [...document.querySelectorAll<HTMLElement>("[data-whose]")];
    for (const at of [0, 1]) await go(whose()[at]);           // their main page, and back to the place
    expect(whose()[1].getAttribute("aria-pressed")).toBe("true");
    expect(guards).toHaveLength(1);
    await back();
    expect(q("[role='dialog']")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
  it("is not offered while something new is being made", async () => {
    app.createPreset = { draft: { id: "d1", form: { title: "Garden day", date: day(at(10)), time: "09:00", location: "Hope Hall", lat: -25.75, lng: 28.23, category: "worship" } } };
    await editor({ kind: "event" });
    expect(screen.queryByRole("group", { name: "Which page to look at" })).toBeNull();
  });
});

// One sentence, then a question for what it left out (create.tsx; founder, 2026-12-29). What a sentence says is read in wizardLib.test.ts.
const say = (text: string) => fireEvent.change(within(top()).getByRole("textbox", { name: "Say it in one sentence" }), { target: { value: text } });
const onward = async (to: string) => { for (let i = 0; i < 9 && top().getAttribute("data-step") !== to; i += 1) await press(row("Next")); expect(top().getAttribute("data-step")).toBe(to); };
const kindOf = async () => { await onward("find"); await press(q("[data-kind]", top())); };
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const inTen = `${at(10).getDate()} ${MONTH[at(10).getMonth()]}`;
const GARDEN = `Garden day ${inTen} 9am at Hope Hall`;

describe("a new event", () => {
  it("asks only for what the sentence left out, says what is still missing, and never sends without it", async () => {
    await editor({ kind: "event" });
    expect(row("Next")).toHaveProperty("disabled", true);
    app.ownEvents = [];
    say("Garden day");
    await onward("when");
    await onward("ready");
    expect([...top().querySelectorAll("[role='group'][aria-label='Still needed'] button")].map((b) => b.textContent)).toEqual(["A day", "A start time", "What kind it is"]);
    expect(row("Put it on the map now")).toHaveProperty("disabled", true);
    await press(row("A day"));
    expect(top().getAttribute("data-step")).toBe("when");
  });
  it("reads the day, the time and the place out of it, and sends the whole form", async () => {
    await editor({ kind: "event" });
    say(GARDEN);
    expect(q("[data-got='time']", top())!.textContent).toBe("09:00");
    await press(row("Next"));
    expect(top().getAttribute("data-step")).toBe("photo");
    await kindOf();
    await onward("ready");
    expect(top().textContent).toContain("Your followers are told about it once.");
    await press(row("Put it on the map now"));
    expect(app.createEvent.mock.calls[0][0]).toMatchObject({ title: "Garden day", date: day(at(10)), time: "09:00", placeId: "p1", location: "Hope Hall", lat: -25.75, launchBroadcast: "" });
    await act(async () => { app.createEvent.mock.calls[0][1](true, { id: "e9" }); });
    expect(top().textContent).toContain("It is on the map");
  });
  it("what was set by hand stays, whatever the sentence says afterwards", async () => {
    await editor({ kind: "event" });
    say("Garden day");
    await onward("when");
    fireEvent.change(top().querySelector("input[type='time']")!, { target: { value: "10:30" } });
    await back();
    say(GARDEN);
    expect(q("[data-got='time']", top())!.textContent).toBe("10:30");
    expect(q("[data-got='day']", top())).not.toBeNull();
  });
  it("copies one they have had without its day, and repeats it on the days it says", async () => {
    await editor({ kind: "event" });
    await press(q("[data-copy='e2']"));
    expect(within(top()).getByRole("textbox", { name: "Say it in one sentence" })).toHaveProperty("value", "Harvest supper");
    await onward("when");
    expect(top().querySelector<HTMLInputElement>("input[type='date']")!.value).toBe("");
    fireEvent.change(top().querySelector("input[type='date']")!, { target: { value: day(at(10)) } });
    await press(q("[data-choice='week']", top()));
    fireEvent.change(top().querySelector("select")!, { target: { value: "3" } });
    await onward("ready");
    await press(row("Put it on the map now"));
    expect(w.CCStudio.datesOf(app.createEvent.mock.calls[0][0])).toEqual([day(at(17)), day(at(24))]);
  });
  it("is kept as a draft on the server for its owner, and offered to nobody else", async () => {
    await editor({ kind: "event" });
    say(GARDEN);
    await onward("ready");
    await press(row("Keep it as a draft"));
    expect(fetched.find((f) => f.method === "POST")).toMatchObject({ url: "/api/contributor/hope-centre/drafts", body: { draft_type: "event", title: "Garden day", body: { title: "Garden day" } } });
    cleanup();
    app.listingRole = "editor";
    await editor({ kind: "event" });
    say(GARDEN);
    await onward("ready");
    expect(within(top()).queryByRole("button", { name: "Keep it as a draft" })).toBeNull();
  });
  it("planned with another host: they are asked once it is up, and it says so", async () => {
    w.CCCohosts.invite = vi.fn(async () => ({ ok: true }));
    app.createPreset = { cohost: { id: C2, name: "Friends of Hope" } };
    await editor({ kind: "event" });
    say(GARDEN);
    await kindOf();
    await onward("ready");
    expect(top().textContent).toContain("Friends of Hope is asked to host it with you.");
    await press(row("Put it on the map now"));
    expect(w.CCCohosts.invite).not.toHaveBeenCalled();
    await act(async () => { app.createEvent.mock.calls[0][1](true, { id: "e9" }); });
    expect(w.CCCohosts.invite).toHaveBeenCalledWith(undefined, "e9", C2);
    expect(app.toast).toHaveBeenCalledWith("We asked Friends of Hope to host it with you.", "gold");
  });
  it("the first update goes up with it, once it says something", async () => {
    await editor({ kind: "event" });
    say(GARDEN);
    await kindOf();
    await onward("ready");
    await press(within(top()).getByRole("switch", { name: /^Post the first update/ }));
    expect(row("Put it on the map now")).toHaveProperty("disabled", true);
    fireEvent.change(within(top()).getByRole("textbox", { name: "Your first update" }), { target: { value: "Who is coming?" } });
    await press(row("Put it on the map now"));
    expect(app.createEvent.mock.calls[0][0]).toMatchObject({ launchBroadcast: "Who is coming?" });
  });
  it("a draft waits in the portal and goes on where it stopped", async () => {
    drafts = [{ id: "d1", draft_type: "event", title: "Garden day", updated_at: at(0).toISOString(), body: { title: "Garden day", date: "", time: "", bring: ["Gloves"], nonsense: 1 } }];
    await portal("page");
    await press(q("[data-section='events'] [data-choice='drafts']"));
    await press(q("[data-draft-row='d1']"));
    await press(row("Keep going"));
    const preset = app.openCreate.mock.calls[0][2];
    expect(preset.draft.form).toMatchObject({ title: "Garden day", bring: ["Gloves"] });
    expect(preset.draft.form).not.toHaveProperty("nonsense");
  });
});

describe("a new place", () => {
  it("leads a stall on the move and a page with no address to where they belong", async () => {
    await editor({ kind: "place" });
    await press(row(/^We move around/));
    expect(app.go).toHaveBeenCalledWith("dashboard", { tab: "catch-us-here" });
  });
  it("its hours and its address are read too, and its pin is always looked at", async () => {
    await editor({ kind: "place" });
    say("Our tea garden at 12 Burnett Street, open weekdays 8 to 4");
    await press(row("Next"));
    expect(top().getAttribute("data-step")).toBe("where");
    await press(q("[data-testid='pin']", top()));
    await onward("ready");
    await press(row("Put it on the map now"));
    expect(app.createPlace.mock.calls[0][0]).toMatchObject({ name: "Tea garden", lat: -25.7, openHours: expect.stringContaining("08:00") });
  });
  it("can be told about on their own page, in their own words, once it is up", async () => {
    app.createPreset = { copy: place };
    await editor({ kind: "place" });
    await onward("ready");
    await press(within(top()).getByRole("switch", { name: /^Post about it on your page/ }));
    expect(row("Put it on the map now")).toHaveProperty("disabled", true);
    fireEvent.change(within(top()).getByRole("textbox"), { target: { value: "Our doors are open." } });
    await press(row("Put it on the map now"));
    expect(app.createNewsPost).not.toHaveBeenCalled();
    await act(async () => { app.createPlace.mock.calls[0][1](true, { id: "p9" }); });
    expect(app.createNewsPost).toHaveBeenCalledWith({ title: "Hope Hall", body: "Our doors are open." });
  });
});

describe("Back, one step at a time (founder, 2026-12-24)", () => {
  const field = (name: string) => within(top()).getByRole("textbox", { name });
  it("closes the pull-ups of the portal one by one", async () => {
    await portal("page");
    await press(q("[data-section='places'] [data-manage-card='p1']"));
    await press(row(/^Numbers for this place/));
    expect(document.querySelectorAll("[role='dialog']")).toHaveLength(2);
    await back();
    expect(titles()).toContain("Details");
    await back();
    expect(q("[role='dialog']")).toBeNull();
    expect(guards).toHaveLength(0);
  });
  it("the arrow at the top leads to the screen before, and every section pressed is a step", async () => {
    await portal();
    await press(q("[data-mv2='cp-back']"));
    expect(app.goBack).toHaveBeenCalled();
    await press(screen.getByRole("tab", { name: /Social/ }));
    expect(app.go).toHaveBeenCalledWith("dashboard", { tab: "social" }, { replace: false, keepScroll: true });
  });
  it("a pull-up opened by a press from elsewhere is a step over its section; one opened by its address is not", async () => {
    await portal("preferences", { byPress: () => true });
    expect(app.go).toHaveBeenCalledWith("dashboard", { tab: "page" }, { replace: true, keepScroll: true });
    expect(guards).toHaveLength(1);
    cleanup();
    await portal("preferences", { byPress: () => false });
    expect(q("[role='dialog']")).not.toBeNull();
    expect(guards).toHaveLength(0);
  });
  it("the editor keeps what was typed in a part, and asks before it closes, as often as Back is pressed", async () => {
    await editor({ kind: "event", editing: app.ownEvents[0] });
    await press(q("[data-part='name']"));
    fireEvent.change(field("What is it called?"), { target: { value: "Hope House" } });
    await back();
    expect(q("[data-mv2='studio-stage']")!.textContent).toContain("Hope House");
    for (let i = 0; i < 2; i += 1) {
      await back();
      expect(within(top()).getByRole("heading").textContent).toBe("Your changes are not live yet");
      await back();
      expect(q("[data-studio]")).not.toBeNull();
      expect(screen.queryByText("Your changes are not live yet")).toBeNull();
    }
    expect(app.closeCreate).not.toHaveBeenCalled();
    await press(screen.getByRole("button", { name: "Undo" }));
    await back();
    expect(app.closeCreate).toHaveBeenCalledTimes(1);
  });
  it("a new event walks back one question at a time, and asks before it is given up", async () => {
    app.listingRole = "editor";           // an editor has no drafts, so nothing may go without a question
    await editor({ kind: "event" });
    say(GARDEN);
    await onward("ready");
    for (const step of ["extras", "find", "words", "photo", "say"]) { await back(); expect(top().getAttribute("data-step")).toBe(step); }
    expect(field("Say it in one sentence")).toHaveProperty("value", GARDEN);
    await back();
    expect(top().textContent).toContain("This is not on the map yet");
    await back();
    expect(top().getAttribute("data-step")).toBe("say");
    expect(app.closeCreate).not.toHaveBeenCalled();
    await back();
    await press(row("Leave without keeping it"));
    expect(app.closeCreate).toHaveBeenCalledTimes(1);
  });
  it("with nothing typed there is nothing to ask", async () => {
    await editor({ kind: "event" });
    await back();
    expect(app.closeCreate).toHaveBeenCalledTimes(1);
  });
  it("the owner's becomes a draft instead of a question", async () => {
    app.createPreset = { copy: app.ownEvents[0] };
    await editor({ kind: "event" });
    say("Open evening two");
    await back();
    expect(fetched.find((f) => f.method === "POST")).toMatchObject({ body: { title: "Open evening two" } });
    expect(app.closeCreate).toHaveBeenCalledTimes(1);
  });
  it("an update that was not posted is still there when its form is opened again", async () => {
    await portal("events");
    await press(q("[data-manage-card='e1']", top()));
    await press(row(/^Post an update/));
    fireEvent.change(field("Your update"), { target: { value: "Bring a chair." } });
    await back();
    await press(row(/^Post an update/));
    expect(field("Your update")).toHaveProperty("value", "Bring a chair.");
    await press(row("Post update"));
    expect(field("Your update")).toHaveProperty("value", "");
  });
});

describe("once migration 227 is live", () => {
  const CHOICES = [
    { kind: "event", part: "cost", key: "free", label: "Free", sort: 1 }, { kind: "event", part: "cost", key: "paid", label: "Costs money", sort: 2 },
    { kind: "event", part: "know", key: "parking", label: "Parking", sort: 1 }, { kind: "place", part: "know", key: "wifi", label: "Wi-Fi", sort: 1 },
  ];
  let wrote: { table: string; row: Any }[];
  beforeEach(() => {
    wrote = [];
    const tables: Record<string, Any[]> = {
      listing_detail_options: CHOICES,
      display_groups: [{ surface: "event", part: "section", most: null }, { surface: "event", part: "button", most: 2 }],
      display_options: [{ surface: "event", part: "section", key: "gallery", sort: 1, is_default: true }, { surface: "event", part: "section", key: "events", sort: 2, is_default: false }, { surface: "event", part: "button", key: "website", sort: 1, is_default: true }],
      contributor_display: [{ surface: "event", part: "section", keys: ["gallery", "events"], titles: {} }],
    };
    w.CC_SUPABASE = {
      from: (table: string) => {
        const chain: Any = { then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: tables[table] || [], error: null }).then(ok), upsert: async (row: Any) => { wrote.push({ table, row }); return { error: null }; }, maybeSingle: async () => ({ data: null, error: null }) };
        for (const m of ["select", "eq", "in", "order", "limit", "gt", "gte", "is", "neq", "not", "or", "lte", "lt"]) chain[m] = () => chain;
        return chain;
      },
      channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel: () => {},
    };
    w.CCDetails.forget();
  });
  afterEach(() => { w.CC_SUPABASE = undefined; w.CCDetails.forget(); });

  it("an event says what it costs, what is good to know and how many can come, on the page as it is changed", async () => {
    await editor({ kind: "event", editing: app.ownEvents[0] });
    await press(q("[data-part='cost']"));
    await press(row("Costs money"));
    fireEvent.change(within(top()).getByRole("textbox", { name: "How much, in a few words" }), { target: { value: "R50 at the door" } });
    fireEvent.change(within(top()).getByRole("textbox", { name: "Page to book on" }), { target: { value: "tickets.example/one" } });
    await press(row("Done"));
    await press(q("[data-part='know']"));
    await press(q("[role='switch']", top()) || row("Parking"));
    await press(row("Done"));
    await press(q("[data-part='guests']"));
    fireEvent.change(within(top()).getByRole("spinbutton", { name: "How many people can come?" }), { target: { value: "40" } });
    await press(row("Done"));
    const stage = q("[data-mv2='studio-stage']")!;
    expect(q("[data-fact='cost']", stage)!.textContent).toContain("R50 at the door");
    expect(q("[data-fact='know']", stage)!.textContent).toContain("Parking");
    await press(q("[data-choice='page']"));
    expect(q("[data-fact='room']", stage)!.textContent).toContain("Room for 40 people");
    expect(q("[data-fact='cost'] a", stage)!.getAttribute("href")).toBe("https://tickets.example/one");
    await press(screen.getByRole("button", { name: "Put 3 changes live" }));
    expect(app.updateEvent.mock.calls[0][1]).toMatchObject({ maxGuests: "40", details: { cost: "paid", costWords: "R50 at the door", booking: "tickets.example/one", know: ["parking"] } });
  });
  it("a row takes the Contributor's own words, kept with what shows, and the usual words come back when it is emptied", async () => {
    await editor({ kind: "event", editing: app.ownEvents[0] });
    await press(q("[data-part='rows']"));
    const box = within(top()).getByRole("textbox", { name: "Events" });
    expect(box.getAttribute("placeholder")).toBe("More from them");
    fireEvent.change(box, { target: { value: "  Our   suppers " } });
    await act(async () => { fireEvent.blur(box); });
    expect(wrote).toEqual([{ table: "contributor_display", row: { contributor_id: C1, surface: "event", part: "section", keys: ["gallery", "events"], titles: { events: "Our suppers" } } }]);
    fireEvent.change(within(top()).getByRole("textbox", { name: "Events" }), { target: { value: "" } });
    await act(async () => { fireEvent.blur(within(top()).getByRole("textbox", { name: "Events" })); });
    expect(wrote[1].row.titles).toEqual({});
  });
  it("before it is live, none of it is offered", async () => {
    w.CC_SUPABASE = undefined;
    w.CCDetails.forget();
    await editor({ kind: "event", editing: app.ownEvents[0] });
    for (const p of ["cost", "know"]) expect(q(`[data-part='${p}']`)).toBeNull();
    await press(q("[data-part='guests']"));
    expect(within(top()).queryByRole("spinbutton")).toBeNull();
  });
});
