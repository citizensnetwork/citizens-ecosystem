import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabaseClient } from "../helpers/supabase-mock";
import { resetRateLimitStore } from "@/lib/rate-limit";

const db = createMockSupabaseClient();
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn().mockResolvedValue(db) }));
const { GET } = await import("@/app/api/share/[kind]/[key]/route");

const ORG = "99999999-2222-4333-8444-555555555555";
const PLACE = "88888888-2222-4333-8444-555555555555";
const org = { id: ORG, full_name: "Copper Kettle Coffee", contributor_slug: "copper-kettle", bio: "Small-batch coffee.", logo_url: "https://i.example/logo.png", avatar_url: null, cover_photo_urls: [{ url: "https://i.example/cover.jpg" }], page_plain: false };
const ask = async (kind: string, key: string) => {
  const res = await GET(new Request(`https://connect.example/api/share/${kind}/${key}`), { params: Promise.resolve({ kind, key }) });
  const page = new DOMParser().parseFromString(await res.text(), "text/html");
  return { res, meta: (k: string) => page.querySelector(`meta[property='${k}'],meta[name='${k}']`)?.getAttribute("content") ?? null };
};
const next = (data: unknown, code?: string) => db._chain.maybeSingle.mockResolvedValueOnce({ data, error: code ? { code } : null });

beforeEach(() => { vi.clearAllMocks(); db._chain.maybeSingle.mockReset(); resetRateLimitStore(); });

describe("GET /api/share/[kind]/[key]", () => {
  it("gives an organisation's name, words and cover, read by the rules of its public page", async () => {
    next(org);
    const { res, meta } = await ask("c", "copper-kettle");
    expect(res.status).toBe(200);
    expect([meta("og:title"), meta("og:description"), meta("og:image"), meta("twitter:card")]).toEqual(["Copper Kettle Coffee", "Small-batch coffee.", "https://i.example/cover.jpg", "summary_large_image"]);
    expect(meta("og:url")).toMatch(/\/c\/copper-kettle$/);
    for (const rule of [["contributor_status", "approved"], ["contributor_hidden", false]]) expect(db._chain.eq).toHaveBeenCalledWith(...rule);
    expect(db._chain.is).toHaveBeenCalledWith("deleted_at", null);
    expect(res.headers.get("vary")).toBe("User-Agent");
  });
  it("shows the logo of a page that opens without a photo", async () => {
    next({ ...org, page_plain: true });
    const { meta } = await ask("c", "copper-kettle");
    expect([meta("og:image"), meta("twitter:card")]).toEqual(["https://i.example/logo.png", "summary"]);
  });
  it("gives a place its own look, and its organisation's where it has none", async () => {
    const place = { id: PLACE, name: "The roastery", description: null, image_url: null, contributor_id: ORG };
    next({ ...place, place_looks: { logo_url: "https://i.example/own.png", plain: true } }); next(org);
    expect((await ask("p", PLACE)).meta("og:image")).toBe("https://i.example/own.png");
    next(null, "PGRST200"); next(place); next(org);
    expect((await ask("p", PLACE)).meta("og:image")).toBe("https://i.example/cover.jpg");
    expect(db._chain.eq).toHaveBeenCalledWith("status", "published");
  });
  it("only reads events that are published and public", async () => {
    next({ title: "Carols", description: "Sing along.", image_url: "https://i.example/e.jpg", contributor_id: null });
    expect((await ask("e", PLACE)).meta("og:title")).toBe("Carols");
    for (const rule of [["status", "published"], ["visibility", "public"]]) expect(db._chain.eq).toHaveBeenCalledWith(...rule);
  });
  it("answers 404 with nothing but the app's name for what is not there, not public, or not a page", async () => {
    next(null);
    for (const [kind, key] of [["c", "nobody"], ["p", "not-an-id"], ["e", "1 or 1=1"], ["constructor", "x"], ["u", "ann"]]) {
      const { res, meta } = await ask(kind, key);
      expect(res.status, kind).toBe(404);
      expect(meta("og:title")).toBe("Citizens Connect");
      expect(meta("og:image")).toBeNull();
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
  });
});
