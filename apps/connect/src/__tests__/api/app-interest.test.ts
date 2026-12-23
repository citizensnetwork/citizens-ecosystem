import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockSupabaseClient } from "../helpers/supabase-mock";
import { resetRateLimitStore } from "@/lib/rate-limit";

// The service-role client is the table's only writer (migration 224 grants anon and authenticated no insert).
const adminClient = createMockSupabaseClient();
const makeAdmin = vi.fn(() => adminClient);
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => makeAdmin() }));

const { POST } = await import("@/app/api/app-interest/route");

function req(body: unknown, ip = "1.2.3.4") {
  return new Request("http://localhost/api/app-interest", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  makeAdmin.mockImplementation(() => adminClient);
  adminClient._chain._result.error = null;
  resetRateLimitStore();
});

describe("POST /api/app-interest (Explore's app hero, migration 224)", () => {
  it("counts a known app and kind with nothing else: no user, no address", async () => {
    const res = await POST(req({ app: "learn", kind: "want", user_id: "x", note: "hi" }));
    expect(res.status).toBe(201);
    expect(adminClient.from).toHaveBeenCalledWith("app_interest");
    expect(adminClient._chain.insert).toHaveBeenCalledWith({ app: "learn", kind: "want" });
  });

  it("counts a tab for every app on the hero", async () => {
    for (const app of ["connect", "wear", "learn", "impact", "move"]) {
      const res = await POST(req({ app, kind: "tab" }, `9.9.9.${app.length}`));
      expect(res.status, app).toBe(201);
    }
  });

  it.each([
    [{ app: "jobs", kind: "tab" }],
    [{ app: "learn", kind: "like" }],
    [{ app: 3, kind: "tab" }],
    [{}],
    ["not json"],
    [null],
  ])("refuses %j without writing", async (body) => {
    const res = await POST(req(body));
    expect(res.status).toBe(400);
    expect(adminClient._chain.insert).not.toHaveBeenCalled();
  });

  it("rate-limits one address", async () => {
    let last = 0;
    for (let i = 0; i < 31; i += 1) last = (await POST(req({ app: "move", kind: "tab" }, "5.5.5.5"))).status;
    expect(last).toBe(429);
  });

  it("answers 503 when the table is not there yet, or the service role is not set", async () => {
    adminClient._chain._result.error = { code: "42P01", message: "relation does not exist" };
    expect((await POST(req({ app: "impact", kind: "want" }))).status).toBe(503);
    makeAdmin.mockImplementation(() => { throw new Error("Missing env"); });
    expect((await POST(req({ app: "impact", kind: "want" }, "6.6.6.6"))).status).toBe(503);
  });
});
