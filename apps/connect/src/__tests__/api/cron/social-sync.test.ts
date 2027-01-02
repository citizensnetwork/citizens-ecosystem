import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const SECRET = "s".repeat(40);
const KEY = "AIzaTEST_key_0000000000000000000000";

type Row = { id: string; contributor_id: string; platform: string; external_id: string; handle: string | null; display_name: string; profile_url: string; contributors?: unknown };
let rows: Row[] = [];
let metaRows: Row[] = [];
let tiktokRows: Row[] = [];
let readError: { code: string } | null = null;
/** How many YouTube channels there are, and what the database says to a ticket. */
let channels = 3;
let ticketOk: unknown = true;
let ticketError: { code: string } | null = null;
const rpc = vi.fn(async () => ({ data: ticketOk, error: ticketError }));
const calls: unknown[][] = [];
/** Answers the YouTube read with `rows`, the Facebook/Instagram read with `metaRows` and the TikTok read with `tiktokRows`. */
function from(table: string) {
  const chain: Record<string, unknown> = {};
  let platforms: string[] = [];
  for (const m of ["select", "delete", "lt", "eq", "in", "or", "is", "order", "limit"]) {
    chain[m] = (...a: unknown[]) => {
      calls.push([table, m, ...a]);
      if (m === "in" && a[0] === "platform") platforms = a[1] as string[];
      return chain;
    };
  }
  chain.then = (res: (v: unknown) => unknown) =>
    Promise.resolve({ data: readError ? null : platforms.includes("youtube") ? rows : platforms.includes("tiktok") ? tiktokRows : metaRows, count: channels, error: readError }).then(res);
  return chain;
}
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn(() => ({ from, rpc })) }));
const refreshYouTube = vi.fn();
const refreshMeta = vi.fn();
const refreshTikTok = vi.fn();
vi.mock("@/lib/social/accounts", async () => {
  const actual = await vi.importActual<typeof import("@/lib/social/accounts")>("@/lib/social/accounts");
  return { ...actual, refreshYouTube: (...a: unknown[]) => refreshYouTube(...a), refreshMeta: (...a: unknown[]) => refreshMeta(...a), refreshTikTok: (...a: unknown[]) => refreshTikTok(...a) };
});

const { GET, youtubeMinutes } = await import("@/app/api/cron/social-sync/route");
const req = (auth?: string) => new Request("http://localhost/api/cron/social-sync", { headers: auth ? { Authorization: auth } : {} });
const row = (i: number): Row => ({
  id: `acc-${i}`, contributor_id: `org-${i}`, platform: "youtube", external_id: `UC${String(i).padStart(22, "0")}`,
  handle: null, display_name: "Org", profile_url: "https://www.youtube.com/channel/x", contributors: { contributor_status: "approved" },
});
const page = (i: number): Row => ({ ...row(i), id: `fb-${i}`, platform: "facebook", external_id: String(1000 + i), profile_url: "https://www.facebook.com/x" });
const stripped = (r: Row) => {
  const { contributors: _join, ...rest } = r;
  void _join;
  return rest;
};

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.stubEnv("YOUTUBE_API_KEY", KEY);
  vi.stubEnv("META_APP_ID", "");
  vi.stubEnv("META_APP_SECRET", "");
  vi.stubEnv("SOCIAL_TOKEN_KEY", "");
  vi.stubEnv("TIKTOK_CLIENT_KEY", "");
  vi.stubEnv("TIKTOK_CLIENT_SECRET", "");
  rows = [row(1), row(2), row(3)];
  metaRows = [];
  tiktokRows = [];
  readError = null;
  channels = 3;
  ticketOk = true;
  ticketError = null;
  rpc.mockClear();
  calls.length = 0;
  refreshYouTube.mockReset();
  refreshYouTube.mockResolvedValue({ ok: true });
  refreshMeta.mockReset();
  refreshMeta.mockResolvedValue({ ok: true });
  refreshTikTok.mockReset();
  refreshTikTok.mockResolvedValue({ ok: true });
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

  it("reads no accounts when none of YouTube, Meta and TikTok is set up (it still clears unfinished logins)", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", "");
    expect(await (await GET(req(`Bearer ${SECRET}`))).json()).toEqual({ skipped: "not_configured" });
    expect(calls.every((c) => c[0] === "contributor_social_pending")).toBe(true);
    expect(calls.some((c) => c[1] === "delete")).toBe(true);
  });

  it("reads only stale YouTube channels of public listings, oldest first, and refreshes each by id (never passing the join)", async () => {
    const body = await (await GET(req(`Bearer ${SECRET}`))).json();
    expect(body).toEqual({ youtube: { due: 3, refreshed: 3, failed: 0, not_found: 0, left: 0, stopped: null }, meta: "not_configured", tiktok: "not_configured" });
    const q = calls.map((c) => c.slice(1));
    expect(q).toContainEqual(["in", "platform", ["youtube"]]);
    expect(q).toContainEqual(["eq", "contributors.contributor_status", "approved"]);
    expect(q).toContainEqual(["eq", "contributors.contributor_hidden", false]);
    expect(q).toContainEqual(["is", "contributors.deleted_at", null]);
    expect(q).toContainEqual(["order", "updated_at", { ascending: true }]);
    expect(refreshYouTube).toHaveBeenCalledWith(expect.anything(), stripped(row(1)), KEY);
    expect(refreshMeta).not.toHaveBeenCalled();
  });

  /** Minutes ago, in the two halves of what is due: an account that works, and one that needs its owner. */
  const waits = () => calls.filter((c) => c[1] === "or").map((c) => {
    const m = /^and\(status\.eq\.active,updated_at\.lt\.([^)]+)\),and\(status\.eq\.needs_attention,updated_at\.lt\.([^)]+)\)$/.exec(c[2] as string)!;
    return [m[1], m[2]].map((t) => Math.round((Date.now() - Date.parse(t)) / 60_000));
  });

  it("leaves alone what was looked at in the last 12 minutes, and asks for one that needs its owner once a day", async () => {
    await GET(req(`Bearer ${SECRET}`));
    expect(waits()).toEqual([[12, 1200]]);
  });

  it("makes YouTube channels wait longer when there are many, so a day stays within Google's 10,000 units", async () => {
    channels = 200;
    await GET(req(`Bearer ${SECRET}`));
    expect(waits()).toEqual([[108, 1200]]);
    for (const n of [0, 1, 22, 23, 100, 500, 2_600]) expect((n * 3 * 1440) / youtubeMinutes(n)).toBeLessThanOrEqual(8_000);
    expect(youtubeMinutes(5)).toBe(12);
  });

  describe("called by the database's timer", () => {
    const ticket = "a1".repeat(32);

    it("runs on a ticket the database says yes to", async () => {
      expect(await (await GET(req(`Bearer ${ticket}`))).json()).toMatchObject({ youtube: { refreshed: 3 } });
      expect(rpc).toHaveBeenCalledWith("take_social_sync_ticket", { p_ticket: ticket });
    });

    it("reads nothing on a used or made-up ticket, when the database can't say, or when the timer isn't there", async () => {
      ticketOk = false;
      expect((await GET(req(`Bearer ${ticket}`))).status).toBe(401);
      ticketOk = null;
      ticketError = { code: "PGRST202" };
      expect((await GET(req(`Bearer ${ticket}`))).status).toBe(401);
      expect(calls).toEqual([]);
    });

    it("never asks the database about anything that isn't shaped like a ticket", async () => {
      for (const bad of ["Bearer nope", `Bearer ${ticket}0`, `Bearer ${ticket.toUpperCase()}`, `bearer ${ticket}`, ticket, ""]) expect((await GET(req(bad))).status).toBe(401);
      expect(rpc).not.toHaveBeenCalled();
    });

    it("isn't asked when Vercel's own secret is right", async () => {
      await GET(req(`Bearer ${SECRET}`));
      expect(rpc).not.toHaveBeenCalled();
    });
  });

  it("with Meta set up, refreshes Facebook and Instagram accounts too, each with Meta's settings and the token key", async () => {
    vi.stubEnv("META_APP_ID", "123456789");
    vi.stubEnv("META_APP_SECRET", "abcdef0123456789abcdef");
    vi.stubEnv("SOCIAL_TOKEN_KEY", Buffer.alloc(32, 7).toString("base64"));
    metaRows = [page(1), page(2)];
    const body = await (await GET(req(`Bearer ${SECRET}`))).json();
    expect(body.meta).toMatchObject({ due: 2, refreshed: 2, stopped: null });
    expect(calls.map((c) => c.slice(1))).toContainEqual(["in", "platform", ["facebook", "instagram"]]);
    expect(refreshMeta).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ appId: "123456789" }), expect.any(Buffer), stripped(page(1)));
  });

  it("Meta being busy stops only Meta's queue", async () => {
    vi.stubEnv("META_APP_ID", "123456789");
    vi.stubEnv("META_APP_SECRET", "abcdef0123456789abcdef");
    vi.stubEnv("SOCIAL_TOKEN_KEY", Buffer.alloc(32, 7).toString("base64"));
    metaRows = Array.from({ length: 20 }, (_, i) => page(i));
    refreshMeta.mockResolvedValue({ ok: false, code: "rate_limited" });
    const body = await (await GET(req(`Bearer ${SECRET}`))).json();
    expect(body.meta.stopped).toBe("rate_limited");
    expect(body.youtube).toMatchObject({ refreshed: 3, stopped: null });
  });

  it("with TikTok set up, refreshes TikTok accounts with TikTok's settings and the token key; TikTok being busy stops only its queue", async () => {
    vi.stubEnv("TIKTOK_CLIENT_KEY", "awabcdef12345678");
    vi.stubEnv("TIKTOK_CLIENT_SECRET", "secret_0123456789abcdef");
    vi.stubEnv("SOCIAL_TOKEN_KEY", Buffer.alloc(32, 7).toString("base64"));
    const tt = (i: number): Row => ({ ...row(i), id: `tt-${i}`, platform: "tiktok", external_id: `open_${i}`, profile_url: "https://www.tiktok.com/@x" });
    tiktokRows = [tt(1), tt(2)];
    const body = await (await GET(req(`Bearer ${SECRET}`))).json();
    expect(body.tiktok).toMatchObject({ due: 2, refreshed: 2, stopped: null });
    expect(body.meta).toBe("not_configured");
    expect(calls.map((c) => c.slice(1))).toContainEqual(["in", "platform", ["tiktok"]]);
    expect(refreshTikTok).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ clientKey: "awabcdef12345678" }), expect.any(Buffer), stripped(tt(1)));
    tiktokRows = Array.from({ length: 20 }, (_, i) => tt(i));
    refreshTikTok.mockResolvedValue({ ok: false, code: "rate_limited" });
    const busy = await (await GET(req(`Bearer ${SECRET}`))).json();
    expect(busy.tiktok.stopped).toBe("rate_limited");
    expect(busy.youtube).toMatchObject({ stopped: null });
  });

  it("a quota refusal stops the run; the rest is left for the next one", async () => {
    rows = Array.from({ length: 20 }, (_, i) => row(i));
    refreshYouTube.mockResolvedValue({ ok: false, code: "quota" });
    const body = (await (await GET(req(`Bearer ${SECRET}`))).json()).youtube;
    expect(body.stopped).toBe("quota");
    expect(body.refreshed).toBe(0);
    expect(body.left).toBeGreaterThan(0);
    expect(refreshYouTube.mock.calls.length).toBeLessThanOrEqual(4);
  });

  it("counts a vanished channel apart from other failures, and keeps going", async () => {
    refreshYouTube.mockResolvedValueOnce({ ok: false, code: "not_found" }).mockResolvedValueOnce({ ok: false, code: "unavailable" });
    const body = (await (await GET(req(`Bearer ${SECRET}`))).json()).youtube;
    expect(body).toMatchObject({ refreshed: 1, not_found: 1, failed: 1, stopped: null });
  });

  it("clears Facebook logins nobody finished, and only those past their time", async () => {
    await GET(req(`Bearer ${SECRET}`));
    const pending = calls.filter((c) => c[0] === "contributor_social_pending").map((c) => c.slice(1));
    expect(pending[0]).toEqual(["delete"]);
    expect(pending[1][0]).toBe("lt");
    expect(pending[1][1]).toBe("expires_at");
    expect(Math.abs(Date.parse(pending[1][2] as string) - Date.now())).toBeLessThan(5_000);
  });

  it("500 when the read fails", async () => {
    readError = { code: "XX000" };
    expect((await GET(req(`Bearer ${SECRET}`))).status).toBe(500);
  });
});
