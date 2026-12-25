import { describe, it, expect, vi, beforeEach } from "vitest";

/** GET /api/v1/contributors/<slug> carries what the Contributor shows (`display`, migration 225); null while it cannot be read. */
const A = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
let answer: { data: unknown; error: unknown };
const rpc = vi.fn((name: string) => Promise.resolve(name === "display_for" ? answer : { data: 0, error: null }));
function from(table: string) {
  const chain: Record<string, unknown> = {};
  for (const op of ["select", "eq", "is", "gt", "gte", "lt", "lte", "in", "or", "not", "order", "range", "limit"]) chain[op] = () => chain;
  chain.maybeSingle = () => Promise.resolve({ data: table === "contributors" ? { id: A, full_name: "Probe Org" } : null, error: null });
  chain.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(res);
  return chain;
}
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(() => Promise.resolve({ from, rpc })) }));
vi.mock("@/lib/v1Gate", () => ({ gateV1: vi.fn().mockResolvedValue({ key: null, identifier: "test" }) }));
const { GET } = await import("@/app/api/v1/contributors/[slug]/route");
const get = () => GET(new Request("http://localhost/api/v1/contributors/probe-org"), { params: Promise.resolve({ slug: "probe-org" }) });

beforeEach(() => { rpc.mockClear(); });

describe("GET /api/v1/contributors/<slug>: display", () => {
  it("passes on what the database answers for this Contributor", async () => {
    const display = { event: { section: { show: ["gallery"], most: null, chosen: false } } };
    answer = { data: display, error: null };
    expect((await (await get()).json()).data.display).toEqual(display);
    expect(rpc).toHaveBeenCalledWith("display_for", { _contributor: A });
  });
  it("is null when the function is not there yet, and the profile still answers", async () => {
    answer = { data: null, error: { code: "PGRST202", message: "not found" } };
    const res = await get();
    expect(res.status).toBe(200);
    expect((await res.json()).data.display).toBeNull();
  });
});
