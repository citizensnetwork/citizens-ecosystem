import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockSupabaseClient } from "../helpers/supabase-mock";
import { resetRateLimitStore } from "@/lib/rate-limit";

const mockClient = createMockSupabaseClient();
const mockAdmin = {
  from: mockClient.from,
  storage: {
    from: vi.fn().mockReturnValue({
      upload: vi.fn().mockResolvedValue({ error: null }),
      getPublicUrl: vi
        .fn()
        .mockReturnValue({ data: { publicUrl: "https://cdn.example/u1/covers/1.jpg" } }),
      remove: vi.fn().mockResolvedValue({ error: null }),
    }),
  },
};

const own = await vi.hoisted(async () => (await import("../helpers/own-contributor")).mockOwn());
vi.mock("@/lib/contributors/own", () => own.module);
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn().mockResolvedValue(mockClient),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: vi.fn(() => mockAdmin),
}));

const { POST, PATCH, DELETE } = await import("@/app/api/contributor/cover-photos/route");

const USER_ID = "11111111-2222-3333-4444-555555555555";
const ORG_ID = "99999999-2222-4333-8444-555555555555";

function makeFormReq(file: File | null, caption?: string, first = false): Request {
  const fd = new FormData();
  if (file) fd.append("file", file);
  if (caption) fd.append("caption", caption);
  if (first) fd.append("first", "1");
  // JSDOM doesn't fully serialise multipart bodies through `Request`. Stub
  // `formData()` directly so the route can read the FormData without parsing
  // multipart in test.
  const req = new Request("http://localhost/api/contributor/cover-photos", {
    method: "POST",
  });
  Object.defineProperty(req, "formData", {
    value: () => Promise.resolve(fd),
  });
  return req;
}

function makeJsonReq(method: "PATCH" | "DELETE", body: unknown, search = "") {
  return new Request(
    `http://localhost/api/contributor/cover-photos${search}`,
    {
      method,
      headers: { "Content-Type": "application/json" },
      body: method === "DELETE" ? undefined : JSON.stringify(body),
    },
  );
}

function imageFile(name = "cover.jpg", size = 200_000, type = "image/jpeg"): File {
  const data = new Uint8Array(size);
  return new File([data], name, { type });
}

beforeEach(() => {
  vi.clearAllMocks();
  resetRateLimitStore();
});

function mockApprovedContributor(coverPhotos: unknown[] = [], gallery: string[] = []) {
  own.owns(ORG_ID);
  mockClient.auth.getUser.mockResolvedValueOnce({
    data: { user: { id: USER_ID } },
    error: null,
  });
  mockClient._chain.maybeSingle.mockResolvedValueOnce({
    data: {
      id: ORG_ID,
      cover_photo_urls: coverPhotos,
      gallery_urls: gallery,
    },
    error: null,
  });
}

describe("POST /api/contributor/cover-photos", () => {
  it("401 when unauthenticated", async () => {
    mockClient.auth.getUser.mockResolvedValueOnce({
      data: { user: null },
      error: null,
    });
    const res = await POST(makeFormReq(imageFile()));
    expect(res.status).toBe(401);
  });

  it("403 when not an approved contributor", async () => {
    mockClient.auth.getUser.mockResolvedValueOnce({
      data: { user: { id: USER_ID } },
      error: null,
    });
    own.owns(null);
    const res = await POST(makeFormReq(imageFile()));
    expect(res.status).toBe(403);
  });

  it("400 when no file is provided", async () => {
    mockApprovedContributor();
    const res = await POST(makeFormReq(null));
    expect(res.status).toBe(400);
  });

  it("400 when MIME type is not allowed (SVG rejected)", async () => {
    mockApprovedContributor();
    const res = await POST(makeFormReq(imageFile("evil.svg", 1000, "image/svg+xml")));
    expect(res.status).toBe(400);
  });

  it("400 when already at 5-photo cap", async () => {
    mockApprovedContributor([
      { url: "https://x/1" },
      { url: "https://x/2" },
      { url: "https://x/3" },
      { url: "https://x/4" },
      { url: "https://x/5" },
    ]);
    const res = await POST(makeFormReq(imageFile()));
    expect(res.status).toBe(400);
  });

  it("appends new photo and returns updated list", async () => {
    mockApprovedContributor([]);
    // POST re-reads the row before writing to mitigate TOCTOU at the cap.
    mockClient._chain.maybeSingle.mockResolvedValueOnce({
      data: { cover_photo_urls: [] },
      error: null,
    });
    const res = await POST(makeFormReq(imageFile(), "Hello"));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(Array.isArray(json.photos)).toBe(true);
    expect(json.photos).toHaveLength(1);
    expect(json.photos[0].caption).toBe("Hello");
  });

  it("puts a new cover in place of the first, also when there are five", async () => {
    const five = [1, 2, 3, 4, 5].map((n) => ({ url: `https://x/${n}`, caption: null }));
    mockApprovedContributor(five);
    mockClient._chain.maybeSingle.mockResolvedValueOnce({ data: { cover_photo_urls: five }, error: null });
    const res = await POST(makeFormReq(imageFile(), undefined, true));
    expect(res.status).toBe(200);
    const { photos } = await res.json();
    expect(photos.map((p: { url: string }) => p.url)).toEqual(["https://cdn.example/u1/covers/1.jpg", "https://x/2", "https://x/3", "https://x/4", "https://x/5"]);
  });

  it("409 when a concurrent upload filled the cap between auth-check and write (TOCTOU)", async () => {
    mockApprovedContributor([{ url: "https://x/1" }]);
    // Fresh re-read returns a full list (another request slipped in).
    mockClient._chain.maybeSingle.mockResolvedValueOnce({
      data: {
        cover_photo_urls: [
          { url: "https://x/1" },
          { url: "https://x/2" },
          { url: "https://x/3" },
          { url: "https://x/4" },
          { url: "https://x/5" },
        ],
      },
      error: null,
    });
    const res = await POST(makeFormReq(imageFile()));
    expect(res.status).toBe(409);
  });
});

describe("PATCH /api/contributor/cover-photos", () => {
  it("rejects unknown URLs (no off-platform injection)", async () => {
    mockApprovedContributor([{ url: "https://cdn.example/u1/covers/1.jpg" }]);
    const res = await PATCH(
      makeJsonReq("PATCH", {
        photos: [{ url: "https://evil.example/x.jpg" }],
      }),
    );
    expect(res.status).toBe(400);
  });

  it("accepts re-order of existing URLs", async () => {
    mockApprovedContributor([
      { url: "https://cdn.example/a.jpg" },
      { url: "https://cdn.example/b.jpg" },
    ]);
    const res = await PATCH(
      makeJsonReq("PATCH", {
        photos: [
          { url: "https://cdn.example/b.jpg", caption: "B" },
          { url: "https://cdn.example/a.jpg" },
        ],
      }),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.photos[0].url).toBe("https://cdn.example/b.jpg");
    expect(json.photos[0].caption).toBe("B");
  });

  it("keeps what matters in a photo, and takes one from the page's own gallery (page editor, 2026-12-29)", async () => {
    mockApprovedContributor([{ url: "https://cdn.example/a.jpg" }], ["https://cdn.example/g.jpg"]);
    const res = await PATCH(makeJsonReq("PATCH", { photos: [{ url: "https://cdn.example/g.jpg", focus: { x: 0.25, y: 0.75, r: 1.5, more: "x" } }, { url: "https://cdn.example/a.jpg", focus: { x: 9, y: 0, r: 1 } }] }));
    expect(res.status).toBe(200);
    const { photos } = await res.json();
    expect(photos[0]).toMatchObject({ url: "https://cdn.example/g.jpg", focus: { x: 0.25, y: 0.75, r: 1.5 } });
    expect(photos[0].focus).not.toHaveProperty("more");
    expect(photos[1]).not.toHaveProperty("focus");
  });

  it("400 when payload exceeds the 5-photo cap", async () => {
    mockApprovedContributor([
      { url: "https://cdn.example/a.jpg" },
    ]);
    const tooMany = Array.from({ length: 6 }, () => ({
      url: "https://cdn.example/a.jpg",
    }));
    const res = await PATCH(makeJsonReq("PATCH", { photos: tooMany }));
    expect(res.status).toBe(400);
  });

  it("400 when payload contains duplicate URLs", async () => {
    mockApprovedContributor([
      { url: "https://cdn.example/a.jpg" },
      { url: "https://cdn.example/b.jpg" },
    ]);
    const res = await PATCH(
      makeJsonReq("PATCH", {
        photos: [
          { url: "https://cdn.example/a.jpg" },
          { url: "https://cdn.example/a.jpg" },
        ],
      }),
    );
    expect(res.status).toBe(400);
  });
});

describe("DELETE /api/contributor/cover-photos", () => {
  it("400 on invalid index", async () => {
    mockApprovedContributor([{ url: "https://cdn.example/a.jpg" }]);
    const res = await DELETE(makeJsonReq("DELETE", null, "?index=5"));
    expect(res.status).toBe(400);
  });

  it("removes the entry at the given index", async () => {
    mockApprovedContributor([
      { url: "https://cdn.example/a.jpg" },
      { url: "https://cdn.example/b.jpg" },
    ]);
    const res = await DELETE(makeJsonReq("DELETE", null, "?index=0"));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.photos).toHaveLength(1);
    expect(json.photos[0].url).toBe("https://cdn.example/b.jpg");
  });
});
