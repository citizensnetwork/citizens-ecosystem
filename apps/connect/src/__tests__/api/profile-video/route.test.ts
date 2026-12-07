/**
 * POST/DELETE /api/profile-video — intro video upload for Me + /u.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { resetRateLimitStore } from "@/lib/rate-limit";

const USER_ID = "c2eebc99-9c0b-4ef8-bb6d-6bb9bd380a33";

const mockUpdate = vi.fn().mockReturnValue({
  eq: vi.fn().mockResolvedValue({ data: null, error: null }),
});
const mockFrom = vi.fn().mockReturnValue({
  update: mockUpdate,
});

vi.mock("@/lib/supabase/route", () => ({
  getRouteAuth: vi.fn(async () => ({
    supabase: { from: mockFrom },
    user: { id: USER_ID },
  })),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: {
      from: () => ({
        upload: vi.fn().mockResolvedValue({ error: null }),
        getPublicUrl: () => ({ data: { publicUrl: "https://cdn.example/intro.mp4" } }),
      }),
    },
  }),
}));

vi.mock("@/lib/validation", () => ({
  validateMediaFile: () => null,
  detectMediaKind: () => "video",
  safeMediaExtension: () => "mp4",
}));

const { POST, DELETE } = await import("@/app/api/profile-video/route");

function makeFileRequest(file: File | null) {
  const fd = new FormData();
  if (file) fd.append("file", file);
  return new Request("http://localhost:3000/api/profile-video", { method: "POST", body: fd });
}

describe("/api/profile-video", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitStore();
    mockUpdate.mockReturnValue({
      eq: vi.fn().mockResolvedValue({ data: null, error: null }),
    });
  });

  it("POST returns 401 when signed out", async () => {
    const { getRouteAuth } = await import("@/lib/supabase/route");
    vi.mocked(getRouteAuth).mockResolvedValueOnce({
      supabase: { from: mockFrom } as never,
      user: null,
    } as never);
    const res = await POST(
      makeFileRequest(new File([new Uint8Array([1, 2, 3])], "a.mp4", { type: "video/mp4" })),
    );
    expect(res.status).toBe(401);
  });

  it("POST returns 400 when no file is provided", async () => {
    const res = await POST(makeFileRequest(null));
    expect(res.status).toBe(400);
  });

  it("POST uploads and returns profile_video_url", async () => {
    const res = await POST(
      makeFileRequest(new File([new Uint8Array([1, 2, 3, 4])], "intro.mp4", { type: "video/mp4" })),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.profile_video_url).toBe("https://cdn.example/intro.mp4");
    expect(mockUpdate).toHaveBeenCalled();
  });

  it("DELETE clears profile_video_url", async () => {
    const res = await DELETE(new Request("http://localhost:3000/api/profile-video", { method: "DELETE" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ profile_video_url: null });
    expect(mockUpdate).toHaveBeenCalledWith({ profile_video_url: null });
  });
});
