import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { resetRateLimitStore } from "@/lib/rate-limit";

// Explore's Wear tiles read Wear through this route, because Wear's API sends no CORS headers
// (founder, 2026-12-23: "I don't see Wear images integrated").
const { GET } = await import("@/app/api/wear-window/route");

const req = (query: string, ip = "1.2.3.4") =>
  new Request("http://localhost/api/wear-window" + query, { headers: { "x-forwarded-for": ip, cookie: "sb=secret" } });

let upstream: ReturnType<typeof vi.fn>;
beforeEach(() => {
  resetRateLimitStore();
  upstream = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ items: [{ id: "b1" }] }) }));
  vi.stubGlobal("fetch", upstream);
});
afterEach(() => vi.unstubAllGlobals());

describe("GET /api/wear-window (Wear's public reads, from Connect's own origin)", () => {
  it.each([
    ["?r=brands", "https://219.co.za/citizens/wear/api/brands?limit=12"],
    ["?r=concepts", "https://219.co.za/citizens/wear/api/concepts?limit=12"],
    ["?r=brand&slug=cornerstone-apparel", "https://219.co.za/citizens/wear/api/brands/cornerstone-apparel"],
  ])("%s reads only %s and passes the JSON back", async (query, url) => {
    const res = await GET(req(query));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [{ id: "b1" }] });
    expect(upstream).toHaveBeenCalledTimes(1);
    const [called, init] = upstream.mock.calls[0] as [string, { headers: Record<string, string> }];
    expect(called).toBe(url);
    // nothing of the visitor goes to Wear
    expect(JSON.stringify(init.headers)).not.toContain("secret");
  });

  it.each([[""], ["?r=feed"], ["?r=brand"], ["?r=brand&slug=../admin"], ["?r=brand&slug=A%20B"]])(
    "refuses %s without reading Wear",
    async (query) => {
      const res = await GET(req(query));
      expect(res.status).toBe(400);
      expect(upstream).not.toHaveBeenCalled();
    },
  );

  it("answers 502 when Wear fails or is unreachable", async () => {
    upstream.mockImplementationOnce(() => Promise.resolve({ ok: false, json: () => Promise.resolve({}) }));
    expect((await GET(req("?r=brands"))).status).toBe(502);
    upstream.mockImplementationOnce(() => Promise.reject(new Error("offline")));
    expect((await GET(req("?r=concepts"))).status).toBe(502);
  });

  it("rate-limits one address", async () => {
    let last = 0;
    for (let i = 0; i < 121; i += 1) last = (await GET(req("?r=brands", "6.6.6.6"))).status;
    expect(last).toBe(429);
  });
});
