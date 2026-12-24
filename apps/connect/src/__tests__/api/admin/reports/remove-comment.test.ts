import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { NextResponse } from "next/server";

// POST /api/admin/reports/[id]/remove-comment: an admin deletes the reported comment, the report is resolved, the action is logged.
// The route uses the admin's own session (no service role); these tests pin the order of the effects and every refusal.

const ADMIN = "11111111-1111-4111-8111-111111111111";
const REPORT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const COMMENT = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const AUTHOR = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

type Reply = { data: unknown; error: unknown };
let ops: { table: string; op: string; payload?: unknown; filters: Record<string, unknown> }[];
let replies: Record<string, Reply>;
let admin: { ok: true; user: { id: string } } | { ok: false; deny: Response };
const logAdminAction = vi.fn();
const rateOk = { success: true, resetMs: 0 };
let rate = rateOk;

function from(table: string) {
  const call = { table, op: "select", payload: undefined as unknown, filters: {} as Record<string, unknown> };
  const chain: Record<string, unknown> = {};
  const key = () => `${table}.${call.op}`;
  const done = () => {
    ops.push(call);
    return Promise.resolve(replies[key()] ?? { data: null, error: null });
  };
  chain.select = () => chain;
  chain.update = (p: unknown) => { call.op = "update"; call.payload = p; return chain; };
  chain.delete = () => { call.op = "delete"; return chain; };
  chain.eq = (k: string, v: unknown) => { call.filters[k] = v; return chain; };
  chain.is = chain.eq;
  chain.maybeSingle = done;
  chain.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => done().then(res, rej);
  return chain;
}

vi.mock("@/lib/supabase/route", () => ({ getRouteAuth: vi.fn().mockResolvedValue({ supabase: { from }, user: { id: ADMIN } }) }));
vi.mock("@/lib/adminGuard", () => ({
  requireAdmin: vi.fn(async () => admin),
  logAdminAction: (...a: unknown[]) => logAdminAction(...a),
}));
vi.mock("@/lib/rate-limit", async () => {
  const actual = await vi.importActual<typeof import("@/lib/rate-limit")>("@/lib/rate-limit");
  return { ...actual, checkRateLimit: vi.fn(async () => rate) };
});

const { POST } = await import("@/app/api/admin/reports/[id]/remove-comment/route");

const call = (id = REPORT) =>
  POST(new NextRequest(`http://localhost/api/admin/reports/${id}/remove-comment`, { method: "POST" }), { params: Promise.resolve({ id }) });

const openReport = { data: { id: REPORT, target_type: "comment", target_id: COMMENT, status: "open" }, error: null };
const comment = { data: { id: COMMENT, user_id: AUTHOR, target_type: "news_post", target_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", body: "Bad words".padEnd(400, "!") }, error: null };
const resolved = { data: { id: REPORT, target_type: "comment", target_id: COMMENT, status: "actioned" }, error: null };

beforeEach(() => {
  ops = [];
  replies = { "reports.select": openReport, "content_comments.select": comment, "content_comments.delete": { data: null, error: null }, "reports.update": resolved };
  admin = { ok: true, user: { id: ADMIN } };
  rate = rateOk;
  logAdminAction.mockClear();
});

describe("POST /api/admin/reports/[id]/remove-comment", () => {
  it("refuses a caller who is not an admin, and touches nothing", async () => {
    admin = { ok: false, deny: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
    const res = await call();
    expect(res.status).toBe(403);
    expect(ops).toHaveLength(0);
    expect(logAdminAction).not.toHaveBeenCalled();
  });

  it("refuses when rate limited, and for an id that is not a uuid", async () => {
    rate = { success: false, resetMs: 5000 };
    const limited = await call();
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBe("5");
    rate = rateOk;
    expect((await call("nope")).status).toBe(400);
    expect(ops).toHaveLength(0);
  });

  it("404 for an unknown report, 400 for a report about something else, 409 when already resolved", async () => {
    replies["reports.select"] = { data: null, error: null };
    expect((await call()).status).toBe(404);
    replies["reports.select"] = { data: { ...openReport.data, target_type: "event" }, error: null };
    expect((await call()).status).toBe(400);
    replies["reports.select"] = { data: { ...openReport.data, status: "dismissed" }, error: null };
    expect((await call()).status).toBe(409);
    expect(ops.some((o) => o.op === "delete")).toBe(false);
  });

  it("deletes the comment, resolves the report as the admin, and logs it with a short excerpt", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ removed: true, report: { status: "actioned" } });
    const order = ops.map((o) => `${o.table}.${o.op}`);
    expect(order).toEqual(["reports.select", "content_comments.select", "content_comments.delete", "reports.update"]);
    expect(ops[2].filters).toEqual({ id: COMMENT });
    expect(ops[3].payload).toMatchObject({ status: "actioned", resolved_by: ADMIN, resolution_notes: "Comment deleted for violating guidelines." });
    expect(ops[3].filters).toEqual({ id: REPORT, status: "open" });
    expect(logAdminAction).toHaveBeenCalledTimes(1);
    const entry = logAdminAction.mock.calls[0][1] as { action: string; targetType: string; targetId: string; metadata: Record<string, unknown> };
    expect(entry).toMatchObject({ action: "comment.removed", targetType: "comment", targetId: COMMENT });
    expect(entry.metadata).toMatchObject({ report_id: REPORT, comment_author_id: AUTHOR, already_gone: false });
    expect((entry.metadata.excerpt as string).length).toBe(200);
  });

  it("a comment that is already gone still resolves the report (a retry finishes the job)", async () => {
    replies["content_comments.select"] = { data: null, error: null };
    const res = await call();
    expect(res.status).toBe(200);
    expect((await res.json()).removed).toBe(false);
    expect(ops.some((o) => o.op === "delete")).toBe(false);
    expect((logAdminAction.mock.calls[0][1] as { metadata: Record<string, unknown> }).metadata).toMatchObject({ already_gone: true, excerpt: null });
  });

  it("a failed delete leaves the report open and logs nothing", async () => {
    replies["content_comments.delete"] = { data: null, error: { code: "42501" } };
    const res = await call();
    expect(res.status).toBe(500);
    expect(ops.some((o) => o.table === "reports" && o.op === "update")).toBe(false);
    expect(logAdminAction).not.toHaveBeenCalled();
  });

  it("deletes a reported visitor post on a Place the same way (migration 223)", async () => {
    const PLACE = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    replies["reports.select"] = { data: { ...openReport.data, target_type: "place_post" }, error: null };
    replies["place_posts.select"] = { data: { id: COMMENT, user_id: AUTHOR, target_id: PLACE, body: "Bad words" }, error: null };
    const res = await call();
    expect(res.status).toBe(200);
    expect(ops.map((o) => `${o.table}.${o.op}`)).toEqual(["reports.select", "place_posts.select", "place_posts.delete", "reports.update"]);
    expect(ops[3].payload).toMatchObject({ resolution_notes: "Post deleted for violating guidelines." });
    const entry = logAdminAction.mock.calls[0][1] as { metadata: Record<string, unknown> };
    expect(entry).toMatchObject({ action: "place_post.removed", targetType: "place_post", targetId: COMMENT });
    expect(entry.metadata).toMatchObject({ comment_target_type: "place", comment_target_id: PLACE, excerpt: "Bad words" });
  });

  it("takes a reported update of an event down for good, without erasing it (migration 226)", async () => {
    const EVENT = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    replies["reports.select"] = { data: { ...openReport.data, target_type: "event_update" }, error: null };
    replies["broadcast_messages.select"] = { data: { id: COMMENT, user_id: AUTHOR, target_id: EVENT, body: "Bad words" }, error: null };
    const res = await call();
    expect(res.status).toBe(200);
    expect(ops.map((o) => `${o.table}.${o.op}`)).toEqual(["reports.select", "broadcast_messages.select", "broadcast_messages.update", "reports.update"]);
    expect(ops[1].filters).toEqual({ id: COMMENT, deleted_at: null });
    expect(Object.keys(ops[2].payload as object)).toEqual(["deleted_at"]);
    expect(ops[2].filters).toEqual({ id: COMMENT });
    const entry = logAdminAction.mock.calls[0][1] as { metadata: Record<string, unknown> };
    expect(entry).toMatchObject({ action: "event_update.removed", targetType: "event_update", targetId: COMMENT });
    expect(entry.metadata).toMatchObject({ comment_target_type: "event", comment_target_id: EVENT, excerpt: "Bad words" });
  });

  it("409 when another admin resolved the report between the read and the update", async () => {
    replies["reports.update"] = { data: null, error: null };
    expect((await call()).status).toBe(409);
    expect(logAdminAction).not.toHaveBeenCalled();
  });
});
