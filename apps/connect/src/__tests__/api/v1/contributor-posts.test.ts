import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * posts on GET /api/v1/contributors/<slug> (migration 219): media + moment_live.
 */

const A = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
const NOW = Date.parse("2026-12-17T20:00:00Z");
const P1 = "p1eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
const P2 = "p2eebc99-9c0b-4ef8-bb6d-6bb9bd380a22";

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
  for (const op of ["select", "eq", "gt", "gte", "lt", "lte", "in", "or", "not", "order", "range", "limit", "ilike", "is"]) {
    chain[op] = record(op);
  }
  chain.maybeSingle = () =>
    Promise.resolve(table === "contributors" ? { data: { id: A, full_name: "Probe Org" }, error: null } : { data: null, error: null });
  chain.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
    Promise.resolve(answers[table] ?? { data: [], error: null, count: 0 }).then(res, rej);
  return chain;
}
const rpc = () => Promise.resolve({ data: 0, error: null });
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn().mockResolvedValue({ from, rpc }) }));
vi.mock("@/lib/v1Gate", () => ({ gateV1: vi.fn().mockResolvedValue({ key: null, identifier: "test" }) }));

const { GET } = await import("@/app/api/v1/contributors/[slug]/route");
const get = () =>
  GET(new Request("http://localhost/api/v1/contributors/probe-org"), {
    params: Promise.resolve({ slug: "probe-org" }),
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  calls = [];
  answers = {};
});

describe("GET /api/v1/contributors/<slug>: posts", () => {
  it("returns posts with media and moment_live from linked Moments", async () => {
    answers.news_posts = {
      data: [
        {
          id: P1,
          title: "Update",
          body: "Hello",
          image_url: null,
          post_date: "2026-12-17",
          created_at: "2026-12-17T10:00:00Z",
        },
        {
          id: P2,
          title: "Legacy",
          body: "Old single image",
          image_url: "https://xyiajtrvhlxaeplsiajj.supabase.co/storage/v1/object/public/profile-media/x/y.jpg",
          post_date: "2026-12-16",
          created_at: "2026-12-16T10:00:00Z",
        },
      ],
      error: null,
    };
    answers.news_post_media = {
      data: [
        { post_id: P1, url: "https://xyiajtrvhlxaeplsiajj.supabase.co/storage/v1/object/public/profile-media/a/1.jpg", alt: "one", sort_order: 0 },
        { post_id: P1, url: "https://xyiajtrvhlxaeplsiajj.supabase.co/storage/v1/object/public/profile-media/a/2.jpg", alt: "two", sort_order: 1 },
      ],
      error: null,
    };
    answers.moments = {
      data: [
        {
          id: "m1",
          body: "Linked",
          image_url: null,
          created_at: "2026-12-17T12:00:00Z",
          expires_at: "2026-12-18T12:00:00Z",
          news_post_id: P1,
        },
      ],
      error: null,
    };

    const res = await get();
    expect(res.status).toBe(200);
    const posts = (await res.json()).data.posts;
    expect(posts).toEqual([
      {
        id: P1,
        title: "Update",
        body: "Hello",
        post_date: "2026-12-17",
        media: [
          { url: "https://xyiajtrvhlxaeplsiajj.supabase.co/storage/v1/object/public/profile-media/a/1.jpg", alt: "one" },
          { url: "https://xyiajtrvhlxaeplsiajj.supabase.co/storage/v1/object/public/profile-media/a/2.jpg", alt: "two" },
        ],
        moment_live: true,
      },
      {
        id: P2,
        title: "Legacy",
        body: "Old single image",
        post_date: "2026-12-16",
        media: [
          {
            url: "https://xyiajtrvhlxaeplsiajj.supabase.co/storage/v1/object/public/profile-media/x/y.jpg",
            alt: "",
          },
        ],
        moment_live: false,
      },
    ]);
  });

  it("a failed posts read yields [] and the profile still returns", async () => {
    answers.news_posts = { data: null, error: { message: "boom" } };
    const res = await get();
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.data.posts).toEqual([]);
    expect(j.data.profile.id).toBe(A);
  });
});
