/**
 * GET /api/citizens/[handle] — public citizen profile by @handle.
 * Discoverable or self; strangers get 404 (no private leak beyond uniqueness).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const maybeSingle = vi.fn();
const from = vi.fn(() => ({
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  is: vi.fn().mockReturnThis(),
  maybeSingle,
}));

const mockGetRouteAuth = vi.fn();

vi.mock("@/lib/supabase/route", () => ({
  getRouteAuth: (...args: unknown[]) => mockGetRouteAuth(...args),
}));

vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
  RATE_LIMITS: { read: { limit: 120, windowMs: 60_000 } },
}));

const mod = await import("@/app/api/citizens/[handle]/route");

const PERSON = {
  id: "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
  full_name: "Grace Walker",
  avatar_url: "https://example.com/a.jpg",
  bio: "Walking with friends",
  handle: "grace_walker",
  discoverable: true,
};

describe("GET /api/citizens/[handle]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetRouteAuth.mockResolvedValue({
      supabase: { from },
      user: null,
    });
    maybeSingle.mockResolvedValue({ data: PERSON, error: null });
  });

  it("rejects malformed handles", async () => {
    const res = await mod.GET(new Request("http://localhost/api/citizens/ab"), {
      params: Promise.resolve({ handle: "ab" }),
    });
    expect(res.status).toBe(400);
  });

  it("returns display-safe fields for a discoverable handle", async () => {
    const res = await mod.GET(new Request("http://localhost/api/citizens/grace_walker"), {
      params: Promise.resolve({ handle: "Grace_Walker" }),
    });
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.data).toEqual({
      id: PERSON.id,
      full_name: PERSON.full_name,
      avatar_url: PERSON.avatar_url,
      bio: PERSON.bio,
      handle: PERSON.handle,
      discoverable: true,
      is_self: false,
    });
    expect(from).toHaveBeenCalledWith("profiles");
  });

  it("404s when the profile is not discoverable and the caller is a stranger", async () => {
    maybeSingle.mockResolvedValue({
      data: { ...PERSON, discoverable: false },
      error: null,
    });
    const res = await mod.GET(new Request("http://localhost/api/citizens/grace_walker"), {
      params: Promise.resolve({ handle: "grace_walker" }),
    });
    expect(res.status).toBe(404);
  });

  it("lets the owner see their private profile", async () => {
    maybeSingle.mockResolvedValue({
      data: { ...PERSON, discoverable: false },
      error: null,
    });
    mockGetRouteAuth.mockResolvedValue({
      supabase: { from },
      user: { id: PERSON.id },
    });
    const res = await mod.GET(new Request("http://localhost/api/citizens/grace_walker"), {
      params: Promise.resolve({ handle: "grace_walker" }),
    });
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.data.is_self).toBe(true);
    expect(j.data.discoverable).toBe(false);
  });

  it("404s when the handle does not exist", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    const res = await mod.GET(new Request("http://localhost/api/citizens/nobody_here"), {
      params: Promise.resolve({ handle: "nobody_here" }),
    });
    expect(res.status).toBe(404);
  });
});
