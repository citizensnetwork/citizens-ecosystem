import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * The full profile page and the Explore Contributors list read two things the public API did not carry:
 *  - GET /api/v1/contributors: `followers` on every row, the S13 bucket from follower_count_public (never the `follows`
 *    table, which only the follower can read);
 *  - GET /api/v1/contributors/<slug>: `services`, each name once, from the public specialised_services table.
 */

const A = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
const B = "b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22";

type Call = { table: string; ops: [string, unknown[]][] };
let calls: Call[] = [];
let rpcCalls: { fn: string; args: { p_followee?: string } }[] = [];
let rpcAnswers: Record<string, { data: unknown; error: unknown }> = {};
let tableRows: Record<string, unknown[]> = {};
let tableErrors: Record<string, unknown> = {};

function from(table: string) {
  const call: Call = { table, ops: [] };
  calls.push(call);
  const chain: Record<string, unknown> = {};
  const record = (op: string) => (...args: unknown[]) => { call.ops.push([op, args]); return chain; };
  for (const op of ["select", "eq", "is", "gt", "gte", "lt", "lte", "in", "or", "not", "order", "range", "limit", "ilike"]) chain[op] = record(op);
  chain.maybeSingle = () => Promise.resolve(table === "contributors" ? { data: { id: A, full_name: "Probe Org" }, error: null } : { data: null, error: null });
  chain.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
    Promise.resolve({ data: tableRows[table] ?? [], error: tableErrors[table] ?? null, count: (tableRows[table] ?? []).length }).then(res, rej);
  return chain;
}
function rpc(fn: string, args: { p_followee?: string }) {
  rpcCalls.push({ fn, args });
  const answer = rpcAnswers[`${fn}:${args.p_followee}`] ?? rpcAnswers[fn];
  return Promise.resolve(answer ?? { data: null, error: null });
}
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn().mockResolvedValue({ from, rpc }) }));
vi.mock("@/lib/v1Gate", () => ({ gateV1: vi.fn().mockResolvedValue({ key: null, identifier: "test" }) }));

const list = await import("@/app/api/v1/contributors/route");
const detail = await import("@/app/api/v1/contributors/[slug]/route");

const getList = () => list.GET(new Request("http://localhost/api/v1/contributors?limit=10"));
const getDetail = () => detail.GET(new Request("http://localhost/api/v1/contributors/probe-org"), { params: Promise.resolve({ slug: "probe-org" }) });

beforeEach(() => {
  calls = [];
  rpcCalls = [];
  rpcAnswers = {};
  tableRows = {};
  tableErrors = {};
});

describe("GET /api/v1/contributors: followers", () => {
  it("puts each row's public bucket on the row, asked for that row, and never reads the follows table", async () => {
    tableRows.contributors = [{ id: A, full_name: "Alpha" }, { id: B, full_name: "Beta" }];
    rpcAnswers[`follower_count_public:${A}`] = { data: 250, error: null };
    rpcAnswers[`follower_count_public:${B}`] = { data: 0, error: null };
    const res = await getList();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.map((r: { id: string; followers: number }) => [r.id, r.followers])).toEqual([[A, 250], [B, 0]]);
    expect(rpcCalls.map((c) => c.args.p_followee).sort()).toEqual([A, B]);
    expect(calls.filter((c) => c.table === "follows" || c.table === "place_follows")).toHaveLength(0);
  });

  it("marks the rows whose Contributor has a live Moment, with one read for the page", async () => {
    tableRows.contributors = [{ id: A, full_name: "Alpha" }, { id: B, full_name: "Beta" }];
    tableRows.moments = [{ contributor_id: B }];
    const json = await (await getList()).json();
    expect(json.data.map((r: { id: string; has_moment: boolean }) => [r.id, r.has_moment])).toEqual([[A, false], [B, true]]);
    const reads = calls.filter((c) => c.table === "moments");
    expect(reads).toHaveLength(1);
    expect(reads[0].ops).toContainEqual(["in", ["contributor_id", [A, B]]]);
    expect(reads[0].ops.find((o) => o[0] === "select")?.[1]).toEqual(["contributor_id"]);
  });

  it("a failed Moments read means no rings, never a failed list", async () => {
    tableRows.contributors = [{ id: A, full_name: "Alpha" }];
    tableErrors.moments = { message: "boom" };
    const res = await getList();
    expect(res.status).toBe(200);
    expect((await res.json()).data[0].has_moment).toBe(false);
  });

  it("a failed count leaves that row at 0 and the list still comes back", async () => {
    tableRows.contributors = [{ id: A, full_name: "Alpha" }];
    rpcAnswers.follower_count_public = { data: null, error: { message: "boom" } };
    const res = await getList();
    expect(res.status).toBe(200);
    expect((await res.json()).data[0].followers).toBe(0);
  });
});

describe("GET /api/v1/contributors/<slug>: services", () => {
  it("returns each service once (any case), trimmed, from the public table, for this Contributor", async () => {
    tableRows.specialised_services = [{ service: "Counselling" }, { service: " counselling " }, { service: "Food parcels" }, { service: "" }, { service: null }];
    const res = await getDetail();
    expect(res.status).toBe(200);
    expect((await res.json()).data.services).toEqual(["Counselling", "Food parcels"]);
    const read = calls.find((c) => c.table === "specialised_services");
    expect(read?.ops).toContainEqual(["eq", ["contributor_id", A]]);
  });

  it("is an empty list when there are none or the read fails, and the profile still comes back", async () => {
    const none = await (await getDetail()).json();
    expect(none.data.services).toEqual([]);
    tableErrors.specialised_services = { message: "boom" };
    tableRows.specialised_services = [{ service: "Counselling" }];
    const failed = await getDetail();
    expect(failed.status).toBe(200);
    const j = await failed.json();
    expect(j.data.services).toEqual([]);
    expect(j.data.profile.id).toBe(A);
  });
});
