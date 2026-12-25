import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * GET /api/v1/moments/live (migration 219): ids only, approved Contributors only.
 */

const A = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
const B = "b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22";
const C = "c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33";
const NOW = Date.parse("2026-12-17T20:00:00Z");

type Call = { table: string; ops: [string, unknown[]][] };
let calls: Call[] = [];
let answers: Record<string, { data: unknown; error: unknown }> = {};

function from(table: string) {
  const call: Call = { table, ops: [] };
  calls.push(call);
  const chain: Record<string, unknown> = {};
  const record = (op: string) => (...args: unknown[]) => {
    call.ops.push([op, args]);
    return chain;
  };
  for (const op of ["select", "eq", "gt", "gte", "lt", "lte", "in", "or", "not", "order", "range", "limit", "is"]) {
    chain[op] = record(op);
  }
  chain.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
    Promise.resolve(answers[table] ?? { data: [], error: null }).then(res, rej);
  return chain;
}

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn().mockResolvedValue({ from }) }));
vi.mock("@/lib/v1Gate", () => ({ gateV1: vi.fn().mockResolvedValue({ key: null, identifier: "test" }) }));

const { GET } = await import("@/app/api/v1/moments/live/route");
const get = () => GET(new Request("http://localhost/api/v1/moments/live"));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  calls = [];
  answers = {};
});

describe("GET /api/v1/moments/live", () => {
  it("returns live Moment ids for approved Contributors only (incl. about_* narrowing)", async () => {
    answers.moments = {
      data: [
        { id: "m1", contributor_id: A, about_place_id: null, about_event_id: null },
        { id: "m2", contributor_id: B, about_place_id: null, about_event_id: null },
        { id: "m3", contributor_id: C, about_place_id: "place-1", about_event_id: null },
      ],
      error: null,
    };
    // B is a citizen / not approved — omitted from the contributors answer.
    answers.contributors = { data: [{ id: A }, { id: C }], error: null };
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toContain("s-maxage=60");
    const json = await res.json();
    expect(json.data.moments).toEqual([
      { id: "m1", contributor_id: A, about_place_id: null, about_event_id: null },
      { id: "m3", contributor_id: C, about_place_id: "place-1", about_event_id: null },
    ]);
    expect(calls.filter((c) => c.table === "moments")).toHaveLength(1);
    expect(calls.filter((c) => c.table === "contributors")).toHaveLength(1);
  });

  it("returns an empty list when there are no live Moments", async () => {
    answers.moments = { data: [], error: null };
    const json = await (await get()).json();
    expect(json.data.moments).toEqual([]);
    expect(calls.filter((c) => c.table === "contributors")).toHaveLength(0);
  });

  it("a failed Moments read returns an empty list, never 500", async () => {
    answers.moments = { data: null, error: { message: "boom" } };
    const res = await get();
    expect(res.status).toBe(200);
    expect((await res.json()).data.moments).toEqual([]);
  });

  it("a failed contributors filter returns an empty list", async () => {
    answers.moments = { data: [{ id: "m1", contributor_id: A }], error: null };
    answers.contributors = { data: null, error: { message: "boom" } };
    const res = await get();
    expect(res.status).toBe(200);
    expect((await res.json()).data.moments).toEqual([]);
  });
});
