/**
 * An event's Updates (`src/frontend/app/event-updates.tsx`, migration 226), drawn with the real modules around it against a fake
 * server and database: who sees the strip, and that every button does what it says.
 */
import React from "react";
import ReactDOM from "react-dom";
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent, act, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { isMine } from "./support/loadFrontend";
import { join } from "node:path";
import { browserJs } from "./support/browserJs";

const w = window as unknown as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const load = (f: string) =>
  new Function("window", "React", "ReactDOM", "document", browserJs(readFileSync(join(process.cwd(), "src/frontend/app", f), "utf8")))(window, React, ReactDOM, document);

const id = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const EVENT = id(1), OWNER = id(2), ME = id(3), SAM = id(4);
const up = (n: number, over = {}) => ({ id: id(10 + n), body: `Update ${n}\n\nMore words`, image_url: null, image_alt: null, comments_open: true, created_at: new Date(Date.now() - n * 3600e3 * 30 + 60e3).toISOString(), ...over });

type Row = Record<string, unknown>;
let app: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let updates: Row[];
let tables: Record<string, Row[]>;
let writes: { table: string; op: string; payload?: unknown; filters: Row }[];
let refuse: string;
let calls: { url: string; method: string; body?: Row }[];

function db() {
  return {
    from(table: string) {
      const call = { table, op: "select", payload: undefined as unknown, filters: {} as Row };
      let max = Infinity;
      const c: Row = {};
      const done = (one?: boolean) => {
        if (call.op !== "select") { writes.push(call); if (refuse === table) return { data: null, error: { code: "42501" } }; }
        if (call.op === "insert") return { data: { id: id(90 + writes.length), created_at: new Date().toISOString(), author_name: "Grace", ...(call.payload as Row) }, error: null };
        const hit = (tables[table] || []).filter((r) => Object.entries(call.filters).every(([k, v]) => (Array.isArray(v) ? v.includes(r[k]) : r[k] === v))).slice(0, max);
        return { data: one ? hit[0] ?? null : hit, error: null };
      };
      c.select = () => c;
      c.order = () => c;
      c.limit = (n: number) => { max = n; return c; };
      c.insert = (p: unknown) => { call.op = "insert"; call.payload = p; return c; };
      c.update = (p: unknown) => { call.op = "update"; call.payload = p; return c; };
      c.delete = () => { call.op = "delete"; return c; };
      c.eq = (k: string, v: unknown) => { call.filters[k] = v; return c; };
      c.in = c.eq;
      c.single = async () => done(true);
      c.maybeSingle = async () => done(true);
      c.then = (a: (v: unknown) => unknown, b: (v: unknown) => unknown) => Promise.resolve(done()).then(a, b);
      return c;
    },
  };
}

beforeAll(() => {
  Object.assign(w, {
    Icon: ({ name }: { name: string }) => React.createElement("svg", { "data-icon": name }),
    useApp: () => app,
    UI: { safeUrl: (u: unknown) => (/^https:\/\//.test(String(u || "")) ? String(u) : ""), logoFit: () => "contain", Avatar: ({ name }: { name: string }) => React.createElement("span", { "data-avatar": name }) },
    DATA: { isMine: isMine(), eventCounts: (e: Row) => (Number.isFinite(e.connectCount) ? { connected: e.connectCount, considering: e.considerCount } : null) },
    CCReport: { signedIn: (a: Row) => !!a.realUser, Dialog: ({ targetType, targetId }: { targetType: string; targetId: string }) => React.createElement("div", { "data-reporting": targetType + ":" + targetId }) },
    ContributorProfile: { httpsUrl: (u: string) => u },
  });
  ["kept-lib.tsx", "photo-lib.tsx", "map-v2-lib.tsx", "map-v2-strings.tsx", "map-v2-time.tsx", "map-v2-gallery.tsx", "engagement.tsx", "place-posts.tsx", "taps.tsx", "listing-actions.tsx", "event-updates.tsx"].forEach(load);
});

beforeEach(() => {
  vi.useRealTimers();
  updates = [up(0), up(1), up(2), up(3), up(4)];
  tables = {
    content_reaction_counts: [{ target_type: "event_update", target_id: up(0).id, emoji: "❤️", count: 2 }],
    content_reactions: [],
    content_comments: [
      { id: id(50), target_type: "event_update", target_id: up(0).id, user_id: OWNER, author_name: "Test Community Hall", body: "On the left", created_at: new Date().toISOString() },
      { id: id(51), target_type: "event_update", target_id: up(0).id, user_id: SAM, author_name: "Sam", body: "Where do we park?", created_at: new Date(Date.now() - 60e3).toISOString() },
    ],
    rsvps: [],
  };
  writes = [];
  calls = [];
  refuse = "";
  app = {
    realUser: { id: ME }, contributors: [{ id: OWNER, name: "Test Community Hall", kind: "church", profilePhoto: "" }],
    findEvent: () => ({ id: EVENT, organizerId: OWNER, connectCount: 38, considerCount: 52, lat: -25, visibility: "public" }),
    toast: vi.fn(), showSignIn: vi.fn(), shareLink: vi.fn(), noteUpdate: vi.fn(),
  };
  w.CC_SUPABASE = db();
  w.uploadImage = vi.fn(async () => "https://x.supabase.co/storage/v1/object/public/profile-media/a/b.jpg");
  w.confirm = () => true;
  w.authedFetch = vi.fn(async (url: string, o?: { method?: string; body?: string }) => {
    const method = (o && o.method) || "GET";
    calls.push({ url, method, body: o && o.body ? JSON.parse(o.body) : undefined });
    if (refuse === method) return { ok: false, json: async () => ({}) };
    return { ok: true, json: async () => (method === "GET" ? { updates } : { update: up(0, { id: id(80), body: "New" }), told: 3 }) };
  });
  vi.spyOn(w.CCTaps, "opened").mockReturnValue(true);
});
afterEach(cleanup);

const q = (s: string) => document.querySelector<HTMLElement>(s)!;
const all = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
const feed = async (props: Row = {}) => { await act(async () => { render(React.createElement(w.EventUpdates.Feed, { eventId: EVENT, ownerId: OWNER, ...props })); }); };
const press = async (el: HTMLElement) => { await act(async () => { fireEvent.click(el); }); };
const posts = () => all("[data-updates='post']");
const by = (name: string | RegExp) => screen.getByRole("button", { name });

describe("the strip", () => {
  function Host(props: Row) {
    const u = w.EventUpdates.useUpdates((props.eventId as string) || EVENT);
    return React.createElement(w.EventUpdates.Strip, { updates: u, ownerId: OWNER, ...props });
  }
  const strip = async (props: Row = {}) => { const onPress = vi.fn(); await act(async () => { render(React.createElement(Host, { onPress, ...props })); }); return onPress; };

  it("says how fresh the newest one is and begins it, on one line", async () => {
    const onPress = await strip({ open: false, controls: "f" });
    const el = q("[data-updates='strip']");
    expect(el.textContent).toMatch(/^UpdatesNew.*: Update 0 More words$/);
    expect(el.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(el);
    expect(onPress).toHaveBeenCalledWith(true, el);
  });
  it("wears New for a day only", async () => {
    updates = [up(1)];
    await strip({ open: false });
    expect(q("[data-updates='new']")).toBeNull();
  });
  it("is not drawn for a visitor when there is nothing, and says so to those who run the event", async () => {
    updates = [];
    await strip({ open: false });
    expect(q("[data-updates='strip']")).toBeNull();
    cleanup();
    app.realUser = { id: OWNER };
    await strip({ open: false });
    expect(q("[data-updates='strip']").textContent).toContain("Only you see this line");
  });
  it("is not drawn when the updates cannot be read, or for a listing with no real id", async () => {
    refuse = "GET";
    await strip({ open: false });
    expect(q("[data-updates='strip']")).toBeNull();
    cleanup();
    calls = [];
    await strip({ eventId: "e1" });
    expect(q("[data-updates='strip']")).toBeNull();
    expect(calls).toHaveLength(0);
  });
});

describe("the posts", () => {
  it("stand three at a time on the page, all of them in the frame, and are counted as opened", async () => {
    await feed();
    expect(posts()).toHaveLength(3);
    await press(by("Show 2 more"));
    expect(posts()).toHaveLength(5);
    expect(w.CCTaps.opened).toHaveBeenCalledWith("event", EVENT, "updates");
    cleanup();
    const onFull = vi.fn();
    await feed({ frame: true, onFull });
    expect(posts()).toHaveLength(5);
    await press(by("See all 5 on the full page"));
    expect(onFull).toHaveBeenCalled();
  });

  it("show a post someone was sent a link to, wherever it stands, or say that it is gone", async () => {
    await feed({ focusId: up(4).id });
    expect(posts()).toHaveLength(5);
    expect((document.activeElement as HTMLElement).dataset.update).toBe(up(4).id);
    cleanup();
    await feed({ focusId: id(77) });
    expect(app.toast).toHaveBeenCalledWith("That update is no longer there.", "gold");
  });

  it("take a reaction, move it, take it back, and put the count right when the database refuses", async () => {
    await feed();
    await press(within(posts()[0]).getByRole("button", { name: "React, 2 so far" }));
    await press(by("Celebrate"));
    expect(writes[0]).toMatchObject({ table: "content_reactions", op: "insert", payload: { target_type: "event_update", target_id: up(0).id, user_id: ME, emoji: "🎉" } });
    const btn = by("Your reaction: Celebrate, 3 so far");
    expect(document.activeElement).toBe(btn);
    await press(btn);
    await press(by("Celebrate"));
    expect(writes[1].op).toBe("delete");
    expect(by("React, 2 so far")).toBeTruthy();
    refuse = "content_reactions";
    await press(by("React, 2 so far"));
    await press(by("Love"));
    expect(by("React, 2 so far")).toBeTruthy();
    expect(app.toast).toHaveBeenCalledWith("That did not work. Please try again.", "red");
  });

  it("open their comments oldest first, the organiser's by its whole name, and take a new one", async () => {
    await feed();
    await press(within(posts()[0]).getByRole("button", { name: "Comments, 2" }));
    expect(all("[data-updates='comment'] p").map((p) => p.textContent)).toEqual(["Where do we park?", "On the left"]);
    expect(q("[data-updates='comment'][data-host]").textContent).toContain("Test Community HallOrganiser");
    fireEvent.change(screen.getByRole("textbox", { name: "Add a comment" }), { target: { value: "  Thanks <b>x</b> " } });
    await press(by("Post"));
    expect(writes[0]).toMatchObject({ table: "content_comments", op: "insert", payload: { target_type: "event_update", target_id: up(0).id, user_id: ME, body: "Thanks <b>x</b>" } });
    expect(by("Comments, 3")).toBeTruthy();
    await press(by("More for the comment by You"));
    await press(by("Delete this comment"));
    expect(writes[1]).toMatchObject({ table: "content_comments", op: "delete" });
    expect(by("Comments, 2")).toBeTruthy();
  });

  it("send a guest to sign in, and let them read and share", async () => {
    app.realUser = null;
    await feed();
    await press(within(posts()[0]).getByRole("button", { name: "React, 2 so far" }));
    await press(within(posts()[0]).getByRole("button", { name: "Comments, 2" }));
    await press(by("Sign in to comment"));
    expect(app.showSignIn).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("textbox")).toBeNull();
    await press(within(posts()[0]).getByRole("button", { name: "Share this update" }));
    expect(app.shareLink).toHaveBeenCalledWith({ page: "event", params: { id: EVENT, update: up(0).id } });
  });

  it("give a visitor Report, and the quiet switch only when they are going", async () => {
    await feed();
    await press(within(posts()[0]).getByRole("button", { name: "More for this update" }));
    expect(all("[data-mv2='la-row']").map((r) => r.dataset.action)).toEqual(["share", "report"]);
    await press(by("Report this update"));
    expect(q("[data-reporting]").dataset.reporting).toBe("event_update:" + up(0).id);
    cleanup();
    tables.rsvps = [{ event_id: EVENT, user_id: ME, notify_updates: true }];
    await feed();
    await press(within(posts()[0]).getByRole("button", { name: "More for this update" }));
    await press(by("Stop telling me about this event"));
    expect(calls.at(-1)).toMatchObject({ url: `/api/events/${EVENT}/notify-preference`, body: { notify_updates: false } });
    await press(within(posts()[0]).getByRole("button", { name: "More for this update" }));
    expect(by("Tell me about this event again")).toBeTruthy();
  });

  it("open their photo over everything", async () => {
    updates = [up(0, { image_url: "https://img.example.org/a.jpg", image_alt: "The gate" })];
    await feed();
    await press(by("Open the photo: The gate"));
    expect(q("[data-mv2='viewer'] img").getAttribute("alt")).toBe("The gate");
  });

  it("say so when they cannot be read, and try again", async () => {
    refuse = "GET";
    await feed();
    refuse = "";
    await press(by("Try again"));
    expect(posts()).toHaveLength(3);
  });
});

describe("the organiser", () => {
  beforeEach(() => { app.realUser = { id: OWNER }; });

  it("writes one with a described photo, and sees who hears of it", async () => {
    await feed();
    await press(q("[data-updates='ask']"));
    const form = q("[data-updates='form']");
    expect(form.textContent).toContain("Tells the 38 connected and the 52 considering.");
    fireEvent.change(screen.getByRole("textbox", { name: "Your update" }), { target: { value: " Gates open at 5:30 " } });
    await act(async () => { fireEvent.change(form.querySelector("input[type='file']")!, { target: { files: [new File(["x"], "a.jpg", { type: "image/jpeg" })] } }); });
    expect((by("Post update") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox", { name: "Describe the photo" }), { target: { value: "The gate" } });
    await press(by("Post update"));
    expect(w.uploadImage).toHaveBeenCalledWith(expect.any(File), { scope: "event-update", entityId: EVENT });
    expect(calls.find((c) => c.method === "POST")).toMatchObject({ url: `/api/events/${EVENT}/updates`, body: { body: "Gates open at 5:30", image_alt: "The gate" } });
    expect(app.toast).toHaveBeenCalledWith("Your update is on the event. 3 people were told.", "gold");
    expect(app.noteUpdate).toHaveBeenCalledWith(EVENT, "Gates open at 5:30");
    expect(q("[data-updates='form']")).toBeNull();
    expect(calls.at(-1)!.method).toBe("GET");
  });

  it("keeps the words of a post that did not go, and refuses a file that is not a photo", async () => {
    refuse = "POST";
    await feed();
    await press(q("[data-updates='ask']"));
    await act(async () => { fireEvent.change(q("[data-updates='form'] input[type='file']"), { target: { files: [new File(["x"], "a.gif", { type: "image/gif" })] } }); });
    expect(screen.getByRole("alert").textContent).toMatch(/JPEG/);
    fireEvent.change(screen.getByRole("textbox", { name: "Your update" }), { target: { value: "Half done" } });
    await press(by("Post update"));
    expect(screen.getByRole("alert").textContent).toMatch(/did not work/);
    fireEvent.keyDown(document, { key: "Escape" });
    await press(q("[data-updates='ask']"));
    expect((screen.getByRole("textbox", { name: "Your update" }) as HTMLTextAreaElement).value).toBe("Half done");
  });

  it("switches comments off and removes a post, only once the server has said yes", async () => {
    await feed();
    const more = () => press(within(posts()[0]).getByRole("button", { name: "More for this update" }));
    await more();
    expect(all("[data-mv2='la-row']").map((r) => r.dataset.action)).toEqual(["share", "comments", "remove"]);
    await press(by("Turn comments off"));
    expect(calls.at(-1)).toMatchObject({ method: "PATCH", body: { comments_open: false } });
    await press(within(posts()[0]).getByRole("button", { name: "Comments, 2" }));
    expect(q("[data-updates='thread']").textContent).toContain("Comments are off for this update.");
    refuse = "DELETE";
    await more();
    await press(by("Remove this update"));
    expect(posts()[0].dataset.update).toBe(up(0).id);
    refuse = "";
    await more();
    await press(by("Remove this update"));
    expect(posts()[0].dataset.update).toBe(up(1).id);
    expect(app.noteUpdate).toHaveBeenCalledWith(EVENT, null);
  });

  it("is an editor of the team too; an admin may take down but does not write", () => {
    const role = w.EventUpdates.roleOn;
    expect(role({ realUser: { id: SAM }, listingRole: "editor", activeContributorId: OWNER }, OWNER)).toEqual({ runs: true, manages: true });
    expect(role({ realUser: { id: SAM }, listingRole: "viewer", activeContributorId: OWNER }, OWNER)).toEqual({ runs: false, manages: false });
    expect(role({ realUser: { id: SAM }, isAdmin: true }, OWNER)).toEqual({ runs: false, manages: true });
    expect(role({ realUser: null }, OWNER)).toEqual({ runs: false, manages: false });
  });
});
