import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const SECRET = "s".repeat(40);
const KEY = "AIzaTEST_key_0000000000000000000000";

let rows: { id: string; contributor_id: string; external_id: string; profiles?: unknown }[] = [];
let readError: { code: string } | null = null;
const calls: unknown[][] = [];
function from(table: string) {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "eq", "or", "is", "order", "limit"]) {
    chain[m] = (...a: unknown[]) => {
      calls.push([table, m, ...a]);
      return chain;
    };
  }
  chain.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: readError ? null : rows, error: readError }).then(res);
  return chain;
}
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn(() => ({ from })) }));
const refreshYouTube = vi.fn();
vi.mock("@/lib/social/accounts", async () => {
  const actual = await vi.importActual<typeof import("@/lib/social/accounts")>("@/lib/social/accounts");
  return { ...actual, refreshYouTube: (...a: unknown[]) => refreshYouTube(...a) };
});

const { GET } = await import("@/app/api/cron/social-sync/route");
const req = (auth?: string) => new Request("http://localhost/api/cron/social-sync", { headers: auth ? { Authorization: auth } : {} });
const row = (i: number) => ({ id: `acc-${i}`, contributor_id: `org-${i}`, external_id: `UC${String(i).padStart(22, "0")}`, profiles: { role: "contributor" } });

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.stubEnv("YOUTUBE_API_KEY", KEY);
  rows = [row(1), row(2), row(3)];
  readError = null;
  calls.length = 0;
  refreshYouTube.mockReset();
  refreshYouTube.mockResolvedValue({ ok: true });
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/cron/social-sync", () => {
  it("fails closed: 503 without a long CRON_SECRET, 401 for a wrong one, and reads nothing", async () => {
    vi.stubEnv("CRON_SECRET", "short");
    expect((await GET(req(`Bearer short`))).status).toBe(503);
    vi.stubEnv("CRON_SECRET", SECRET);
    expect((await GET(req("Bearer nope"))).status).toBe(401);
    expect((await GET(req())).status).toBe(401);
    expect(calls).toEqual([]);
  });

  it("does nothing without a YouTube key", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", "");
    expect(await (await GET(req(`Bearer ${SECRET}`))).json()).toEqual({ skipped: "youtube_not_configured" });
    expect(calls).toEqual([]);
  });

  it("reads only stale YouTube channels of public listings, oldest first, and refreshes each by id (never passing the join)", async () => {
    const body = await (await GET(req(`Bearer ${SECRET}`))).json();
    expect(body).toMatchObject({ due: 3, refreshed: 3, failed: 0, not_found: 0, left: 0, stopped: null });
    const q = calls.map((c) => c.slice(1));
    expect(q).toContainEqual(["eq", "platform", "youtube"]);
    expect(q).toContainEqual(["eq", "profiles.role", "contributor"]);
    expect(q).toContainEqual(["eq", "profiles.contributor_status", "approved"]);
    expect(q).toContainEqual(["eq", "profiles.contributor_hidden", false]);
    expect(q).toContainEqual(["is", "profiles.deleted_at", null]);
    expect(q.find((c) => c[0] === "or")![1]).toMatch(/^last_synced_at\.is\.null,last_synced_at\.lt\.\d{4}-/);
    expect(q).toContainEqual(["order", "last_synced_at", { ascending: true, nullsFirst: true }]);
    expect(refreshYouTube).toHaveBeenCalledWith(expect.anything(), { id: "acc-1", contributor_id: "org-1", external_id: row(1).external_id }, KEY);
  });

  it("a quota refusal stops the run; the rest is left for tomorrow", async () => {
    rows = Array.from({ length: 20 }, (_, i) => row(i));
    refreshYouTube.mockResolvedValue({ ok: false, code: "quota" });
    const body = await (await GET(req(`Bearer ${SECRET}`))).json();
    expect(body.stopped).toBe("quota");
    expect(body.refreshed).toBe(0);
    expect(body.left).toBeGreaterThan(0);
    expect(refreshYouTube.mock.calls.length).toBeLessThanOrEqual(4);
  });

  it("counts a vanished channel apart from other failures, and keeps going", async () => {
    refreshYouTube.mockResolvedValueOnce({ ok: false, code: "not_found" }).mockResolvedValueOnce({ ok: false, code: "unavailable" });
    const body = await (await GET(req(`Bearer ${SECRET}`))).json();
    expect(body).toMatchObject({ refreshed: 1, not_found: 1, failed: 1, stopped: null });
  });

  it("500 when the read fails", async () => {
    readError = { code: "XX000" };
    expect((await GET(req(`Bearer ${SECRET}`))).status).toBe(500);
  });
});
