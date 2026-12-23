import { describe, it, expect, vi, beforeEach } from "vitest";

/** POST /api/listing-taps (migration 225): the closed lists, the rate limit, and best effort while the database change is not live. */

const rpc = vi.fn();
const checkRateLimit = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: (...a: unknown[]) => checkRateLimit(...a), RATE_LIMITS: { mutation: {} } }));

const { POST } = await import("@/app/api/listing-taps/route");
const ID = "e0000000-0000-4000-8000-000000000001";
const post = (body: unknown) => POST(new Request("http://localhost/api/listing-taps", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: true, error: null });
  checkRateLimit.mockReset().mockResolvedValue({ success: true });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/listing-taps", () => {
  it("counts through the database function, with the platform for a social tap only", async () => {
    expect((await post({ entity_type: "event", entity_id: ID, kind: "social", platform: "youtube" })).status).toBe(201);
    expect((await post({ entity_type: "place", entity_id: ID, kind: "open", platform: "youtube" })).status).toBe(201);
    expect(rpc.mock.calls.map((c) => c[1])).toEqual([
      { _entity_type: "event", _entity_id: ID, _kind: "social", _platform: "youtube" },
      { _entity_type: "place", _entity_id: ID, _kind: "open", _platform: "" },
    ]);
  });
  it("refuses what is not on the lists before it touches the database", async () => {
    for (const bad of ["{", "null", { entity_type: "user", entity_id: ID, kind: "open" }, { entity_type: "event", entity_id: "1", kind: "open" }, { entity_type: "event", entity_id: ID, kind: "buy" }, { entity_type: "event", entity_id: ID, kind: "social", platform: "You Tube" }, { entity_type: "event", entity_id: ID, kind: "social" }]) {
      expect((await post(bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect(rpc).not.toHaveBeenCalled();
  });
  it("stops at the rate limit, and says 503 while the function is not there", async () => {
    checkRateLimit.mockResolvedValueOnce({ success: false });
    expect((await post({ entity_type: "event", entity_id: ID, kind: "open" })).status).toBe(429);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } });
    expect((await post({ entity_type: "event", entity_id: ID, kind: "open" })).status).toBe(503);
  });
});
