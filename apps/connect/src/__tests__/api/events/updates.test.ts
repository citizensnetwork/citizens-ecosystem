import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { resetRateLimitStore } from "@/lib/rate-limit";
import { UPDATE_ALT_MAX, UPDATE_MAX } from "@/lib/eventUpdates";

// GET and POST /api/events/[id]/updates, PATCH and DELETE …/[updateId] (migration 226: an update is a row of broadcast_messages).
// A small stand-in for the database records every call; Row Level Security itself is tested by the migration's probe.

type Reply = { data?: unknown; error?: unknown };
type Op = { client: string; table: string; op: string; payload?: unknown; filters: Record<string, unknown> };
let ops: Op[];
let replies: Record<string, Reply>;
let me: { id: string } | null;

function client(name: string) {
  return {
    auth: { getUser: async () => ({ data: { user: me }, error: null }) },
    from(table: string) {
      const call: Op = { client: name, table, op: "select", filters: {} };
      const c: Record<string, unknown> = {};
      const done = () => {
        ops.push(call);
        return Promise.resolve(replies[`${table}.${call.op}`] ?? { data: null, error: null });
      };
      c.select = () => c;
      c.order = () => c;
      c.limit = () => c;
      c.insert = (p: unknown) => { call.op = "insert"; call.payload = p; return c; };
      c.update = (p: unknown) => { call.op = "update"; call.payload = p; return c; };
      for (const k of ["eq", "in", "is"]) c[k] = (col: string, v: unknown) => { call.filters[col] = v; return c; };
      c.single = done;
      c.maybeSingle = done;
      c.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => done().then(res, rej);
      return c;
    },
  };
}

const own = await vi.hoisted(async () => (await import("../../helpers/own-contributor")).mockOwn());
vi.mock("@/lib/contributors/own", () => own.module);
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => client("user")) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn(() => client("admin")) }));

const { POST, GET } = await import("@/app/api/events/[id]/updates/route");
const { PATCH, DELETE } = await import("@/app/api/events/[id]/updates/[updateId]/route");

const EVENT = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
const OWNER = "b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22";
const ORG = "b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a24";
const CO_OWNER = "b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a25";
const EDITOR = "b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a23";
const UPDATE = "c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33";
const row = { id: UPDATE, body: "Gates open at 5:30", image_url: null, image_alt: null, comments_open: true, created_at: "2026-12-24T06:00:00Z" };
const photo = (who: string) => `https://abc.supabase.co/storage/v1/object/public/profile-media/${who}/event-updates/${EVENT}/a.jpg`;

const send = (body: unknown) => POST(new Request(`http://localhost/api/events/${EVENT}/updates`, { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id: EVENT }) });
const one = (updateId = UPDATE, id = EVENT) => ({ params: Promise.resolve({ id, updateId }) });
const req = (method: string, body?: unknown) => new Request(`http://localhost/api/events/${EVENT}/updates/${UPDATE}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
const did = (table: string, op: string) => ops.filter((o) => o.table === table && o.op === op);

beforeEach(() => {
  ops = [];
  me = { id: OWNER };
  resetRateLimitStore();
  own.owns(ORG);
  own.contributorOwnerIds.mockResolvedValue([OWNER, CO_OWNER]);
  replies = { "events.select": { data: { created_by: OWNER, contributor_id: ORG } }, "broadcast_messages.insert": { data: row }, "broadcast_messages.update": { data: { id: UPDATE } } };
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
});

describe("GET /api/events/[id]/updates", () => {
  it("lists what is up, for anybody", async () => {
    me = null;
    replies["broadcast_messages.select"] = { data: [row] };
    const res = await GET(new Request("http://localhost/x"), { params: Promise.resolve({ id: EVENT }) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ updates: [row] });
    expect(ops[0].filters).toEqual({ entity_type: "event", entity_id: EVENT, deleted_at: null });
  });
  it("refuses an id that is not one, and says when the read failed", async () => {
    expect((await GET(new Request("http://localhost/x"), { params: Promise.resolve({ id: "e1" }) })).status).toBe(400);
    replies["broadcast_messages.select"] = { error: { message: "x" } };
    expect((await GET(new Request("http://localhost/x"), { params: Promise.resolve({ id: EVENT }) })).status).toBe(500);
  });
});

describe("POST /api/events/[id]/updates", () => {
  it("needs someone signed in, words, and at most the limit", async () => {
    expect((await send({ body: "  \n " })).status).toBe(400);
    expect((await send({ body: "x".repeat(UPDATE_MAX + 1) })).status).toBe(400);
    me = null;
    expect((await send({ body: "Hello" })).status).toBe(401);
    expect(did("broadcast_messages", "insert")).toHaveLength(0);
  });

  it("writes the organiser's post, logs it, and tells the people who want to hear", async () => {
    const [going, quiet, muted, off] = [1, 2, 3, 4].map((n) => `d0eebc99-9c0b-4ef8-bb6d-6bb9bd380a4${n}`);
    replies["rsvps.select"] = { data: [{ user_id: going, notify_updates: true }, { user_id: quiet, notify_updates: false }, { user_id: muted, notify_updates: true }, { user_id: off, notify_updates: true }, { user_id: OWNER, notify_updates: true }, { user_id: CO_OWNER, notify_updates: true }] };
    replies["profiles.select"] = { data: [
      { id: going, muted_source_ids: [], notification_prefs: {} },
      { id: muted, muted_source_ids: [{ type: "event", id: EVENT }], notification_prefs: {} },
      { id: off, muted_source_ids: [], notification_prefs: { contributor_updates: false } },
    ] };
    const res = await send({ body: " Gates open at 5:30\u202E ", image_url: photo(OWNER), image_alt: " The gate \n" });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ update: row, told: 1 });
    expect(did("broadcast_messages", "insert")[0]).toMatchObject({
      client: "user",
      payload: { contributor_id: ORG, entity_type: "event", entity_id: EVENT, body: "Gates open at 5:30", image_url: photo(OWNER), image_alt: "The gate" },
    });
    expect(did("activity_log", "insert")[0].payload).toMatchObject({ action: "broadcast_sent", entity_id: EVENT });
    const told = did("notifications", "insert")[0];
    expect(told.client).toBe("admin");
    expect((told.payload as { user_id: string }[]).map((n) => n.user_id)).toEqual([going]);
    expect((told.payload as { data: unknown }[])[0].data).toMatchObject({ broadcast_id: UPDATE, entity_type: "event", url: `/events/${EVENT}` });
  });

  it("writes an editor's post in the owner's name, and leaves the log to the database", async () => {
    me = { id: EDITOR };
    own.owns(null);
    expect((await send({ body: "Hello" })).status).toBe(201);
    expect(did("broadcast_messages", "insert")[0].payload).toMatchObject({ contributor_id: ORG });
    expect(did("activity_log", "insert")).toHaveLength(0);
  });

  it("takes a photo only from the writer's own folder, and only with a description", async () => {
    expect((await send({ body: "Hi", image_url: photo(EDITOR), image_alt: "A" })).status).toBe(400);
    expect((await send({ body: "Hi", image_url: "https://elsewhere.example/a.jpg", image_alt: "A" })).status).toBe(400);
    expect((await send({ body: "Hi", image_url: photo(OWNER) + "/../../x.jpg", image_alt: "A" })).status).toBe(400);
    expect((await send({ body: "Hi", image_url: photo(OWNER) })).status).toBe(400);
    expect((await send({ body: "Hi", image_url: photo(OWNER), image_alt: "x".repeat(UPDATE_ALT_MAX + 1) })).status).toBe(400);
    expect(did("broadcast_messages", "insert")).toHaveLength(0);
  });

  it("answers 403 when the database refuses the writer, 404 for an event nobody may see, and tells nobody", async () => {
    replies["broadcast_messages.insert"] = { error: { code: "42501", message: "new row violates row-level security policy" } };
    expect((await send({ body: "Hello" })).status).toBe(403);
    replies["events.select"] = { data: null };
    expect((await send({ body: "Hello" })).status).toBe(404);
    expect(did("notifications", "insert")).toHaveLength(0);
  });
});

describe("one update", () => {
  it("switches its comments, and only that", async () => {
    expect((await PATCH(req("PATCH", { comments_open: false, body: "Other words" }), one())).status).toBe(200);
    expect(ops[0]).toMatchObject({ table: "broadcast_messages", op: "update", payload: { comments_open: false }, filters: { entity_type: "event", entity_id: EVENT, id: UPDATE, deleted_at: null } });
    expect((await PATCH(req("PATCH", { comments_open: "no" }), one())).status).toBe(400);
  });
  it("is taken down, not erased", async () => {
    expect((await DELETE(req("DELETE"), one())).status).toBe(200);
    expect(Object.keys(ops[0].payload as object)).toEqual(["deleted_at"]);
  });
  it("refuses a guest and a wrong id, and says 404 for a row that is not theirs to change", async () => {
    expect((await DELETE(req("DELETE"), one("x"))).status).toBe(400);
    replies["broadcast_messages.update"] = { data: null };
    expect((await DELETE(req("DELETE"), one())).status).toBe(404);
    replies["broadcast_messages.update"] = { error: { code: "42501" } };
    expect((await DELETE(req("DELETE"), one())).status).toBe(403);
    me = null;
    expect((await DELETE(req("DELETE"), one())).status).toBe(401);
  });
});

describe("the limits", () => {
  it("are the same in the app, the server and the database", () => {
    const app = readFileSync(join(process.cwd(), "src/frontend/app/event-updates.jsx"), "utf8");
    const sql = readFileSync(join(process.cwd(), "../../supabase/migrations/226_event_updates.sql"), "utf8");
    expect(app).toContain(`const UPDATE_MAX = ${UPDATE_MAX};`);
    expect(app).toContain(`const ALT_MAX = ${UPDATE_ALT_MAX};`);
    expect(sql).toContain(`char_length(body) between 1 and ${UPDATE_MAX}`);
    expect(sql).toContain(`char_length(image_alt) between 1 and ${UPDATE_ALT_MAX}`);
  });
});
