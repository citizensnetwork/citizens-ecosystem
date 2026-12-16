import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Connected accounts on the public read surface (migration 209): GET /api/v1/contributors/<slug> carries
 * `social.youtube`, the listing's connected channel and its cached items (RLS keeps them public only while
 * the listing is). A failed read never fails the profile.
 */
const A = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";

type Call = { table: string; ops: [string, unknown[]][] };
let calls: Call[] = [];
let single: Record<string, { data: unknown; error: unknown }> = {};
let lists: Record<string, { data: unknown; error: unknown }> = {};

function from(table: string) {
  const call: Call = { table, ops: [] };
  calls.push(call);
  const chain: Record<string, unknown> = {};
  const record = (op: string) => (...args: unknown[]) => { call.ops.push([op, args]); return chain; };
  for (const op of ["select", "eq", "gt", "gte", "lt", "lte", "in", "or", "not", "order", "range", "limit"]) chain[op] = record(op);
  chain.maybeSingle = () => Promise.resolve(table === "profiles" ? { data: { id: A, full_name: "Probe Org" }, error: null } : (single[table] ?? { data: null, error: null }));
  chain.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(lists[table] ?? { data: [], error: null }).then(res, rej);
  return chain;
}
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn().mockResolvedValue({ from, rpc: () => Promise.resolve({ data: 0, error: null }) }) }));
vi.mock("@/lib/v1Gate", () => ({ gateV1: vi.fn().mockResolvedValue({ key: null, identifier: "test" }) }));

const { GET } = await import("@/app/api/v1/contributors/[slug]/route");
const get = () => GET(new Request("http://localhost/api/v1/contributors/probe-org"), { params: Promise.resolve({ slug: "probe-org" }) });
const op = (table: string, name: string) => calls.filter((c) => c.table === table).flatMap((c) => c.ops.filter(([n]) => n === name).map(([, a]) => a));

const account = {
  id: "acc", contributor_id: A, platform: "youtube", external_id: "UCabcdefghijklmnopqrstuv", handle: "@probe",
  display_name: "Probe Org", profile_url: "https://www.youtube.com/@probe", method: "public", verified: false,
  status: "active", last_synced_at: "2026-12-16T03:41:00Z", last_status: "1 recent video",
};
const video = { external_id: "aaaaaaaaaaa", kind: "video", title: "Sermon", url: "https://www.youtube.com/watch?v=aaaaaaaaaaa", thumbnail_url: "https://i.ytimg.com/vi/aaaaaaaaaaa/mqdefault.jpg", published_at: "2026-12-10T08:00:00Z", starts_at: null };
const upcoming = { ...video, external_id: "bbbbbbbbbbb", kind: "live_upcoming", title: "Carols", url: "https://www.youtube.com/watch?v=bbbbbbbbbbb", starts_at: "2026-12-20T17:00:00Z" };

beforeEach(() => {
  calls = [];
  single = {};
  lists = {};
});

describe("GET /api/v1/contributors/<slug>: social.youtube", () => {
  it("the connected channel and its items, upcoming livestreams first, in the public shape (no ids, no status lines)", async () => {
    single.contributor_social_accounts = { data: account, error: null };
    lists.contributor_social_posts = { data: [video, upcoming], error: null };
    const yt = (await (await get()).json()).data.social.youtube;
    expect(yt).toEqual({
      title: "Probe Org", handle: "@probe", url: "https://www.youtube.com/@probe", verified: false,
      items: [
        { id: "bbbbbbbbbbb", kind: "live_upcoming", title: "Carols", url: upcoming.url, thumbnail: upcoming.thumbnail_url, published_at: video.published_at, starts_at: "2026-12-20T17:00:00Z" },
        { id: "aaaaaaaaaaa", kind: "video", title: "Sermon", url: video.url, thumbnail: video.thumbnail_url, published_at: video.published_at, starts_at: null },
      ],
    });
  });

  it("asks only for THIS Contributor's YouTube account and items", async () => {
    await get();
    expect(op("contributor_social_accounts", "eq")).toEqual([["contributor_id", A], ["platform", "youtube"]]);
    expect(op("contributor_social_posts", "eq")).toEqual([["contributor_id", A]]);
    expect(op("contributor_social_posts", "limit")).toEqual([[12]]);
  });

  it("null with nothing connected, and a failed read never fails the profile", async () => {
    expect((await (await get()).json()).data.social).toEqual({ youtube: null });
    single.contributor_social_accounts = { data: account, error: null };
    lists.contributor_social_posts = { data: null, error: { message: "boom" } };
    const res = await get();
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.data.social.youtube).toBeNull();
    expect(j.data.profile.id).toBe(A);
  });
});
