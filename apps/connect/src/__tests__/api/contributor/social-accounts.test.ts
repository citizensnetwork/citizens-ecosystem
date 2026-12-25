import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

/**
 * /api/contributor/[handle]/social-accounts. checkDashboardAccess says who the caller is; the route
 * decides what they may do (owner or admin-with-grant changes, anyone with access reads), validates,
 * rate limits, and writes only through the service-role client after those checks.
 */
const ORG = "11111111-1111-4111-8111-111111111111";
const USER = "33333333-3333-4333-8333-333333333333";
const KEY = "AIzaTEST_key_0000000000000000000000";

type Access =
  | { hasAccess: false }
  | { hasAccess: true; isOwner: boolean; isAdminWithAccess: boolean; contributorId: string; teamRole?: "owner" | "editor" | "viewer" };
let access: Access;
vi.mock("@/lib/dashboard/access", () => ({ checkDashboardAccess: vi.fn(async () => access) }));
let user: { id: string } | null = { id: USER };
vi.mock("@/lib/supabase/route", () => ({ getRouteAuth: vi.fn(async () => ({ supabase: {}, user })) }));
const checkRateLimit = vi.fn();
vi.mock("@/lib/rate-limit", async () => {
  const actual = await vi.importActual<typeof import("@/lib/rate-limit")>("@/lib/rate-limit");
  return { ...actual, checkRateLimit: (...a: unknown[]) => checkRateLimit(...a) };
});
const connectYouTube = vi.fn();
vi.mock("@/lib/social/accounts", async () => {
  const actual = await vi.importActual<typeof import("@/lib/social/accounts")>("@/lib/social/accounts");
  return { ...actual, connectYouTube: (...a: unknown[]) => connectYouTube(...a) };
});

/** The service-role fake: answers per "table.op", records every call. */
type Op = { table: string; op: string; args: unknown[] };
let ops: Op[] = [];
let answers: Record<string, { data?: unknown; error?: { code?: string; message?: string } | null }> = {};
function from(table: string) {
  let first = "";
  const chain: Record<string, unknown> = {};
  const rec = (op: string) => (...args: unknown[]) => {
    ops.push({ table, op, args });
    if (!first && ["upsert", "update", "delete", "insert", "select"].includes(op)) first = op;
    return chain;
  };
  for (const m of ["upsert", "update", "delete", "insert", "select", "eq", "gt", "not", "in", "order", "limit"]) chain[m] = rec(m);
  const answer = () => answers[`${table}.${first}`] ?? { data: null, error: null };
  chain.single = () => Promise.resolve(answer());
  chain.maybeSingle = () => Promise.resolve(answer());
  // A list read (awaited without maybeSingle) of a table answered with one row gets that row as a list.
  const list = () => {
    const a = answer();
    return first === "select" && a.data && !Array.isArray(a.data) ? { ...a, data: [a.data] } : a;
  };
  chain.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(list()).then(res, rej);
  return chain;
}
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn(() => ({ from })) }));

const { GET, POST, PATCH, DELETE } = await import("@/app/api/contributor/[handle]/social-accounts/route");

const URL_BASE = "http://localhost/api/contributor/church-example/social-accounts";
const params = { params: Promise.resolve({ handle: "church-example" }) };
type Handler = (req: NextRequest, ctx: typeof params) => Promise<Response | undefined>;
async function send(fn: Handler, method: string, body?: unknown, qs = ""): Promise<Response> {
  const init = { method, headers: { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) };
  const res = await fn(new NextRequest(`${URL_BASE}${qs}`, init), params);
  if (!res) throw new Error("the handler returned no response");
  return res;
}

const owner: Access = { hasAccess: true, isOwner: true, isAdminWithAccess: false, contributorId: ORG, teamRole: "owner" };
const editor: Access = { hasAccess: true, isOwner: false, isAdminWithAccess: false, contributorId: ORG, teamRole: "editor" };
const adminGrant: Access = { hasAccess: true, isOwner: false, isAdminWithAccess: true, contributorId: ORG };

const account = {
  id: "22222222-2222-4222-8222-222222222222", contributor_id: ORG, platform: "youtube", external_id: "UCabcdefghijklmnopqrstuv",
  handle: "@churchexample", display_name: "Church Example", profile_url: "https://www.youtube.com/@churchexample",
  method: "public", verified: false, status: "active", last_synced_at: "2026-12-16T10:00:00Z", last_status: "1 recent video",
};

beforeEach(() => {
  access = owner;
  user = { id: USER };
  ops = [];
  answers = {
    "contributor_social_accounts.select": { data: account, error: null },
    "contributor_social_posts.select": { data: [], error: null },
    "listing_sources.select": { data: [], error: null },
    "contributors.select": { data: { auto_update_level: "suggest" }, error: null },
  };
  checkRateLimit.mockReset();
  checkRateLimit.mockResolvedValue({ success: true, resetMs: 0 });
  connectYouTube.mockReset();
  connectYouTube.mockResolvedValue({ ok: true, account, posts: [] });
  vi.stubEnv("YOUTUBE_API_KEY", KEY);
});
afterEach(() => vi.unstubAllEnvs());

const writes = () => ops.filter((o) => ["upsert", "update", "delete", "insert"].includes(o.op));

describe("GET: anyone with dashboard access reads the card", () => {
  it("403 without access, and reads nothing", async () => {
    access = { hasAccess: false };
    expect((await send(GET, "GET")).status).toBe(403);
    expect(ops).toEqual([]);
  });

  it("the owner sees the channel, the consent state and that they may change it", async () => {
    answers["listing_sources.select"] = { data: [{ id: "s", enabled: true }], error: null };
    const body = await (await send(GET, "GET")).json();
    expect(body).toMatchObject({ can_manage: true, configured: true, automation_on: true, youtube: { title: "Church Example", status: "active", livestreams: true, items: [] } });
  });

  it("an editor sees the status but not the private consent level, and is told they cannot change it", async () => {
    access = editor;
    const body = await (await send(GET, "GET")).json();
    expect(body.can_manage).toBe(false);
    expect(body).not.toHaveProperty("automation_on");
    expect(ops.some((o) => o.table === "contributors")).toBe(false);
  });

  it("says when the server has no YouTube key", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", "");
    expect((await (await send(GET, "GET")).json()).configured).toBe(false);
  });
});

describe("POST: connect", () => {
  it("only the owner (or an admin with a grant) may connect; an editor gets 403 and nothing is read or written", async () => {
    access = editor;
    const res = await send(POST, "POST", { platform: "youtube", input: "@churchexample" });
    expect(res.status).toBe(403);
    expect(connectYouTube).not.toHaveBeenCalled();
    expect(writes()).toEqual([]);
    access = adminGrant;
    expect((await send(POST, "POST", { platform: "youtube", input: "@churchexample" })).status).toBe(201);
  });

  it("401 without a session", async () => {
    user = null;
    expect((await send(POST, "POST", { platform: "youtube", input: "@x" })).status).toBe(401);
    expect(connectYouTube).not.toHaveBeenCalled();
  });

  it("rate limits per person and per listing, with Retry-After", async () => {
    checkRateLimit.mockResolvedValueOnce({ success: true, resetMs: 0 }).mockResolvedValueOnce({ success: false, resetMs: 30_000 });
    const res = await send(POST, "POST", { platform: "youtube", input: "@churchexample" });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("30");
    expect(checkRateLimit).toHaveBeenCalledWith(`social-connect:${USER}`, expect.any(Object));
    expect(checkRateLimit).toHaveBeenCalledWith(`social-connect-listing:${ORG}`, { limit: 10, windowMs: 3_600_000 });
    expect(connectYouTube).not.toHaveBeenCalled();
  });

  it("400 for bad JSON, another platform, or something that is not a YouTube link; 503 with no key", async () => {
    expect((await send(POST, "POST", "{nope")).status).toBe(400);
    expect((await send(POST, "POST", { platform: "instagram", input: "@x" })).status).toBe(400);
    expect((await send(POST, "POST", { platform: "youtube", input: "https://evil.example/@x" })).status).toBe(400);
    vi.stubEnv("YOUTUBE_API_KEY", "");
    expect((await send(POST, "POST", { platform: "youtube", input: "@churchexample" })).status).toBe(503);
    expect(connectYouTube).not.toHaveBeenCalled();
  });

  it("connects the listing named by the access check (never one from the body) with the parsed reference and the server key", async () => {
    const res = await send(POST, "POST", { platform: "youtube", input: "https://youtu.be/dQw4w9WgXcQ", contributor_id: "99999999-9999-4999-8999-999999999999" });
    expect(res.status).toBe(201);
    expect(connectYouTube).toHaveBeenCalledWith(expect.anything(), ORG, { by: "video", value: "dQw4w9WgXcQ" }, KEY);
  });

  it("maps YouTube refusals to fixed messages and statuses", async () => {
    for (const [code, status] of [["not_found", 422], ["quota", 503], ["key_rejected", 503], ["unavailable", 502], ["store_failed", 500]] as const) {
      connectYouTube.mockResolvedValueOnce({ ok: false, code });
      const res = await send(POST, "POST", { platform: "youtube", input: "@churchexample" });
      expect(res.status).toBe(status);
      expect((await res.json()).code).toBe(code);
    }
  });

  it("a different channel moves the livestream source to the new address", async () => {
    answers["contributor_social_accounts.select"] = { data: { ...account, profile_url: "https://www.youtube.com/@oldchannel" }, error: null };
    await send(POST, "POST", { platform: "youtube", input: "@churchexample" });
    const update = ops.find((o) => o.table === "listing_sources" && o.op === "update")!;
    expect(update.args[0]).toEqual({ url: account.profile_url, last_checked_at: null, last_status: null });
    expect(ops).toContainEqual({ table: "listing_sources", op: "eq", args: ["url", "https://www.youtube.com/@oldchannel"] });
  });
});

describe("PATCH: suggest livestreams as events", () => {
  it("owner only", async () => {
    access = editor;
    expect((await send(PATCH, "PATCH", { platform: "youtube", livestreams: true })).status).toBe(403);
    expect(writes()).toEqual([]);
  });

  it("needs a connected channel and the owner's automatic-updates consent", async () => {
    answers["contributor_social_accounts.select"] = { data: null, error: null };
    expect((await send(PATCH, "PATCH", { platform: "youtube", livestreams: true })).status).toBe(409);
    answers["contributor_social_accounts.select"] = { data: account, error: null };
    answers["contributors.select"] = { data: { auto_update_level: "off" }, error: null };
    const res = await send(PATCH, "PATCH", { platform: "youtube", livestreams: true });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("automation_off");
    expect(writes()).toEqual([]);
  });

  it("on: adds (or re-enables) the channel as a YouTube listing source", async () => {
    expect((await send(PATCH, "PATCH", { platform: "youtube", livestreams: true })).status).toBe(200);
    const up = ops.find((o) => o.table === "listing_sources" && o.op === "upsert")!;
    expect(up.args).toEqual([{ contributor_id: ORG, kind: "youtube", url: account.profile_url, enabled: true }, { onConflict: "contributor_id,kind,url" }]);
  });

  it("the 12-source cap answers 409 with a plain message", async () => {
    answers["listing_sources.upsert"] = { data: null, error: { message: "too_many_sources" } };
    expect((await send(PATCH, "PATCH", { platform: "youtube", livestreams: true })).status).toBe(409);
  });

  it("off: switches every YouTube source of the listing off", async () => {
    expect((await send(PATCH, "PATCH", { platform: "youtube", livestreams: false })).status).toBe(200);
    expect(ops.find((o) => o.table === "listing_sources" && o.op === "update")!.args[0]).toEqual({ enabled: false });
  });

  it("400 for anything but a boolean", async () => {
    expect((await send(PATCH, "PATCH", { platform: "youtube", livestreams: "yes" })).status).toBe(400);
  });
});

describe("PATCH: choose what shows in the Explore pull-up (migration 213)", () => {
  const choose = (extra: Record<string, unknown> = {}) => ({ platform: "youtube", item: "aaaaaaaaaaa", show_in_explore: false, ...extra });
  const postUpdates = () => ops.filter((o) => o.table === "contributor_social_posts" && o.op === "update");

  beforeEach(() => {
    answers["contributor_social_posts.update"] = { data: [{ external_id: "aaaaaaaaaaa" }], error: null };
  });

  it("owner only: an editor gets 403 and nothing is written", async () => {
    access = editor;
    expect((await send(PATCH, "PATCH", choose())).status).toBe(403);
    expect(writes()).toEqual([]);
  });

  it("401 without a session", async () => {
    user = null;
    expect((await send(PATCH, "PATCH", choose())).status).toBe(401);
    expect(writes()).toEqual([]);
  });

  it("writes only the flag, on this listing's own account and the named item", async () => {
    const res = await send(PATCH, "PATCH", choose());
    expect(res.status).toBe(200);
    expect(postUpdates().map((o) => o.args)).toEqual([[{ show_in_explore: false }]]);
    const eqs = ops.filter((o) => o.table === "contributor_social_posts" && o.op === "eq").map((o) => o.args);
    expect(eqs).toEqual(expect.arrayContaining([["account_id", account.id], ["contributor_id", ORG], ["external_id", "aaaaaaaaaaa"]]));
    expect(writes().filter((o) => o.table !== "contributor_social_posts")).toEqual([]);
  });

  it("never takes the listing, the account or any other column from the body", async () => {
    await send(PATCH, "PATCH", choose({ contributor_id: "99999999-9999-4999-8999-999999999999", account_id: "x", title: "hijack" }));
    expect(postUpdates().map((o) => o.args)).toEqual([[{ show_in_explore: false }]]);
    const eqs = ops.filter((o) => o.op === "eq").map((o) => o.args);
    expect(eqs).not.toContainEqual(["contributor_id", "99999999-9999-4999-8999-999999999999"]);
  });

  it("400 for an unknown platform, a missing or odd item id, or a flag that is not a boolean", async () => {
    for (const body of [choose({ platform: "myspace" }), choose({ item: "" }), choose({ item: "a b" }), choose({ item: "x".repeat(200) }), choose({ item: 5 })]) {
      expect((await send(PATCH, "PATCH", body)).status).toBe(400);
    }
    expect((await send(PATCH, "PATCH", choose({ show_in_explore: "no" }))).status).toBe(400);
    expect(writes()).toEqual([]);
  });

  it("404 when that platform is not connected, and when the item is no longer among the latest", async () => {
    answers["contributor_social_accounts.select"] = { data: null, error: null };
    expect((await send(PATCH, "PATCH", choose())).status).toBe(404);
    expect(postUpdates()).toEqual([]);
    answers["contributor_social_accounts.select"] = { data: account, error: null };
    answers["contributor_social_posts.update"] = { data: [], error: null };
    expect((await send(PATCH, "PATCH", choose())).status).toBe(404);
  });

  it("503 with a fixed phrase before the migration is applied; 500 for any other failure", async () => {
    answers["contributor_social_posts.update"] = { data: null, error: { code: "42703", message: 'column "show_in_explore" of relation "contributor_social_posts" does not exist' } };
    const res = await send(PATCH, "PATCH", choose());
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("Choosing what shows on the map is not available yet.");
    answers["contributor_social_posts.update"] = { data: null, error: { code: "XX000", message: "boom internals" } };
    const bad = await send(PATCH, "PATCH", choose());
    expect(bad.status).toBe(500);
    expect(JSON.stringify(await bad.json())).not.toContain("boom");
  });

  it("the card reads the choice, and asks again without the column before the migration", async () => {
    answers["contributor_social_posts.select"] = { data: [{ account_id: account.id, external_id: "aaaaaaaaaaa", kind: "video", title: "Sermon", url: "https://www.youtube.com/watch?v=aaaaaaaaaaa", thumbnail_url: null, published_at: "2026-12-10T08:00:00Z", starts_at: null, show_in_explore: false }], error: null };
    const body = await (await send(GET, "GET")).json();
    expect(body.youtube.items[0]).toMatchObject({ id: "aaaaaaaaaaa", in_explore: false });
    const selects = ops.filter((o) => o.table === "contributor_social_posts" && o.op === "select").map((o) => String(o.args[0]));
    expect(selects[0]).toContain("show_in_explore");
  });
});

describe("DELETE: disconnect", () => {
  it("owner only, and the platform must be named", async () => {
    access = editor;
    expect((await send(DELETE, "DELETE", undefined, "?platform=youtube")).status).toBe(403);
    access = owner;
    expect((await send(DELETE, "DELETE", undefined, "?platform=x")).status).toBe(400);
    expect(writes()).toEqual([]);
  });

  it("removes the channel (its items cascade) and its livestream source, and switches other YouTube sources off", async () => {
    expect((await send(DELETE, "DELETE", undefined, "?platform=youtube")).status).toBe(200);
    expect(writes().map((o) => `${o.table}.${o.op}`)).toEqual(["listing_sources.delete", "listing_sources.update", "contributor_social_accounts.delete"]);
  });
});
