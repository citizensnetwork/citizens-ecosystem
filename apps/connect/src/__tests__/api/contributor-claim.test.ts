import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockSupabaseClient } from "../helpers/supabase-mock";
import { resetRateLimitStore } from "@/lib/rate-limit";

const mockClient = createMockSupabaseClient();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn().mockResolvedValue(mockClient),
}));
// A bearer request would otherwise ask the real auth server who the token belongs to: answer from the mock client instead.
vi.mock("@/lib/supabase/route", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/supabase/route")>()),
  getRouteAuth: async () => {
    const { data } = await mockClient.auth.getUser();
    return { supabase: mockClient, user: data.user };
  },
}));

const { GET, POST } = await import("@/app/api/contributor/claim/route");

const USER_ID = "11111111-2222-3333-4444-555555555555";

const getReq = () => new Request("http://localhost/api/contributor/claim", { method: "GET" });
const postReq = () => new Request("http://localhost/api/contributor/claim", { method: "POST", headers: { Authorization: "Bearer test-token" } });
const signedIn = () => mockClient.auth.getUser.mockResolvedValueOnce({ data: { user: { id: USER_ID } }, error: null });
const signedOut = () => mockClient.auth.getUser.mockResolvedValueOnce({ data: { user: null }, error: null });
const rpcCalls = () => mockClient.rpc.mock.calls.map((c) => c[0]);

beforeEach(() => {
  vi.clearAllMocks();
  mockClient.rpc.mockReset();
  resetRateLimitStore();
});

describe("GET /api/contributor/claim — the read-only question (C10)", () => {
  it("401 when signed out, and asks the database nothing", async () => {
    signedOut();
    expect((await GET(getReq())).status).toBe(401);
    expect(mockClient.rpc).not.toHaveBeenCalled();
  });

  it("calls only the read-only peek, never a claim", async () => {
    signedIn();
    mockClient.rpc.mockResolvedValueOnce({ data: { found: false }, error: null });
    const res = await GET(getReq());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ found: false });
    expect(rpcCalls()).toEqual(["peek_claimable_listing"]);
  });

  it("passes on only the fields the confirm screen shows, never an address", async () => {
    signedIn();
    mockClient.rpc.mockResolvedValueOnce({
      data: {
        found: true, mode: "attach", eligible: true, name: "Grace Outreach", slug: "grace-outreach", kind: "ministry",
        category: "outreach-missions", logo_url: "https://cdn.test/l.png", created_at: "2026-10-21T00:00:00Z",
        claim_email: "o@example.com", placeholder_id: "p1",
      },
      error: null,
    });
    const json = await (await GET(getReq())).json();
    expect(json).toEqual({
      found: true, mode: "attach", eligible: true, name: "Grace Outreach", slug: "grace-outreach", kind: "ministry",
      category: "outreach-missions", logo_url: "https://cdn.test/l.png",
    });
    expect(JSON.stringify(json)).not.toContain("@");
  });

  it("a mode it does not know is treated as attach, and eligible only when exactly true", async () => {
    signedIn();
    mockClient.rpc.mockResolvedValueOnce({ data: { found: true, mode: "weird", eligible: "yes", name: "X" }, error: null });
    const json = await (await GET(getReq())).json();
    expect(json).toMatchObject({ mode: "attach", eligible: false });
  });

  it("an unverified address is answered like nothing waiting (found false)", async () => {
    signedIn();
    mockClient.rpc.mockResolvedValueOnce({ data: { found: false, reason: "email_not_verified" }, error: null });
    expect(await (await GET(getReq())).json()).toEqual({ found: false });
  });

  it("500 when the RPC errors", async () => {
    signedIn();
    mockClient.rpc.mockResolvedValueOnce({ data: null, error: { message: "boom" } });
    expect((await GET(getReq())).status).toBe(500);
  });
});

describe("POST /api/contributor/claim — Confirm", () => {
  it("returns 401 when unauthenticated", async () => {
    signedOut();
    expect((await POST(postReq())).status).toBe(401);
    expect(mockClient.rpc).not.toHaveBeenCalled();
  });

  it("a cookie session alone is refused: Confirm is bearer-only, so a cross-site request can never press it (CSRF)", async () => {
    for (const headers of [{}, { Authorization: "" }, { Authorization: "Bearer " }, { Authorization: "Basic abc" }, { Cookie: "sb-x-auth-token=abc" }] as Record<string, string>[]) {
      signedIn(); // even though the cookie would resolve a user
      const res = await POST(new Request("http://localhost/api/contributor/claim", { method: "POST", headers }));
      expect(res.status, JSON.stringify(headers)).toBe(401);
    }
    expect(mockClient.rpc).not.toHaveBeenCalled();
  });

  it("attach: the person becomes an owner of the listing that was made for their email", async () => {
    signedIn();
    mockClient.rpc.mockResolvedValueOnce({ data: { success: true, slug: "grace-outreach", contributor_id: "org-1" }, error: null });
    const res = await POST(postReq());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, mode: "attach", slug: "grace-outreach", contributor_id: "org-1" });
    expect(rpcCalls()).toEqual(["claim_admin_created_contributor"]);
  });

  it.each([
    ["nothing_to_claim", 404],
    ["email_not_verified", 403],
    ["not_eligible", 409],
  ])("passes on the refusal %s as %i", async (reason, status) => {
    signedIn();
    mockClient.rpc.mockResolvedValueOnce({ data: { success: false, reason }, error: null });
    const res = await POST(postReq());
    expect(res.status).toBe(status);
    expect((await res.json()).error).toBe(reason);
  });

  it("returns 500 when the RPC errors", async () => {
    signedIn();
    mockClient.rpc.mockResolvedValueOnce({ data: null, error: { message: "boom" } });
    expect((await POST(postReq())).status).toBe(500);
  });

  it("takes no input: nothing in the request can choose which listing is claimed", async () => {
    signedIn();
    mockClient.rpc.mockResolvedValueOnce({ data: { success: true, slug: "s" }, error: null });
    await POST(new Request("http://localhost/api/contributor/claim?id=victim&slug=other", { method: "POST", headers: { Authorization: "Bearer test-token" }, body: JSON.stringify({ placeholder_id: "victim", email: "v@example.com" }) }));
    for (const call of mockClient.rpc.mock.calls) expect(call).toHaveLength(1); // the name only: no arguments
  });

  it("is rate limited per user", async () => {
    let limited = false;
    for (let i = 0; i < 40 && !limited; i++) {
      signedIn();
      mockClient.rpc.mockResolvedValueOnce({ data: { success: false, reason: "nothing_to_claim" }, error: null });
      limited = (await POST(postReq())).status === 429;
    }
    expect(limited).toBe(true);
  });
});
