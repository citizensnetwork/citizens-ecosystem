/**
 * The public event feed and event page carry place_id, purpose and bring_items (migration 212). Until the founder applies that
 * migration the database has no such columns: both routes ask again without them, and still keep lets_starter when it exists.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const E1 = "b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a21";

type Call = { table: string; ops: [string, unknown[]][] };
let calls: Call[] = [];
let eventResults: { data: unknown; error: unknown }[] = [];

function from(table: string) {
  const call: Call = { table, ops: [] };
  calls.push(call);
  const chain: Record<string, unknown> = {};
  const record = (op: string) => (...args: unknown[]) => {
    call.ops.push([op, args]);
    return chain;
  };
  for (const op of ["select", "eq", "gte", "lte", "not", "order", "range", "is", "or"]) chain[op] = record(op);
  chain.in = record("in");
  chain.limit = record("limit");
  chain.maybeSingle = () => Promise.resolve(eventResults.shift() ?? { data: null, error: null });
  chain.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
    Promise.resolve(
      table === "events" ? (eventResults.shift() ?? { data: [], error: null }) : { data: [], error: null, count: 0 },
    ).then(res, rej);
  return chain;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn().mockResolvedValue({ from }),
}));
vi.mock("@/lib/v1Gate", () => ({
  gateV1: vi.fn().mockResolvedValue({ key: null, identifier: "test" }),
}));

const listMod = await import("@/app/api/v1/events/route");
const detailMod = await import("@/app/api/v1/events/[id]/route");

const eventsCalls = () => calls.filter((c) => c.table === "events");
const op = (c: Call, name: string) => c.ops.filter(([n]) => n === name).map(([, a]) => a);

beforeEach(() => {
  calls = [];
  eventResults = [];
});

const missingPlace = { code: "42703", message: "column events.place_id does not exist" };
const missingLets = { code: "PGRST204", message: "Could not find the 'lets_starter' column of 'events' in the schema cache" };
const selected = (c: Call) => String(op(c, "select")[0][0]).split(",");

describe("GET /api/v1/events place columns", () => {
  it("asks for place_id, purpose and bring_items and passes them through", async () => {
    eventResults = [{ data: [{ id: E1, place_id: "p1", purpose: "Pray together", bring_items: ["Bible"], latitude: null, longitude: null }], error: null }];
    const res = await listMod.GET(new Request("http://localhost/api/v1/events"));
    const body = await res.json();
    expect(body.data[0]).toMatchObject({ place_id: "p1", purpose: "Pray together", bring_items: ["Bible"] });
    expect(selected(eventsCalls()[0])).toEqual(expect.arrayContaining(["place_id", "purpose", "bring_items", "lets_starter"]));
  });

  it("retries without them when migration 212 is not applied, keeping lets_starter", async () => {
    eventResults = [{ data: null, error: missingPlace }, { data: [{ id: E1, latitude: null, longitude: null }], error: null }];
    const res = await listMod.GET(new Request("http://localhost/api/v1/events"));
    expect(res.status).toBe(200);
    const listed = eventsCalls();
    expect(listed).toHaveLength(2);
    expect(selected(listed[1])).not.toContain("place_id");
    expect(selected(listed[1])).toContain("lets_starter");
  });

  it("drops both layers when neither migration is applied", async () => {
    eventResults = [
      { data: null, error: missingPlace },
      { data: null, error: missingLets },
      { data: [{ id: E1, latitude: null, longitude: null }], error: null },
    ];
    const res = await listMod.GET(new Request("http://localhost/api/v1/events"));
    expect(res.status).toBe(200);
    const last = eventsCalls().at(-1)!;
    expect(selected(last)).not.toContain("place_id");
    expect(selected(last)).not.toContain("lets_starter");
  });

  it("answers a real error with 500", async () => {
    eventResults = [{ data: null, error: { code: "XX000", message: "boom" } }];
    expect((await listMod.GET(new Request("http://localhost/api/v1/events"))).status).toBe(500);
  });
});

describe("GET /api/v1/events/[id] place columns", () => {
  const ctx = { params: Promise.resolve({ id: E1 }) };

  it("returns the new columns", async () => {
    eventResults = [{ data: { id: E1, place_id: "p1", purpose: "Worship", bring_items: ["Water"] }, error: null }];
    const res = await detailMod.GET(new Request(`http://localhost/api/v1/events/${E1}`), ctx);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toMatchObject({ place_id: "p1", purpose: "Worship", bring_items: ["Water"] });
  });

  it("retries without them when the columns are missing", async () => {
    eventResults = [{ data: null, error: missingPlace }, { data: { id: E1 }, error: null }];
    const res = await detailMod.GET(new Request(`http://localhost/api/v1/events/${E1}`), ctx);
    expect(res.status).toBe(200);
    const listed = eventsCalls();
    expect(selected(listed[1])).not.toContain("place_id");
    expect(selected(listed[1])).toContain("lets_starter");
  });
});
