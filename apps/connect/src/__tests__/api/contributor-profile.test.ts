import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockSupabaseClient } from "../helpers/supabase-mock";
import { resetRateLimitStore } from "@/lib/rate-limit";

const mockClient = createMockSupabaseClient();

const own = await vi.hoisted(async () => (await import("../helpers/own-contributor")).mockOwn());
vi.mock("@/lib/contributors/own", () => own.module);
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn(() => mockClient) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn().mockResolvedValue(mockClient),
}));

const { POST } = await import("@/app/api/contributor/profile/route");

const USER_ID = "11111111-2222-3333-4444-555555555555";
const ORG_ID = "99999999-2222-4333-8444-555555555555";

function req(body: unknown) {
  return new Request("http://localhost/api/contributor/profile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function mockApprovedContributor() {
  mockClient.auth.getUser.mockResolvedValueOnce({
    data: { user: { id: USER_ID } },
    error: null,
  });
  own.owns(ORG_ID);
}

beforeEach(() => {
  vi.clearAllMocks();
  resetRateLimitStore();
});

describe("POST /api/contributor/profile", () => {
  it("401 when unauthenticated", async () => {
    mockClient.auth.getUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    const res = await POST(req({ bio: "Hello" }));
    expect(res.status).toBe(401);
  });

  it("403 when not an approved contributor", async () => {
    mockClient.auth.getUser.mockResolvedValueOnce({
      data: { user: { id: USER_ID } },
      error: null,
    });
    own.owns(null);
    const res = await POST(req({ bio: "Hello" }));
    expect(res.status).toBe(403);
  });

  it("keeps the page's own colour, and refuses anything that is none (migration 235)", async () => {
    mockApprovedContributor();
    expect((await POST(req({ page_colour: "red;}" }))).status).toBe(400);
    mockApprovedContributor();
    expect((await POST(req({ page_colour: "#1F5F66", page_plain: true }))).status).toBe(200);
    expect(mockClient._chain.update).toHaveBeenCalledWith(expect.objectContaining({ page_colour: "#1f5f66", page_plain: true }));
  });

  it("keeps the two colours that go with it, each on its own, and takes them away again (migration 241)", async () => {
    for (const bad of [{ page_accent: "gold" }, { page_ground: "#12345" }]) { mockApprovedContributor(); expect((await POST(req(bad))).status).toBe(400); }
    mockApprovedContributor();
    expect((await POST(req({ page_colour: "#b80000", page_accent: "#0A0908", page_ground: "" }))).status).toBe(200);
    expect(mockClient._chain.update).toHaveBeenCalledWith(expect.objectContaining({ page_colour: "#b80000", page_accent: "#0a0908", page_ground: null }));
  });

  it("400 when contributor_contact_email is not a valid email", async () => {
    mockApprovedContributor();
    const res = await POST(req({ contributor_contact_email: "not-an-email" }));
    expect(res.status).toBe(400);
  });

  it("400 when contributor_contact_email exceeds the max length", async () => {
    mockApprovedContributor();
    const longLocal = "a".repeat(250);
    const res = await POST(req({ contributor_contact_email: `${longLocal}@example.com` }));
    expect(res.status).toBe(400);
  });

  it("200 and persists a trimmed, lower-cased contact email", async () => {
    mockApprovedContributor();
    const res = await POST(req({ contributor_contact_email: "  Hello@ExampleChurch.ORG  " }));
    expect(res.status).toBe(200);
    expect(mockClient._chain.update).toHaveBeenCalledWith(
      expect.objectContaining({ contributor_contact_email: "hello@examplechurch.org" }),
    );
    // the organisation's row, never the person's
    expect(mockClient.from).toHaveBeenCalledWith("contributors");
    expect(mockClient._chain.eq).toHaveBeenCalledWith("id", ORG_ID);
    expect(mockClient._chain.eq).not.toHaveBeenCalledWith("id", USER_ID);
  });

  it("200 and clears the contact email when sent empty", async () => {
    mockApprovedContributor();
    const res = await POST(req({ contributor_contact_email: "" }));
    expect(res.status).toBe(200);
    expect(mockClient._chain.update).toHaveBeenCalledWith(
      expect.objectContaining({ contributor_contact_email: null }),
    );
  });

  it("persists open_to_collaborate only as a boolean", async () => {
    mockApprovedContributor();
    const on = await POST(req({ open_to_collaborate: true }));
    expect(on.status).toBe(200);
    expect(mockClient._chain.update).toHaveBeenCalledWith(
      expect.objectContaining({ open_to_collaborate: true }),
    );

    mockApprovedContributor();
    const off = await POST(req({ open_to_collaborate: false }));
    expect(off.status).toBe(200);
    expect(mockClient._chain.update).toHaveBeenCalledWith(
      expect.objectContaining({ open_to_collaborate: false }),
    );
  });

  it("400 when open_to_collaborate is not a boolean, and writes nothing", async () => {
    mockApprovedContributor();
    const res = await POST(req({ open_to_collaborate: "true", bio: "Hello" }));
    expect(res.status).toBe(400);
    expect(mockClient._chain.update).not.toHaveBeenCalled();
  });

  it("403 for a citizen, so the flag is not written", async () => {
    mockClient.auth.getUser.mockResolvedValueOnce({
      data: { user: { id: USER_ID } },
      error: null,
    });
    own.owns(null);
    const res = await POST(req({ open_to_collaborate: true }));
    expect(res.status).toBe(403);
    expect(mockClient._chain.update).not.toHaveBeenCalled();
  });

  it("rejects a request payload trying to smuggle a disallowed key", async () => {
    mockApprovedContributor();
    const res = await POST(req({ role: "admin", bio: "Hi" }));
    expect(res.status).toBe(200);
    expect(mockClient._chain.update).toHaveBeenCalledWith(
      expect.not.objectContaining({ role: expect.anything() }),
    );
  });
});
