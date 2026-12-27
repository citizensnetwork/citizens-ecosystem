/**
 * Moments (`src/frontend/app/moments-lib.tsx`, tracker P2-05 adapted, migration 188): the data side of a short note that
 * clears itself after a day. The browser calls these with the SIGNED-IN Supabase client, so row-level security is the wall
 * (proved against the live table by docs/audit/probes/188_moments.probe.sql). What this file pins down is what the app
 * SENDS and how it reads an answer: the author's id and exactly the three columns the person chose, no expiry (the database
 * sets it), what is refused before any request, the 5-note ceiling as a message, and any other failure thrown.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { loadFrontend } from "./support/loadFrontend";

type Err = { code?: string; message?: string } | null;
type Moment = { id: string; body: string; image_url: string | null; created_at: string; expires_at: string };
type Api = {
  MAX_CHARS: number;
  MAX_LIVE: number;
  SEEN_KEY: string;
  clean: (t: unknown) => string;
  size: (t: unknown) => number;
  titleOf: (words: string) => string;
  check: (t: unknown) => "ok" | "empty" | "too_long";
  live: (list: unknown, now?: number) => Moment[];
  KEEP_DAYS: number;
  ended: (list: unknown, now?: number, days?: number) => Moment[];
  listEarlier: (sb: unknown, who: string | { contributorId: string }, nowIso?: string) => Promise<Moment[]>;
  listMine: (sb: unknown, who: string | { contributorId: string }, nowIso?: string) => Promise<Moment[]>;
  post: (sb: unknown, who: string | { contributorId: string }, text: string, image?: string) => Promise<{ status: string; moment?: Moment }>;
  takeDown: (sb: unknown, id: string) => Promise<void>;
  listViewed: (sb: unknown, viewerId: string) => Promise<Set<string>>;
  markViewed: (sb: unknown, viewerId: string, ids: string | string[]) => Promise<void>;
  guestSeenIds: () => Set<string>;
  markGuestSeen: (ids: string | string[]) => Set<string>;
  ringOf: (listingId: string, contributorId: string) => string;
  idsOf: (listingId: string, contributorId: string) => string[];
  markSeen: (ids: string[], opts: { sb?: unknown; viewerId?: string }) => Promise<void>;
  read: (ids: string[], opts: { sb?: unknown; slug?: string }) => Promise<Moment[]>;
  drop: (ids: string[]) => void;
  refreshLive: (opts?: { baseUrl?: string; sb?: unknown; viewerId?: string }) => Promise<{ id: string; contributor_id: string; about_place_id?: string | null; about_event_id?: string | null }[]>;
  onChange: (fn: () => void) => () => void;
};
let M: Api;
beforeAll(() => {
  M = loadFrontend("moments-lib.tsx").CCMoments as Api;
});

/** A stand-in for the supabase-js query builder that records every call and answers with what the test says. */
function fake(answer: { data?: unknown; error?: Err } = {}) {
  const calls: { table?: string; op?: string; payload?: unknown; select?: string; eq: [string, unknown][]; in: [string, unknown][]; gt: [string, unknown][]; lte: [string, unknown][]; limit?: number; order?: [string, unknown]; upsertOpts?: unknown }[] = [];
  const result = () => ({ data: answer.data ?? null, error: answer.error ?? null });
  const sb = {
    from(table: string) {
      const call: (typeof calls)[number] = { table, eq: [], in: [], gt: [], lte: [] };
      calls.push(call);
      const chain: Record<string, unknown> = {
        select(cols: string) { call.select = cols; if (!call.op) call.op = "select"; return chain; },
        insert(row: unknown) { call.op = "insert"; call.payload = row; return chain; },
        upsert(row: unknown, opts?: unknown) { call.op = "upsert"; call.payload = row; call.upsertOpts = opts; return chain; },
        delete() { call.op = "delete"; return chain; },
        eq(col: string, val: unknown) { call.eq.push([col, val]); return chain; },
        in(col: string, val: unknown) { call.in.push([col, val]); return chain; },
        gt(col: string, val: unknown) { call.gt.push([col, val]); return chain; },
        lte(col: string, val: unknown) { call.lte.push([col, val]); return chain; },
        limit(n: number) { call.limit = n; return chain; },
        order(col: string, o: unknown) { call.order = [col, o]; return chain; },
        single() { return Promise.resolve(result()); },
        then(res: (v: unknown) => unknown) { return Promise.resolve(result()).then(res); },
      };
      return chain;
    },
  };
  return { sb, calls };
}

const iso = (ms: number) => new Date(ms).toISOString();
const NOW = Date.parse("2026-10-17T20:00:00Z");

describe("limits match the database", () => {
  it("280 characters, 5 live notes", () => {
    expect(M.MAX_CHARS).toBe(280);
    expect(M.MAX_LIVE).toBe(5);
  });
});

describe("clean, size and check", () => {
  it("keeps line breaks, turns other control characters into spaces and trims the ends", () => {
    expect(M.clean("  hello\r\nworld\u0007 x \u0000 ")).toBe("hello\nworld  x");
    expect(M.clean(null)).toBe("");
  });
  it("counts an emoji as ONE character, like the database", () => {
    expect(M.size("a🙏b")).toBe(3);
    expect(M.check("🙏".repeat(280))).toBe("ok");
    expect(M.check("🙏".repeat(281))).toBe("too_long");
  });
  it("empty and blank are refused, 280 is accepted, 281 is refused", () => {
    expect(M.check("")).toBe("empty");
    expect(M.check("   \n ")).toBe("empty");
    expect(M.check("x".repeat(280))).toBe("ok");
    expect(M.check("x".repeat(281))).toBe("too_long");
  });
  it("the limit counts the cleaned text, not the padding around it", () => {
    expect(M.check("  " + "x".repeat(280) + "  ")).toBe("ok");
  });
});

describe("live", () => {
  const row = (id: string, createdOffset: number, expiresOffset: number): Moment =>
    ({ id, body: "b" + id, image_url: null, created_at: iso(NOW + createdOffset), expires_at: iso(NOW + expiresOffset) });
  it("drops a note that has ended, even from a cached page, and sorts newest first", () => {
    const out = M.live([row("old", -3_600_000, 60_000), row("ended", -90_000_000, -1000), row("new", -60_000, 3_600_000)], NOW);
    expect(out.map((m) => m.id)).toEqual(["new", "old"]);
  });
  it("a note that ends exactly now is gone", () => {
    expect(M.live([row("edge", -1000, 0)], NOW)).toEqual([]);
  });
  it("caps at five and ignores rows that are not notes", () => {
    const many = Array.from({ length: 7 }, (_, i) => row("n" + i, -i * 1000, 3_600_000));
    expect(M.live(many, NOW)).toHaveLength(5);
    expect(M.live([null, {}, { id: "x" }, { id: "y", body: "", expires_at: iso(NOW + 5000) }, "str"], NOW)).toEqual([]);
    expect(M.live(undefined, NOW)).toEqual([]);
  });
});

describe("a note of an organisation (migration 229)", () => {
  it("is written and read under the organisation, never the person who posts it", async () => {
    const posted = fake({ data: { id: "m1" } });
    await M.post(posted.sb, { contributorId: "org-1" }, "Hello");
    expect(posted.calls[0].payload).toEqual({ contributor_id: "org-1", body: "Hello", image_url: null });
    const read = fake({ data: [] });
    await M.listMine(read.sb, { contributorId: "org-1" });
    expect(read.calls[0].eq).toEqual([["contributor_id", "org-1"]]);
  });
});

describe("listMine", () => {
  it("reads only the author's own notes that have not ended, newest first", async () => {
    const { sb, calls } = fake({ data: [{ id: "m1" }] });
    expect(await M.listMine(sb, "me", "2026-10-17T20:00:00.000Z")).toEqual([{ id: "m1" }]);
    expect(calls[0].table).toBe("moments");
    expect(calls[0].eq).toEqual([["author_id", "me"]]);   // a person's own; an organisation's below
    expect(calls[0].gt).toEqual([["expires_at", "2026-10-17T20:00:00.000Z"]]);
    expect(calls[0].order).toEqual(["created_at", { ascending: false }]);
  });
  it("throws when the read fails", async () => {
    await expect(M.listMine(fake({ error: { message: "x" } }).sb, "me")).rejects.toEqual({ message: "x" });
  });
});

describe("post", () => {
  it("sends the author's id, the cleaned text and no expiry, and returns the stored note", async () => {
    const stored = { id: "m1", body: "Hello", image_url: null, created_at: "c", expires_at: "e" };
    const { sb, calls } = fake({ data: stored });
    const out = await M.post(sb, "me", "  Hello  ");
    expect(out).toEqual({ status: "posted", moment: stored });
    expect(calls[0].op).toBe("insert");
    expect(calls[0].payload).toEqual({ author_id: "me", body: "Hello", image_url: null });   // no created_at / expires_at: the database sets the window
  });
  it("sends a picture link only when it fits the database's 500 characters", async () => {
    const a = fake({ data: {} });
    await M.post(a.sb, "me", "x", "https://example.test/a.jpg");
    expect((a.calls[0].payload as { image_url: string }).image_url).toBe("https://example.test/a.jpg");
    const b = fake({ data: {} });
    await M.post(b.sb, "me", "x", "https://example.test/" + "a".repeat(500));
    expect((b.calls[0].payload as { image_url: unknown }).image_url).toBeNull();
  });
  it("refuses an empty or too-long note BEFORE any request", async () => {
    const { sb, calls } = fake();
    expect(await M.post(sb, "me", "  ")).toEqual({ status: "empty" });
    expect(await M.post(sb, "me", "x".repeat(281))).toEqual({ status: "too_long" });
    expect(calls).toHaveLength(0);
  });
  it("the sixth live note is the 'limit' status, not a crash", async () => {
    const out = await M.post(fake({ error: { code: "P0001", message: "moments_limit" } }).sb, "me", "x");
    expect(out).toEqual({ status: "limit" });
  });
  it("someone who may not post is 'not_allowed'", async () => {
    const out = await M.post(fake({ error: { code: "42501", message: "new row violates row-level security policy" } }).sb, "me", "x");
    expect(out).toEqual({ status: "not_allowed" });
  });
  it("any other failure is thrown, and an unrelated P0001 is not mistaken for the limit", async () => {
    await expect(M.post(fake({ error: { code: "P0001", message: "something else" } }).sb, "me", "x")).rejects.toMatchObject({ code: "P0001" });
    await expect(M.post(fake({ error: { code: "500", message: "boom" } }).sb, "me", "x")).rejects.toMatchObject({ code: "500" });
  });
});

describe("a title out of a note", () => {
  it("is its first line, cut between two words", () => {
    expect(M.titleOf("  Buns till ten\nCome early ")).toBe("Buns till ten");
    const long = M.titleOf("The morning show moves to the square on Friday and everybody who wants to can come");
    expect(long).toMatch(/ on Friday and\u2026$|\u2026$/);
    expect(long.length).toBeLessThanOrEqual(61);
  });
});

describe("the rings in this app", () => {
  it("are on as soon as an organisation's Moment is up, and off as soon as it is down", async () => {
    let told = 0;
    const off = M.onChange(() => { told += 1; });
    const row = { id: "fresh", body: "Hi", image_url: null, created_at: "", expires_at: "" };
    await M.post(fake({ data: row }).sb, { contributorId: "c-new" }, "Hi");
    expect(M.idsOf("c-new", "c-new")).toEqual(["fresh"]);
    expect(M.ringOf("c-new", "c-new")).toBe("new");
    await M.takeDown(fake({}).sb, "fresh");
    expect(M.ringOf("c-new", "c-new")).toBe("");
    expect(told).toBe(2);
    // a person's own note rings no listing
    await M.post(fake({ data: { ...row, id: "mine" } }).sb, "user-1", "Hi");
    expect(told).toBe(2);
    off();
  });
});

describe("takeDown", () => {
  it("deletes exactly that note by id", async () => {
    const { sb, calls } = fake();
    await M.takeDown(sb, "m9");
    expect(calls[0]).toMatchObject({ table: "moments", op: "delete", eq: [["id", "m9"]] });
  });
  it("throws when the call fails", async () => {
    await expect(M.takeDown(fake({ error: { message: "nope" } }).sb, "m9")).rejects.toEqual({ message: "nope" });
  });
});

describe("earlier notes (the author's own, ended within the keep window)", () => {
  const m = (id: string, endedHoursAgo: number, ageHours = 30) => ({
    id, body: "note " + id, image_url: null,
    created_at: iso(NOW - ageHours * 3_600_000), expires_at: iso(NOW - endedHoursAgo * 3_600_000),
  });

  it("keeps a week of history, matching the cleanup", () => {
    expect(M.KEEP_DAYS).toBe(7);
  });

  it("ended() keeps only ended notes inside the window, newest first", () => {
    const list = [m("a", 2, 50), m("b", 5, 20), { ...m("live", -3), expires_at: iso(NOW + 3 * 3_600_000) }, m("gone", 24 * 8, 24 * 9), m("blank", 1), null, { id: "x", body: "" }];
    list[4] = { ...m("blank", 1), body: "" };
    expect(M.ended(list, NOW).map((x) => x.id)).toEqual(["b", "a"]);
    expect(M.ended(list, NOW, 30).map((x) => x.id)).toEqual(["b", "a", "gone"]);
    expect(M.ended("nope", NOW)).toEqual([]);
  });

  it("listEarlier asks only for the author's own ended rows inside the window, with a ceiling", async () => {
    const { sb, calls } = fake({ data: [m("a", 2), m("live", -1)] });
    const out = await M.listEarlier(sb, "user-1", iso(NOW));
    expect(calls).toHaveLength(1);
    expect(calls[0].table).toBe("moments");
    expect(calls[0].eq).toEqual([["author_id", "user-1"]]);
    expect(calls[0].lte).toEqual([["expires_at", iso(NOW)]]);
    expect(calls[0].gt).toEqual([["expires_at", iso(NOW - 7 * 86_400_000)]]);
    expect(calls[0].limit).toBe(30);
    expect(out.map((x) => x.id)).toEqual(["a"]);
  });

  it("listEarlier throws when the read fails", async () => {
    const { sb } = fake({ error: { code: "XX000", message: "boom" } });
    await expect(M.listEarlier(sb, "user-1", iso(NOW))).rejects.toMatchObject({ message: "boom" });
  });
});

describe("seen state (unread avatar ring, mig 219)", () => {
  beforeAll(() => {
    // Fresh guest storage between suites that touch localStorage.
    try { localStorage.removeItem(M.SEEN_KEY); } catch { /* */ }
  });

  it("listViewed reads moment_views for this viewer only", async () => {
    const { sb, calls } = fake({ data: [{ moment_id: "m1" }, { moment_id: "m2" }] });
    const set = await M.listViewed(sb, "viewer-1");
    expect([...set].sort()).toEqual(["m1", "m2"]);
    expect(calls[0]).toMatchObject({ table: "moment_views", op: "select", eq: [["viewer_id", "viewer-1"]] });
  });

  it("markViewed upserts viewer_id + moment_id and ignores duplicates", async () => {
    const { sb, calls } = fake();
    await M.markViewed(sb, "viewer-1", ["m1", "m2"]);
    expect(calls[0].table).toBe("moment_views");
    expect(calls[0].op).toBe("upsert");
    expect(calls[0].payload).toEqual([
      { viewer_id: "viewer-1", moment_id: "m1" },
      { viewer_id: "viewer-1", moment_id: "m2" },
    ]);
    expect(calls[0].upsertOpts).toEqual({ onConflict: "viewer_id,moment_id", ignoreDuplicates: true });
  });

  it("guest seen ids round-trip through localStorage", () => {
    try { localStorage.removeItem(M.SEEN_KEY); } catch { /* */ }
    expect(M.guestSeenIds().size).toBe(0);
    M.markGuestSeen(["g1", "g2"]);
    expect([...M.guestSeenIds()].sort()).toEqual(["g1", "g2"]);
  });

  /** What /api/v1/moments/live answers. */
  const up = async (moments: unknown[]) => {
    try { localStorage.removeItem(M.SEEN_KEY); } catch { /* */ }
    const was = globalThis.fetch;
    globalThis.fetch = (async () => ({ ok: true, json: async () => ({ data: { moments } }) })) as unknown as typeof fetch;
    try { await M.refreshLive({ baseUrl: "" }); } finally { globalThis.fetch = was; }
  };

  it("the ring is gold while something is unseen, grey once all of it was seen, and stays seen on this device (founder, 2026-12-27)", async () => {
    await up([{ id: "m-a", contributor_id: "c1" }, { id: "m-b", contributor_id: "c1" }, { id: "m-c", contributor_id: "c2" }]);
    expect([M.ringOf("c1", "c1"), M.ringOf("c2", "c2"), M.ringOf("c-none", "c-none"), M.ringOf("", "")]).toEqual(["new", "new", "", ""]);
    await M.markSeen(["m-a"], {});
    expect(M.ringOf("c1", "c1")).toBe("new");                 // one of the two is still unseen
    await M.markSeen(["m-b"], {});
    expect([M.ringOf("c1", "c1"), M.ringOf("c2", "c2")]).toEqual(["seen", "new"]);
    expect([...M.guestSeenIds()].sort()).toEqual(["m-a", "m-b"]);
  });

  it("a place and an event wear what is about them and what their Contributor said about nothing in particular (mig 220)", async () => {
    await up([
      { id: "m-any", contributor_id: "c1", about_place_id: null, about_event_id: null },
      { id: "m-place", contributor_id: "c1", about_place_id: "place-9", about_event_id: null },
      { id: "m-event", contributor_id: "c2", about_place_id: null, about_event_id: "event-3" },
    ]);
    expect(M.idsOf("place-9", "c1").sort()).toEqual(["m-any", "m-place"]);
    expect(M.idsOf("place-8", "c1")).toEqual(["m-any"]);       // the one about place 9 stays with place 9
    expect(M.idsOf("c1", "c1")).toEqual(["m-any"]);
    expect([M.ringOf("event-3", "c2"), M.ringOf("event-4", "c2"), M.ringOf("c2", "c2")]).toEqual(["new", "", ""]);
  });

  it("what was seen is kept with the account when signed in, once", async () => {
    await up([{ id: "m-a", contributor_id: "c1" }]);
    const { sb, calls } = fake();
    await M.markSeen(["m-a"], { sb, viewerId: "viewer-1" });
    await M.markSeen(["m-a"], { sb, viewerId: "viewer-1" });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ table: "moment_views", op: "upsert", payload: [{ viewer_id: "viewer-1", moment_id: "m-a" }] });
  });

  it("reads what is still up, and lets go of the ring of what is not", async () => {
    await up([{ id: "m-a", contributor_id: "c1" }, { id: "m-gone", contributor_id: "c3" }]);
    const row = { id: "m-a", body: "Hi", image_url: null, created_at: iso(Date.now() - 1000), expires_at: iso(Date.now() + 60_000) };
    const { sb, calls } = fake({ data: [row] });
    expect((await M.read(["m-a", "m-gone"], { sb })).map((m) => m.id)).toEqual(["m-a"]);
    expect(calls[0]).toMatchObject({ table: "moments", op: "select", in: [["id", ["m-a", "m-gone"]]] });
    expect([M.ringOf("c1", "c1"), M.ringOf("c3", "c3")]).toEqual(["new", ""]);
  });

  it("with no table to read, its Contributor's page has the words; with neither it says so", async () => {
    const was = globalThis.fetch;
    const row = { id: "m-a", body: "Hi", image_url: null, created_at: iso(Date.now()), expires_at: iso(Date.now() + 60_000) };
    globalThis.fetch = (async (url: string) => ({ ok: url === "/api/v1/contributors/one", status: 404, json: async () => ({ data: { moments: [row, { ...row, id: "other" }] } }) })) as unknown as typeof fetch;
    try {
      expect((await M.read(["m-a"], { slug: "one" })).map((m) => m.id)).toEqual(["m-a"]);
      await expect(M.read(["m-a"], { slug: "two" })).rejects.toThrow();
      await expect(M.read(["m-a"], {})).rejects.toThrow();
    } finally { globalThis.fetch = was; }
  });
});
