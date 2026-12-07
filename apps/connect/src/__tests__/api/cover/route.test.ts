import { describe, it, expect, vi, beforeEach } from "vitest";
import { resetRateLimitStore } from "@/lib/rate-limit";

const USER_ID = "b1eebc99-9c0b-4ef8-bb6d-6bb9bd380a22";

const mockUpdate = vi.fn().mockReturnValue({
  eq: vi.fn().mockResolvedValue({ data: null, error: null }),
});
const mockMaybeSingle = vi.fn().mockResolvedValue({
  data: { cover_photo_urls: [] },
  error: null,
});
const mockFrom = vi.fn().mockReturnValue({
  select: vi.fn().mockReturnValue({
    eq: vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle }),
  }),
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
        getPublicUrl: () => ({ data: { publicUrl: "https://cdn.example/cover.jpg" } }),
      }),
    },
  }),
}));

vi.mock("@/lib/validation", () => ({
  validateImageFile: () => null,
  safeImageExtension: () => "jpg",
}));

const { POST } = await import("@/app/api/cover/route");

function makeFileRequest(file: File | null) {
  const fd = new FormData();
  if (file) fd.append("file", file);
  return new Request("http://localhost:3000/api/cover", { method: "POST", body: fd });
}

describe("POST /api/cover", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitStore();
    mockMaybeSingle.mockResolvedValue({ data: { cover_photo_urls: [] }, error: null });
    mockUpdate.mockReturnValue({
      eq: vi.fn().mockResolvedValue({ data: null, error: null }),
    });
  });

  it("returns 401 when signed out", async () => {
    const { getRouteAuth } = await import("@/lib/supabase/route");
    vi.mocked(getRouteAuth).mockResolvedValueOnce({
      supabase: { from: mockFrom } as never,
      user: null,
    } as never);
    const res = await POST(makeFileRequest(new File([new Uint8Array([1, 2, 3])], "a.jpg", { type: "image/jpeg" })));
    expect(res.status).toBe(401);
  });

  it("returns 400 when no file is provided", async () => {
    const res = await POST(makeFileRequest(null));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "No file provided" });
  });

  it("uploads and returns cover_url", async () => {
    const res = await POST(
      makeFileRequest(new File([new Uint8Array([1, 2, 3, 4])], "cover.jpg", { type: "image/jpeg" })),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.cover_url).toBe("https://cdn.example/cover.jpg");
    expect(json.cover_photo_urls[0].url).toBe("https://cdn.example/cover.jpg");
    expect(mockUpdate).toHaveBeenCalled();
  });
});
