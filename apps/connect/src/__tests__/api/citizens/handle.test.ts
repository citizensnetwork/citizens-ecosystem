/**
 * GET /api/citizens/[handle] — public citizen profile by @handle.
 * Discoverable or self; strangers get 404 (no private leak beyond uniqueness).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const maybeSingle = vi.fn();
const momentsLimit = vi.fn().mockResolvedValue({ data: [], error: null });
const momentsOrder = vi.fn(() => ({ limit: momentsLimit }));
const momentsGt = vi.fn(() => ({ order: momentsOrder }));
const momentsEq = vi.fn(() => ({ gt: momentsGt }));
const momentsSelect = vi.fn(() => ({ eq: momentsEq }));

const from = vi.fn((table: string) => {
  if (table === "moments") {
    return { select: momentsSelect };
  }
  return {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    maybeSingle,
  };
});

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
  profile_video_url: "https://example.com/intro.mp4",
};

describe("GET /api/citizens/[handle]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetRouteAuth.mockResolvedValue({
      supabase: { from },
      user: null,
    });
    maybeSingle.mockResolvedValue({ data: PERSON, error: null });
    momentsLimit.mockResolvedValue({ data: [], error: null });
  });

  it("rejects malformed handles", async () => {
    const res = await mod.GET(new Request("http://localhost/api/citizens/ab"), {
      params: Promise.resolve({ handle: "ab" }),
    });
    expect(res.status).toBe(400);
  });

  it("returns display-safe fields for a discoverable handle", async () => {
    momentsLimit.mockResolvedValueOnce({
      data: [{ id: "m1", body: "Hello today", image_url: null, created_at: "2026-12-07T10:00:00Z", expires_at: "2026-12-08T10:00:00Z" }],
      error: null,
    });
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
      profile_video_url: PERSON.profile_video_url,
      moments: [{ id: "m1", body: "Hello today", image_url: null, created_at: "2026-12-07T10:00:00Z", expires_at: "2026-12-08T10:00:00Z" }],
      is_self: false,
    });
    expect(from).toHaveBeenCalledWith("profiles");
    expect(from).toHaveBeenCalledWith("moments");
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
