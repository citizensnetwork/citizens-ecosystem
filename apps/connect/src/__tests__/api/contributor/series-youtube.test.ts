/** POST /api/contributor/[handle]/series/youtube: who may ask, and that a refusal is a code and never YouTube's own words. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { YouTubeError } from "@/lib/social/youtube";

const ORG = "11111111-1111-4111-8111-111111111111";
const USER = "33333333-3333-4333-8333-333333333333";
let access: Record<string, unknown>;
vi.mock("@/lib/dashboard/access", () => ({ checkDashboardAccess: vi.fn(async () => access) }));
let user: { id: string } | null;
vi.mock("@/lib/supabase/route", () => ({ getRouteAuth: vi.fn(async () => ({ supabase: {}, user })) }));
const checkRateLimit = vi.fn();
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: (...a: unknown[]) => checkRateLimit(...a) }));
const videosOf = vi.fn();
vi.mock("@/lib/social/youtube", async () => ({ ...(await vi.importActual<typeof import("@/lib/social/youtube")>("@/lib/social/youtube")), videosOf: (...a: unknown[]) => videosOf(...a) }));
const { POST } = await import("@/app/api/contributor/[handle]/series/youtube/route");

const LINK = "https://www.youtube.com/playlist?list=PLabcdefghijklmnop";
const ask = async (body: unknown = { input: LINK }) => {
  const res = await POST(new NextRequest("http://localhost/api/contributor/x/series/youtube", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }), { params: Promise.resolve({ handle: "x" }) });
  return { status: res.status, body: await res.json() };
};
const as = (teamRole: string) => ({ hasAccess: true, isOwner: teamRole === "owner", isAdminWithAccess: false, contributorId: ORG, teamRole });

beforeEach(() => {
  access = as("editor");
  user = { id: USER };
  checkRateLimit.mockReset();
  checkRateLimit.mockResolvedValue({ success: true, resetMs: 0 });
  videosOf.mockReset();
  videosOf.mockResolvedValue({ title: "Real talk", more: false, videos: [
    { id: "aaaaaaaaaaa", title: "One", channel: "C", seconds: 60, plays: true }, { id: "bbbbbbbbbbb", title: "Two", channel: "C", seconds: null, plays: false }] });
  vi.stubEnv("YOUTUBE_API_KEY", "AIzaTEST_key_0000000000000000000000");
});
afterEach(() => vi.unstubAllEnvs());

describe("looking at a pasted link", () => {
  it("gives an editor what plays here, and how many don't", async () => {
    expect(await ask()).toEqual({ status: 200, body: { title: "Real talk", videos: [{ id: "aaaaaaaaaaa", title: "One", channel: "C", seconds: 60 }], left_out: 1, more: false } });
    expect(checkRateLimit.mock.calls.map((c) => c[0])).toEqual([`series-look:${ORG}`, `series-look:${USER}`]);
  });
  it("is for whoever may edit the page", async () => {
    access = as("viewer");
    expect((await ask()).status).toBe(403);
    access = { hasAccess: false };
    expect((await ask()).status).toBe(403);
    expect(videosOf).not.toHaveBeenCalled();
  });
  it("asks YouTube nothing about what isn't a link of theirs", async () => {
    for (const body of [{ input: "https://elsewhere.example/?list=PLabcdefghijklmnop" }, {}, "not json"]) expect(await ask(body)).toEqual({ status: 422, body: { error: "not_a_link" } });
    expect(videosOf).not.toHaveBeenCalled();
  });
  it("stops at the limit, and without a key", async () => {
    checkRateLimit.mockResolvedValue({ success: false, resetMs: 5000 });
    expect((await ask()).status).toBe(429);
    vi.stubEnv("YOUTUBE_API_KEY", "");
    expect(await ask()).toEqual({ status: 503, body: { error: "unavailable" } });
  });
  it.each([["not_found", 404], ["quota", 503], ["unavailable", 502]] as const)("says %s in a code", async (code, status) => {
    videosOf.mockRejectedValue(new YouTubeError(code));
    expect(await ask()).toEqual({ status, body: { error: code } });
  });
});
