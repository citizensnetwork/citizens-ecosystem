import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

/** /api/contributor/[handle]/drafts: what an owner began and did not finish. The table's column is `data`; the app calls it `body`. */
const ME = "11111111-1111-4111-8111-111111111111";
const DRAFT = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
const calls: [string, unknown][] = [];
const client = {
  from: (t: string) => {
    const chain: Record<string, unknown> = {};
    for (const k of ["select", "eq", "order", "limit", "insert", "update", "delete"]) chain[k] = (v: unknown) => { calls.push([`${t}.${k}`, v]); return chain; };
    chain.single = () => Promise.resolve({ data: { id: DRAFT }, error: null });
    chain.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [{ id: DRAFT, draft_type: "event", title: "Garden day", body: { title: "Garden day" } }], error: null }).then(ok);
    return chain;
  },
};
let role: string | null = "owner";
vi.mock("@/lib/supabase/route", () => ({ getRouteAuth: vi.fn(async () => ({ supabase: client, user: { id: ME } })) }));
vi.mock("@/lib/dashboard/access", () => ({ checkDashboardAccess: vi.fn(async () => ({ hasAccess: !!role, role, contributorId: ME })) }));
vi.mock("@/lib/dashboard/permissions", () => ({ canAdministerListing: () => role === "owner", isDashboardViewer: () => role === "viewer" }));
vi.mock("@/lib/dashboard/activity", () => ({ recordContributorMutation: vi.fn(async () => {}) }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: vi.fn(async () => ({ success: true })), RATE_LIMITS: { mutation: {} } }));

const { GET, POST, PATCH } = await import("@/app/api/contributor/[handle]/drafts/route");
const ctx = { params: Promise.resolve({ handle: "hope-centre" }) };
const ask = (method: string, body?: unknown) => new NextRequest("http://localhost/api/contributor/hope-centre/drafts", { method, ...(body ? { body: JSON.stringify(body) } : {}) });
const written = (k: string) => calls.find(([n]) => n === `contributor_drafts.${k}`)?.[1] as Record<string, unknown> | undefined;

beforeEach(() => { calls.length = 0; role = "owner"; });

describe("/api/contributor/[handle]/drafts", () => {
  it("reads the form from the column that exists, under the name the app knows", async () => {
    const res = await GET(ask("GET"), ctx);
    expect((await res.json()).drafts[0].body).toEqual({ title: "Garden day" });
    expect(written("select")).toContain("body:data");
  });
  it("writes it there too, on a new draft and on a changed one", async () => {
    expect((await POST(ask("POST", { draft_type: "event", title: "Garden day", body: { title: "Garden day" } }), ctx)).status).toBe(201);
    expect(written("insert")).toEqual({ contributor_id: ME, draft_type: "event", title: "Garden day", data: { title: "Garden day" } });
    expect((await PATCH(ask("PATCH", { id: DRAFT, title: "Garden day 2", body: { title: "Garden day 2" } }), ctx)).status).toBe(200);
    expect(written("update")).toMatchObject({ title: "Garden day 2", data: { title: "Garden day 2" } });
    expect(written("update")).not.toHaveProperty("body");
  });
  it("refuses what is not a form, and one far too large", async () => {
    for (const body of [undefined, null, [], "x", { words: "x".repeat(70_000) }]) {
      expect((await POST(ask("POST", { draft_type: "event", title: "Garden day", body }), ctx)).status).toBe(400);
    }
    expect((await PATCH(ask("PATCH", { id: DRAFT, body: { words: "x".repeat(70_000) } }), ctx)).status).toBe(400);
    expect(written("insert")).toBeUndefined();
    expect(written("update")).toBeUndefined();
  });
  it("is the owner's alone to write", async () => {
    role = "editor";
    expect((await POST(ask("POST", { draft_type: "event", title: "a", body: {} }), ctx)).status).toBe(403);
    role = "viewer";
    expect((await GET(ask("GET"), ctx)).status).toBe(403);
  });
});
