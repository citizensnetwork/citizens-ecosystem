/**
 * The Details list (`details.tsx`, `details-lines.tsx`, `details-data.tsx`), drawn with the real pages of Connect beside it. Founder,
 * 2026-12-29: "a check list and responsive object"; "anything seen actually works": every answer is on the listing at once, one button
 * puts it live, and what did not save is never said to be saved.
 */
import React from "react";
import ReactDOM from "react-dom";
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent, act, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserJs } from "./support/browserJs";
import { TABLES } from "./support/tagBook";
import { HOLIDAYS, LINES } from "./support/lineBook";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const w = window as unknown as Any;
const load = (file: string) =>
  new Function("window", "React", "ReactDOM", "document", browserJs(readFileSync(join(process.cwd(), "src/frontend/app", file), "utf8")))(window, React, ReactDOM, document);
const el = React.createElement;

const ORG = "11111111-1111-4111-8111-111111111111";
const ME = "33333333-3333-4333-8333-333333333333";
const PLACE = "22222222-2222-4222-8222-222222222222";
const owner = { id: ORG, slug: "corner", name: "Corner Group", kind: "business", category: "hospitality-cafes", bio: "", contactEmail: "", website: "corner.example.org", location: "Hatfield, Pretoria", coverPhotos: [], gallery: [], socials: { whatsapp: "082 555 0199" }, profilePhoto: "" };
const cafe = { id: PLACE, name: "Corner Oven", category: "hospitality-cafes", organizerId: ORG, description: "Bread.", address: "12 Church Street, Arcadia", phone: "", website: "", openHours: "", lat: -25.75, lng: 28.23, coverPhoto: "", gallery: [], socials: {}, status: "published", createdAt: "2026-12-01T08:00:00Z" };

let app: Any;
let db: Any;                    // table -> rows
let asked: { table: string; how: string; body?: Any }[];
let fail: Set<string>;          // "insert listing_about"
let sent: { url: string; method: string; body: Any }[];
let missing = false;            // migration 236 is not there
let noEnds = false;             // migration 238 is not there
let held: Promise<unknown> = Promise.resolve();   // what every answer waits for
let guards: { back: () => unknown }[] = [];
const goBack = async () => { await act(async () => { const g = guards.pop(); if (g && g.back() === "stay") guards.push(g); }); };
const NEW = ["listing_line_kinds", "listing_line_choices", "listing_rechecks", "public_holidays", "listing_lines", "place_closed_days", "listing_checklists"];

/** As much of the client as these screens use: a chain that ends in the rows of its table. */
function client() {
  const from = (table: string) => {
    let how = "select"; let body: Any | undefined; let one = false; let cols = "";
    const answer = () => {
      if (how !== "select") asked.push({ table, how, body });
      if (missing && NEW.includes(table)) return { data: null, error: { code: "PGRST205" } };
      if (fail.has(`${how} ${table}`)) return { data: null, error: { code: "42501" } };
      if (noEnds && table === "listing_line_kinds" && /\bends\b/.test(cols)) return { data: null, error: { code: "42703" } };
      const rows = noEnds && table === "listing_line_kinds" ? db[table].map((k: Any) => ({ ...k, ends: undefined })) : db[table] || [];
      return { data: one ? rows[0] || null : rows, error: null };
    };
    const chain: Any = new Proxy({}, { get: (_t, key: string) => {
      if (key === "then") return (ok: (x: unknown) => unknown, no: (e: unknown) => unknown) => held.then(answer).then(ok, no);
      return (arg: Any) => {
        if (["insert", "update", "upsert", "delete"].includes(key)) { how = key; body = arg; }
        if (key === "select") cols = String(arg);
        if (key === "maybeSingle" || key === "single") one = true;
        return chain;
      };
    } });
    return chain;
  };
  return { from, rpc: async (fn: string, body: Any) => { asked.push({ table: fn, how: "rpc", body }); return { data: fn === "listing_words" ? {} : null, error: fail.has("rpc " + fn) ? { code: "42501" } : null }; }, auth: {} };
}

beforeAll(() => {
  const ui = {
    safeUrl: (u: unknown) => (/^https:\/\//i.test(String(u || "").trim()) ? String(u).trim() : ""), logoFit: () => "contain", followerBucket: () => "", cx: (...a: unknown[]) => a.filter(Boolean).join(" "), inputCls: "",
    Avatar: () => null, SmartImage: () => null, Empty: ({ title }: Any) => el("p", null, title), SocialLinks: () => null, Button: ({ children, onClick }: Any) => el("button", { onClick }, children),
    Field: ({ children }: Any) => el("div", null, children), Input: (p: Any) => el("input", p), Textarea: (p: Any) => el("textarea", p), MediaPicker: () => null,
  };
  const Ctx = React.createContext<Any>({});
  Object.assign(w, {
    useBackGuard: (active: boolean, onBack: () => unknown) => {
      const latest = React.useRef(onBack);
      latest.current = onBack;
      React.useEffect(() => { if (!active) return undefined; const g = { back: () => latest.current() }; guards.push(g); return () => { guards = guards.filter((x) => x !== g); }; }, [active]);
    },
    Icon: ({ name }: { name: string }) => el("svg", { "data-icon": name }), UI: ui, scrollTo: () => {}, AppContext: Ctx, useApp: () => React.useContext(Ctx),
    EntityCardUtils: { fmtDate: (d: string) => d, profileTarget: ({ type, id }: Any) => ({ page: type, params: { id } }) },
    WORLD: { term: () => "Citizen", t: () => "Citizen" }, CCConvince: { eligibleEvent: () => false },
    ProfileParts: { Scroll: ({ children }: Any) => el("div", null, children), Loading: () => null },
    LocationPicker: ({ onChange }: Any) => el("button", { type: "button", "data-testid": "pin", onClick: () => onChange({ lat: -25.7, lng: 28.2, needsConfirm: false }) }, "pin"),
    CohostPanel: () => null, uploadImage: vi.fn(), ConnectChrome: { useArea: () => "", useWide: () => false, groupHex: () => "" }, ConnectExplore: { MapSnapshot: () => null }, MapV2Pins: { eventIcon: () => "" }, CrownMark: () => null,
  });
  [
    "kept-lib.tsx", "photo-lib.tsx", "routes.tsx", "map-v2-lib.tsx", "look.tsx", "cohost-lib.tsx", "moments-lib.tsx", "serving-areas-lib.tsx", "location-lib.tsx", "data.tsx", "lets-lib.tsx", "event-extras.tsx", "listing-details.tsx", "listing-lines.tsx",
    "portal-lib.tsx", "tags-lib.tsx", "studio-lib.tsx", "pop-ups-lib.tsx", "services-lib.tsx", "map-v2-strings.tsx", "map-v2-strings-later.tsx", "map-v2-time.tsx",
    "map-v2-qr.tsx", "map-v2-gallery.tsx", "map-v2-news.tsx", "map-v2-card.tsx", "map-v2-row.tsx", "series-lib.tsx", "map-v2-nearby.tsx", "map-v2-sheet.tsx", "map-v2-switch.tsx", "page-hero.tsx", "engagement.tsx", "report.tsx", "moments.tsx",
    "pop-ups.tsx", "listing-actions.tsx", "pull-up.tsx", "map-v2-explore.tsx", "me-photo.tsx", "about-sections.tsx", "contributor-profile.tsx", "contact-connect.tsx", "profiles.tsx", "listing-pages.tsx", "services.tsx",
    "explore-lib.tsx", "explore-kit.tsx", "explore-sheets.tsx", "explore-listing.tsx", "wheel.tsx", "portal-kit.tsx", "tool-frame.tsx", "tags.tsx", "studio.tsx", "wizard-lib.tsx", "create.tsx", "which-one.tsx",
    "details-lib.tsx", "details-read-lib.tsx", "details-data.tsx", "details-lines.tsx", "details.tsx",
  ].forEach(load);
});

beforeEach(() => {
  asked = []; sent = []; fail = new Set(); missing = false; noEnds = false; guards = []; held = Promise.resolve();
  db = {
    ...TABLES, ...LINES, public_holidays: HOLIDAYS, listing_tags: [], listing_about: [], specialised_services: [], offered_services: [], listing_lines: [], place_closed_days: [], listing_checklists: [],
    listing_detail_options: [["parking", "Parking"], ["wifi", "Wi-Fi"]].map(([key, label], sort) => ({ kind: "place", part: "know", key, label, sort })), listing_details: [],
    display_groups: [{ surface: "profile", part: "button", most: null }], display_options: ["message", "volunteer", "apply"].map((key, sort) => ({ surface: "profile", part: "button", key, sort, is_default: true })), contributor_display: [],
  };
  app = {
    nav: { page: "dashboard", params: {} }, activeContributor: owner, activeContributorId: ORG, listingRole: "owner", isContributor: true, role: "contributor", realUser: { id: ME }, user: { name: "Ann" },
    contributors: [owner], places: [cafe], events: [], ownEvents: [], ownPlaces: [cafe], newsPosts: [], conversations: [], volunteerApps: [], cityReach: [],
    connected: new Set(), considering: new Set(), followedOrgs: new Set(), followedPlaces: new Set(), savedContributors: new Set(), savedPlaces: new Set(), entityStatus: () => "ready",
    findEvent: () => null, findPlace: () => null, createPreset: null, byPress: () => false, feedsSettled: { events: true, places: true, contributors: true },
  };
  ["go", "goBack", "toast", "openCreate", "closeCreate", "shareLink", "startConversationWith", "trackImpression", "readClosedDays", "applyToVolunteer", "reloadFollows"].forEach((k) => { app[k] = vi.fn(); });
  app.updatePlace = vi.fn((_id: string, _form: Any, done: (ok: boolean) => void) => done(!fail.has("place")));
  app.updateContributorProfile = vi.fn((_form: Any, done: (ok: boolean) => void) => done(true));
  w.useKept.clear();
  w.CC_SUPABASE = client();
  [w.CCTags, w.CCDetails, w.CCDetailsList, w.ListingLines].forEach((x) => x.forget());
  w.authedFetch = vi.fn(async (url: string, init: RequestInit = {}) => {
    const body = init.body ? JSON.parse(String(init.body)) : null;
    if (/\/services/.test(url)) {
      sent.push({ url, method: init.method || "GET", body });
      if (fail.has("services")) return { ok: false, status: 409, json: async () => ({}) };
      if (init.method === "POST") db.specialised_services = db.specialised_services.concat({ id: "s" + body.service, service: body.service });
      else db.specialised_services = db.specialised_services.filter((x: Any) => !url.endsWith("id=" + x.id));
    }
    return { ok: true, status: 200, json: async () => ({ data: [] }) };
  });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: { profile: {}, counts: {}, display: null, social: null, moments: [] } }) })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const q = <E extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<E>(sel);
const closed = vi.fn();
async function open(props: Any = {}) {
  closed.mockClear();
  await act(async () => { render(el(w.AppContext.Provider, { value: app }, el(w.DetailsList.Screen, { type: "place", item: cafe, onClose: closed, ...props }))); });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
}
const press = async (x: Element | null | undefined) => { expect(x, "nothing to press").toBeTruthy(); await act(async () => { fireEvent.click(x as Element); await new Promise((r) => setTimeout(r, 0)); }); };
const type = async (x: Element | null, value: string) => { await act(async () => { fireEvent.change(x as Element, { target: { value } }); }); };
const line = (id: string) => q(`[data-line='${id}']`)!;
const head = (id: string) => q("[data-mv2='dt-head']", line(id));
const inLine = (id: string) => within(line(id));
const stage = () => q("[data-mv2='studio-stage']")!;
const live = () => q<HTMLButtonElement>("[data-mv2='dt-foot'] [data-live]")!;
const title = () => q("#dt-t")!.textContent;
const count = () => q("[data-mv2='dt-count'] [role='status']")!.textContent;
const said = () => q("[data-mv2='dt-told']")!.textContent;
const saves = () => asked.filter((x) => x.table === "save_listing_lines").map((x) => x.body);
const putLive = async () => { await press(live()); await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };

describe("the list and the listing answer each other", () => {
  it("says what is empty, and an empty spot on the listing opens its line", async () => {
    await open();
    expect(title()).toBe("All your details");
    expect(count()).toMatch(/^3 of \d+ complete$/);
    expect(q("[data-gap='hours']", stage())!.textContent).toBe("Opening hours");
    expect(live().disabled).toBe(true);
    await press(q("[data-gap='hours']", stage()));
    expect(line("hours").hasAttribute("data-open")).toBe(true);
    await goBack();
    expect(line("hours").hasAttribute("data-open")).toBe(false);
    expect(closed).not.toHaveBeenCalled();
  });
  it("hours are on the page as they are pressed, one Undo takes one step back, and a holiday closes the place that day", async () => {
    await open({ line: "hours" });
    await press(inLine("hours").getByRole("button", { name: "Mon to Fri" }));
    expect(stage().textContent).toContain("Mon-Fri 08:00-17:00");
    expect(q("[data-gap='hours']", stage())).toBeNull();
    expect(said()).toContain("open now");
    await press(inLine("hours").getByRole("button", { name: /New Year/ }));
    expect(q("[data-line='hours'] small")!.textContent).toBe("Mon-Fri 08:00-17:00, closed on 1 day");
    expect(live().textContent).toBe("Put 1 change live");
    await press(q("[data-undo]"));
    await press(q("[data-undo]"));
    expect(stage().textContent).not.toContain("Mon-Fri");
    expect(live().disabled).toBe(true);
  });
  it("a whole word typed is one step back", async () => {
    await open({ line: "contact" });
    const phone = () => inLine("contact").getByLabelText("Phone");
    await type(phone(), "0"); await type(phone(), "01"); await type(phone(), "012 555 0148");
    expect(q("[data-line='contact'] small")!.textContent).toBe("012 555 0148");
    await press(q("[data-undo]"));
    expect((phone() as HTMLInputElement).value).toBe("");
    expect(q("[data-undo]")).toBeNull();
  });
  it("seen as a visitor there are no empty spots", async () => {
    await open();
    await press(q("[aria-label='See it as a visitor']"));
    expect(stage().querySelectorAll("[data-gap]")).toHaveLength(0);
  });
  it("what its page already says is one press away for a place", async () => {
    await open({ line: "contact" });
    await press(q("[data-same]", line("contact")));
    expect(q("[data-line='contact'] small")!.textContent).toBe("WhatsApp");
    expect(q("[data-same]", line("contact"))).toBeNull();
  });
  it("another kind of place gets the lines of that kind", async () => {
    await open({ line: "kind" });
    expect(q("[data-line='x-menu']")).not.toBeNull();
    const church = () => q("[data-kind='churches-ministries']");
    if (!church()) for (const b of line("kind").querySelectorAll("[data-choice]")) { await press(b); if (church()) break; }
    await press(church());
    expect(q("[data-line='x-menu']")).toBeNull();
    expect(q("[data-line='x-services']")).not.toBeNull();
  });
});

describe("the card", () => {
  const card = () => q("[data-mv2='dt-list']")!;
  const lines = () => [...card().querySelectorAll<HTMLElement>("[data-line]")].map((x) => x.dataset.line);
  const chip = (which: string) => q(`[data-which='${which}']`)!;
  it("each switch counts what it shows, and pressed again the whole list is back", async () => {
    await open();
    const every = lines();
    const [, done, of] = /^(\d+) of (\d+) complete$/.exec(count()!)!.map(Number);
    expect(chip("full").textContent).toBe(`Complete ${done}`);
    expect(chip("empty").textContent).toBe(`Empty ${of - done}`);
    expect(q("[data-which='old']")).toBeNull();
    await press(chip("full"));
    expect(lines()).toHaveLength(done);
    await press(chip("empty"));
    expect(lines()).toHaveLength(of - done);
    expect(chip("full").getAttribute("aria-pressed")).toBe("false");
    await press(chip("empty"));
    expect(lines()).toEqual(every);
  });
  it("folds to a strip that says how far it is, with its buttons only while there is something to put live", async () => {
    await open();
    await press(q("[aria-label='Fold the list away']"));
    expect(card().hasAttribute("data-small")).toBe(true);
    expect([lines().length, q("[data-mv2='dt-nav']"), q("[data-mv2='dt-foot']")]).toEqual([0, null, null]);
    expect(count()).toMatch(/complete$/);
    // a press on the listing opens the list at that line
    await press(q("[data-gap='hours']", stage()));
    expect(card().hasAttribute("data-small")).toBe(false);
    await press(inLine("hours").getByRole("button", { name: "Mon to Fri" }));
    await press(q("[aria-label='Fold the list away']"));
    expect(live().textContent).toBe("Put 1 change live");
    await press(q("[data-undo]"));
    expect(q("[data-mv2='dt-foot']")).toBeNull();
  });
  it("goes all the way up, where Back brings it down again before it leaves", async () => {
    await open();
    await press(q("[aria-label='All your details, all the way up']"));
    expect(card().hasAttribute("data-full")).toBe(true);
    expect(q("[data-mv2='dt-stage']")!.hasAttribute("inert")).toBe(true);
    await goBack();
    expect(card().hasAttribute("data-full")).toBe(false);
    expect(closed).not.toHaveBeenCalled();
  });
});

// founder, 2026-12-30: "some orgs may have only 1 location, but could also have even up to 50. Design needs to be simple and obvious, but also scalable"
describe("whose list it is", () => {
  const whose = () => q("[data-mv2='wo-open']");
  const picker = () => within([...document.querySelectorAll<HTMLElement>("[role='dialog']")].pop()!);
  it("one line says it, also with fifty places; pressed, it opens their page and a list to search", async () => {
    app.ownPlaces = [cafe].concat(Array.from({ length: 49 }, (_, i) => ({ ...cafe, id: "p" + i, name: i ? "Branch " + i : cafe.name, address: "1 Main Road, Menlyn, Pretoria" })));
    await open();
    expect(document.querySelectorAll("[data-mv2='wo-open']")).toHaveLength(1);
    expect(whose()!.textContent).toBe("Corner Oven, Arcadia");      // another one is called the same
    await press(whose());
    expect(picker().getByRole("heading", { name: "Your main page" })).toBeTruthy();
    expect(document.querySelectorAll("[data-mv2='wo-list'] [data-which]")).toHaveLength(50);
    await type(picker().getByRole("searchbox", { name: "Find a place" }), "branch 48");
    await press(q("[data-which='p48']"));
    expect(app.openCreate).toHaveBeenCalledWith("place", expect.objectContaining({ id: "p48" }), { details: true });
  });
  it("goes to their page too, and asks first when something is not live yet", async () => {
    await open();
    await press(inLine("helps").getByRole("switch"));
    await press(whose());
    await press(picker().getByRole("button", { name: owner.name }));
    expect(app.openCreate).not.toHaveBeenCalled();
    await press(picker().getByRole("button", { name: "Leave them out" }));
    expect(app.openCreate).toHaveBeenCalledWith("contributor", expect.objectContaining({ id: ORG }), { details: true });
  });
  it("without a place there is nothing to choose", async () => {
    app.ownPlaces = [];
    await open({ type: "contributor", item: owner });
    expect(whose()).toBeNull();
  });
});

describe("what is on every week", () => {
  const radio = { type: "contributor", item: { ...owner, category: "media-broadcasting" } };
  beforeEach(() => { app.activeContributor = radio.item; });
  const day = (name: string) => inLine("x-shows").getByRole("button", { name: new RegExp("^" + name + "[a-z]*day$") });
  it("a show is on several days, from one time to another, and is saved as a row for each day", async () => {
    await open({ ...radio, line: "x-shows" });
    await press(inLine("x-shows").getByRole("button", { name: "Add one" }));
    await type(inLine("x-shows").getByLabelText("What it\u2019s called"), "Morning Drive");
    // on no day it would be lost: it is asked about first
    await putLive();
    expect(app.toast).toHaveBeenCalledWith("Which days is Morning Drive on?", "gold");
    expect(saves()).toHaveLength(0);
    await press(day("Mon")); await press(day("Wed"));
    expect([day("Mon"), day("Tue"), day("Wed")].map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "true"]);
    await type(inLine("x-shows").getByLabelText("Starts at"), "06:00");
    await type(inLine("x-shows").getByLabelText("Ends at"), "09:00");
    expect(q("[data-line-of='shows']", stage())!.textContent).toContain("Morning DriveMon and Wed, 06:00 to 09:00");
    // the next one starts where this one ends, on the same days, and this one folds up to a line
    await press(inLine("x-shows").getByRole("button", { name: "Add another" }));
    expect((inLine("x-shows").getByLabelText("Starts at") as HTMLInputElement).value).toBe("09:00");
    expect(inLine("x-shows").getByRole("button", { name: /^Morning Drive/ }).textContent).toBe("Morning DriveMon and Wed, 06:00 to 09:00");
    await putLive();
    expect(saves()[0]!._lines).toEqual({ shows: { times: [{ n: "Morning Drive", d: 0, t: "06:00", e: "09:00" }, { n: "Morning Drive", d: 2, t: "06:00", e: "09:00" }] } });
  });
  it("what was saved before opens as it was, and before migration 238 no end is asked for", async () => {
    noEnds = true;
    db.listing_lines = [{ line: "shows", words: "", picks: [], times: [{ n: "Morning Drive", d: 0, t: "09:00" }] }];
    await open({ ...radio, line: "x-shows" });
    expect(day("Mon").getAttribute("aria-pressed")).toBe("true");
    expect(inLine("x-shows").queryByLabelText("Ends at")).toBeNull();
    await press(day("Tue"));
    await putLive();
    expect(saves()[0]!._lines).toEqual({ shows: { times: [{ n: "Morning Drive", d: 0, t: "09:00" }, { n: "Morning Drive", d: 1, t: "09:00" }] } });
  });
});

describe("putting it live", () => {
  it("sends each part the way it goes, and only what changed", async () => {
    db.specialised_services = [{ id: "s1", service: "Old" }];
    await open({ line: "x-menu" });
    await type(inLine("x-menu").getByRole("textbox"), "corner.example.org/menu");
    expect(q("a[data-line-of='menu']", stage())!.getAttribute("href")).toBe("https://corner.example.org/menu");
    await press(head("offers"));
    await press(inLine("offers").getByRole("button", { name: "Old" }));
    await press(inLine("offers").getByRole("button", { name: "Cakes to order" }));
    await press(head("story"));
    await type(line("story").querySelector("textarea"), "We began in 2011.");
    await putLive();
    expect(app.updatePlace).not.toHaveBeenCalled();
    expect(sent.map((x) => [x.method, x.body])).toEqual([["DELETE", null], ["POST", { service: "Cakes to order" }]]);
    expect(asked.find((x) => x.table === "listing_about")).toMatchObject({ how: "insert", body: { contributor_id: ORG, place_id: PLACE, history: "We began in 2011." } });
    expect(saves()).toEqual([{ _place: PLACE, _contributor: null, _lines: { menu: { words: "https://corner.example.org/menu" } }, _closed: null, _skipped: null, _checked: ["x-menu", "offers", "story"] }]);
    // three at once: what it made, in numbers
    expect(q("[data-mv2='dt-made']")!.textContent).toContain("things answered");
    await goBack();
    expect(live().textContent).toBe("Everything here is live");
    expect(app.readClosedDays).toHaveBeenCalled();
  });
  it("what did not save is still a change, and says so", async () => {
    fail.add("place");
    await open({ line: "contact" });
    await type(inLine("contact").getByLabelText("Phone"), "012 555 0148");
    await press(head("x-seating"));
    await press(inLine("x-seating").getByRole("button", { name: "Stoep" }));
    await putLive();
    expect(app.toast).toHaveBeenCalledWith("Part of it did not save. What is left is still here.", "red");
    expect(live().textContent).toBe("Put 1 change live");
    expect(line("contact").hasAttribute("data-changed")).toBe(true);
    expect(line("x-seating").hasAttribute("data-changed")).toBe(false);
    expect(saves()[0]).toMatchObject({ _lines: { seating: { picks: ["Stoep"] } }, _checked: ["x-seating"] });
  });
  it("a link that is none stops it, and opens its line", async () => {
    await open({ line: "x-menu" });
    await type(inLine("x-menu").getByRole("textbox"), "our menu");
    await press(head("hours"));
    await putLive();
    expect(saves()).toHaveLength(0);
    expect(line("x-menu").hasAttribute("data-open")).toBe(true);
  });
  it("leaving with changes asks first; Back takes the question away", async () => {
    await open();
    await press(head("helps"));
    expect(said()).toContain("Volunteer");
    await goBack();
    expect(document.body.textContent).toContain("Your changes are not live yet");
    expect(closed).not.toHaveBeenCalled();
    await goBack();
    expect(document.body.textContent).not.toContain("Your changes are not live yet");
    await press(q("[data-mv2='dt-top'] [aria-label='Close']"));
    await press(Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Leave them out"));
    expect(closed).toHaveBeenCalledTimes(1);
  });
});

describe("what is asked again, and what is not", () => {
  it("an answer nobody looked at for half a year asks once, with its month", async () => {
    db.listing_checklists = [{ skipped: ["book"], checked: { contact: "2026-02-10" } }];
    await open({ item: { ...cafe, phone: "012 555 0148" } });
    app.ownPlaces = [];
    expect(q("[data-line='contact'] small")!.textContent).toBe("From February 2026. Still right?");
    expect(q("[data-line='book'] small")!.textContent).toBe("Not for us");
    await press(head("contact"));
    await press(q("[data-right]", line("contact")));
    expect(line("contact").hasAttribute("data-old")).toBe(false);
    await putLive();
    expect(saves()).toEqual([expect.objectContaining({ _lines: null, _checked: ["contact"] })]);
  });
  it("'Not for us' takes a line out of the count", async () => {
    await open({ line: "x-menu" });
    const of = () => Number(/of (\d+)/.exec(count() || "")![1]);
    const before = of();
    await press(inLine("x-menu").getByRole("button", { name: "Not for us" }));
    expect(of()).toBe(before - 1);
    expect(q("[data-gap='x-menu']", stage())).toBeNull();
    await putLive();
    expect(saves()[0]).toMatchObject({ _skipped: ["x-menu"], _checked: null });
  });
});

describe("paste it once", () => {
  it("fills what the text says, keeps it off the page people see until it is put live, and one Undo takes it all back", async () => {
    await open();
    await press(q("[data-paste]"));
    await type(q("[data-mv2='dt-paste'] textarea"), "Open Tuesday to Saturday 7am to 3pm. Call 012 555 0148. Parking. We bake sourdough.");
    await press(Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Sort it into the list"));
    expect(said()).toMatch(/Filled \d+\. Check them/);
    expect(stage().textContent).toContain("Tue-Sat 07:00-15:00");
    for (const l of ["hours", "contact", "know", "offers"]) expect(line(l).hasAttribute("data-changed"), l).toBe(true);
    expect(sent).toHaveLength(0);
    expect(app.updatePlace).not.toHaveBeenCalled();
    await press(q("[data-undo]"));
    expect(live().disabled).toBe(true);
  });
});

describe("an organisation", () => {
  const org = { type: "contributor", item: owner };
  it("a service is one press, stands on its page when its owner says so, and is saved as theirs", async () => {
    await open({ ...org, line: "offers" });
    const first = line("offers").querySelector<HTMLElement>("[data-mv2='wz-chips'] [data-word]")!;
    const name = first.textContent!;
    await press(first);
    expect(q("[data-section='services']", stage())!.textContent).toContain(name);
    await press(inLine("offers").getByRole("switch", { name: "On your page" }));
    expect(q("[data-section='services']", stage())).toBeNull();
    await putLive();
    expect(asked.find((x) => x.table === "offered_services")).toMatchObject({ how: "insert", body: { provider_id: ME, headline: name, status: "live", contributor_id: null } });
  });
  it("who may help and who may join are switches, saved as the buttons of the page", async () => {
    await open(org);
    expect(head("team")!.getAttribute("aria-checked")).toBe("true");
    await press(head("team"));
    await press(head("collab"));
    await putLive();
    expect(asked.find((x) => x.table === "contributor_display")).toMatchObject({ how: "upsert", body: { surface: "profile", part: "button", keys: ["message", "volunteer"] } });
    expect(app.updateContributorProfile.mock.calls[0][0]).toMatchObject({ openToCollaborate: true });
  });
  it("an editor has no services of the owner's in front of them", async () => {
    app.listingRole = "editor";
    await open(org);
    expect(q("[data-line='offers']")).toBeNull();
    expect(q("[data-line='kind']")).not.toBeNull();
  });
});

describe("while it goes live", () => {
  it("nothing on the list can be changed until it is there", async () => {
    let done: (ok: boolean) => void = () => {};
    app.updatePlace = vi.fn((_id: string, _form: Any, ok: (v: boolean) => void) => { done = ok; });
    await open({ line: "contact" });
    await type(inLine("contact").getByLabelText("Phone"), "012 555 0148");
    await putLive();
    expect(q("[data-mv2='dt-list']")!.hasAttribute("inert")).toBe(true);
    await act(async () => { done(true); await new Promise((r) => setTimeout(r, 20)); });
    expect(q("[data-mv2='dt-list']")!.hasAttribute("inert")).toBe(false);
    expect(live().textContent).toBe("Everything here is live");
  });
});

describe("before migration 236 is live", () => {
  it("the lines everybody has work, and nothing of the new ones is shown or sent", async () => {
    missing = true;
    await open({ line: "contact" });
    expect(document.querySelectorAll("[data-line^='x-']")).toHaveLength(0);
    expect(document.body.textContent).not.toContain("Not for us");
    await type(inLine("contact").getByLabelText("Phone"), "012 555 0148");
    await putLive();
    expect(app.updatePlace).toHaveBeenCalledTimes(1);
    expect(saves()).toHaveLength(0);
    expect(live().textContent).toBe("Everything here is live");
  });
  it("opens for an organisation when the choices of its buttons are not there", async () => {
    missing = true;
    Object.assign(db, { display_groups: [], display_options: [] });
    await open({ type: "contributor", item: owner, line: "story" });
    expect(line("story").hasAttribute("data-open")).toBe(true);
    expect(q("[data-line='team']")).toBeNull();
  });
  it("until it is here the crown's wheel stands under the heading, with the X to leave", async () => {
    let letGo = () => {};
    held = new Promise<void>((done) => { letGo = done; });
    await open();
    const waiting = within(document.querySelector<HTMLElement>("[role='dialog']")!);
    expect(waiting.getByRole("heading", { name: "All your details" })).toBeTruthy();
    expect(waiting.getByRole("status", { name: "Opening" }).textContent).toBe("");
    expect(waiting.getByRole("button", { name: "Close" })).toBeTruthy();
    await act(async () => { letGo(); await new Promise((r) => setTimeout(r, 20)); });
    expect(line("hours")).toBeTruthy();
  });
  it("a list that could not be read says so and can be asked for again", async () => {
    fail.add("select listing_lines");
    await open();
    expect(document.body.textContent).toContain("This did not load. Check your connection.");
    fail.clear();
    await press(Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Try again"));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(line("hours")).toBeTruthy();
  });
});
