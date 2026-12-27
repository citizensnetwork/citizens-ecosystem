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

// person_details_shown (migration 230): one row when this caller may open the page, none when they may not
const shown = vi.fn();
const rpc = vi.fn(() => ({ maybeSingle: shown }));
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
  cover_photo_urls: [{ url: "https://example.com/c.jpg", caption: null }, { url: "https://example.com/old.jpg", caption: null }],
  bio: "Walking with friends",
  handle: "grace_walker",
  discoverable: true,
  profile_video_url: "https://example.com/intro.mp4",
};

describe("GET /api/citizens/[handle]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetRouteAuth.mockResolvedValue({
      supabase: { from, rpc },
      user: null,
    });
    maybeSingle.mockResolvedValue({ data: PERSON, error: null });
    momentsLimit.mockResolvedValue({ data: [], error: null });
    shown.mockResolvedValue({ data: null, error: null });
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
      cover_url: "https://example.com/c.jpg",
      bio: PERSON.bio,
      handle: PERSON.handle,
      discoverable: true,
      profile_video_url: PERSON.profile_video_url,
      details: null,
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

  it("opens a private page to whoever the database lets in, with only what it gives them", async () => {
    maybeSingle.mockResolvedValue({ data: { ...PERSON, discoverable: false }, error: null });
    const row = { home_area: "Hatfield", website_url: null, instagram_handle: "grace", whatsapp_number: "+27821234567" };
    shown.mockResolvedValue({ data: row, error: null });
    const res = await mod.GET(new Request("http://localhost/api/citizens/grace_walker"), { params: Promise.resolve({ handle: "grace_walker" }) });
    expect(res.status).toBe(200);
    expect((await res.json()).data.details).toEqual(row);
    expect(rpc).toHaveBeenCalledWith("person_details_shown", { p_person: PERSON.id });
  });

  it("before migration 230 a private page stays closed and an open one stays open", async () => {
    shown.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "not found" } });
    const get = () => mod.GET(new Request("http://localhost/api/citizens/grace_walker"), { params: Promise.resolve({ handle: "grace_walker" }) });
    expect((await get()).status).toBe(200);
    maybeSingle.mockResolvedValue({ data: { ...PERSON, discoverable: false }, error: null });
    expect((await get()).status).toBe(404);
  });

  it("lets the owner see their private profile", async () => {
    maybeSingle.mockResolvedValue({
      data: { ...PERSON, discoverable: false },
      error: null,
    });
    mockGetRouteAuth.mockResolvedValue({
      supabase: { from, rpc },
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
