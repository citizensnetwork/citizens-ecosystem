import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import {
  FAILURE_STATUS,
  connectYouTube,
  orderPosts,
  publicYouTube,
  refreshYouTube,
  syncStatusLine,
  youtubeApiKey,
  type AccountRow,
  type PostRow,
} from "@/lib/social/accounts";

const CH = "UCabcdefghijklmnopqrstuv";
const ORG = "11111111-1111-4111-8111-111111111111";
const ACC = "22222222-2222-4222-8222-222222222222";
const KEY = "AIzaTEST_key_0000000000000000000000";
const NOW = new Date("2026-12-16T10:00:00Z");

/** Records every call the store makes, per table, and answers from `answers`. */
type Op = { table: string; op: string; args: unknown[] };
let ops: Op[] = [];
let answers: Record<string, { data?: unknown; error?: { code: string; message?: string } | null }> = {};

function from(table: string) {
  const chain: Record<string, unknown> & { _op?: string } = {};
  const rec = (op: string) => (...args: unknown[]) => {
    ops.push({ table, op, args });
    if (!chain._op && ["upsert", "update", "delete", "insert", "select"].includes(op)) chain._op = op;
    return chain;
  };
  for (const m of ["upsert", "update", "delete", "insert", "select", "eq", "not", "in", "order", "limit"]) chain[m] = rec(m);
  const answer = () => answers[`${table}.${chain._op}`] ?? { data: null, error: null };
  chain.single = () => Promise.resolve(answer());
  chain.maybeSingle = () => Promise.resolve(answer());
  chain.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(answer()).then(res, rej);
  return chain;
}
const admin = { from } as unknown as Parameters<typeof connectYouTube>[0];

const accountRow: AccountRow = {
  id: ACC, contributor_id: ORG, platform: "youtube", external_id: CH, handle: "@churchexample",
  display_name: "Church Example", profile_url: "https://www.youtube.com/@churchexample", method: "public",
  verified: false, status: "active", last_synced_at: NOW.toISOString(), last_status: "2 recent videos",
};

/** A Data API with one channel and the given videos. */
function api(videos: { id: string; title: string; state?: string; start?: string }[], fail?: { name: string; status: number; reason: string }) {
  return async (input: string) => {
    const name = new URL(input).pathname.split("/").pop();
    if (fail && fail.name === name) return new Response(JSON.stringify({ error: { errors: [{ reason: fail.reason }] } }), { status: fail.status });
    if (name === "channels") return Response.json({ items: [{ id: CH, snippet: { title: "Church Example", customUrl: "@churchexample" } }] });
    if (name === "playlistItems") return Response.json({ items: videos.map((v) => ({ contentDetails: { videoId: v.id } })) });
    if (name === "videos") {
      return Response.json({
        items: videos.map((v) => ({
          id: v.id,
          snippet: { title: v.title, publishedAt: "2026-12-10T08:00:00Z", liveBroadcastContent: v.state ?? "none", thumbnails: { medium: { url: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg` } } },
          ...(v.start ? { liveStreamingDetails: { scheduledStartTime: v.start } } : {}),
        })),
      });
    }
    return new Response("{}", { status: 404 });
  };
}

beforeEach(() => {
  ops = [];
  answers = { "contributor_social_accounts.upsert": { data: accountRow, error: null } };
});

describe("connectYouTube", () => {
  it("stores the channel, upserts its items and drops the ones no longer among the latest", async () => {
    const r = await connectYouTube(admin, ORG, { by: "handle", value: "churchexample" }, KEY, {
      now: NOW,
      fetcher: api([{ id: "aaaaaaaaaaa", title: "Sermon" }, { id: "bbbbbbbbbbb", title: "Carols", state: "upcoming", start: "2026-12-20T17:00:00Z" }]),
    });
    expect(r.ok).toBe(true);
    const accountUpsert = ops.find((o) => o.table === "contributor_social_accounts" && o.op === "upsert")!;
    expect(accountUpsert.args[0]).toMatchObject({
      contributor_id: ORG, platform: "youtube", external_id: CH, handle: "@churchexample", display_name: "Church Example",
      profile_url: "https://www.youtube.com/@churchexample", method: "public", verified: false, status: "active",
      last_status: "1 upcoming livestream, 1 recent video",
    });
    expect(accountUpsert.args[1]).toEqual({ onConflict: "contributor_id,platform" });

    const postsUpsert = ops.find((o) => o.table === "contributor_social_posts" && o.op === "upsert")!;
    const rows = postsUpsert.args[0] as Record<string, unknown>[];
    expect(rows.map((p) => [p.external_id, p.kind])).toEqual([["bbbbbbbbbbb", "live_upcoming"], ["aaaaaaaaaaa", "video"]]);
    expect(rows.every((p) => p.account_id === ACC && p.contributor_id === ORG)).toBe(true);

    const notCall = ops.find((o) => o.table === "contributor_social_posts" && o.op === "not")!;
    expect(notCall.args).toEqual(["external_id", "in", "(bbbbbbbbbbb,aaaaaaaaaaa)"]);
    if (r.ok) expect(r.posts.map((p) => p.external_id)).toEqual(["bbbbbbbbbbb", "aaaaaaaaaaa"]);
  });

  it("a channel with nothing public clears every cached item (no upsert, no `not` filter)", async () => {
    const r = await connectYouTube(admin, ORG, { by: "id", value: CH }, KEY, { now: NOW, fetcher: api([]) });
    expect(r.ok).toBe(true);
    expect(ops.some((o) => o.table === "contributor_social_posts" && o.op === "upsert")).toBe(false);
    expect(ops.some((o) => o.table === "contributor_social_posts" && o.op === "delete")).toBe(true);
    expect(ops.some((o) => o.op === "not")).toBe(false);
  });

  it("YouTube refusals come back as codes and nothing is written", async () => {
    const r = await connectYouTube(admin, ORG, { by: "id", value: CH }, KEY, { now: NOW, fetcher: api([], { name: "channels", status: 403, reason: "quotaExceeded" }) });
    expect(r).toEqual({ ok: false, code: "quota" });
    expect(ops).toEqual([]);
  });

  it("a failed save is store_failed", async () => {
    answers["contributor_social_accounts.upsert"] = { data: null, error: { code: "42501" } };
    const r = await connectYouTube(admin, ORG, { by: "id", value: CH }, KEY, { now: NOW, fetcher: api([]) });
    expect(r).toEqual({ ok: false, code: "store_failed" });
  });
});

describe("refreshYouTube", () => {
  it("re-reads by channel id", async () => {
    const r = await refreshYouTube(admin, { id: ACC, contributor_id: ORG, external_id: CH }, KEY, { now: NOW, fetcher: api([{ id: "aaaaaaaaaaa", title: "Sermon" }]) });
    expect(r.ok).toBe(true);
  });

  it("a channel that is gone is marked needs_attention with a fixed phrase; its last items stay", async () => {
    const gone = async () => Response.json({ items: [] });
    const r = await refreshYouTube(admin, { id: ACC, contributor_id: ORG, external_id: CH }, KEY, { now: NOW, fetcher: gone });
    expect(r).toEqual({ ok: false, code: "not_found" });
    const update = ops.find((o) => o.op === "update")!;
    expect(update.args[0]).toMatchObject({ status: "needs_attention", last_status: FAILURE_STATUS.not_found });
    expect(ops.some((o) => o.table === "contributor_social_posts")).toBe(false);
  });

  it("a passing failure (quota) says so but keeps the status and never moves last_synced_at", async () => {
    const r = await refreshYouTube(admin, { id: ACC, contributor_id: ORG, external_id: CH }, KEY, { now: NOW, fetcher: api([], { name: "channels", status: 403, reason: "quotaExceeded" }) });
    expect(r).toEqual({ ok: false, code: "quota" });
    const update = ops.find((o) => o.op === "update")!.args[0] as Record<string, unknown>;
    expect(update).toMatchObject({ last_status: FAILURE_STATUS.quota });
    expect(update).not.toHaveProperty("status");
    expect(update).not.toHaveProperty("last_synced_at");
  });
});

describe("helpers", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("youtubeApiKey: unset or implausibly short is no key", () => {
    vi.stubEnv("YOUTUBE_API_KEY", "");
    expect(youtubeApiKey()).toBeNull();
    vi.stubEnv("YOUTUBE_API_KEY", "short");
    expect(youtubeApiKey()).toBeNull();
    vi.stubEnv("YOUTUBE_API_KEY", `  ${KEY}  `);
    expect(youtubeApiKey()).toBe(KEY);
  });

  it("syncStatusLine: fixed phrases and numbers", () => {
    expect(syncStatusLine([])).toBe("no public videos yet");
    expect(syncStatusLine([{ kind: "live_now" }, { kind: "live_upcoming" }, { kind: "live_upcoming" }, { kind: "video" }])).toBe("live now, 2 upcoming livestreams, 1 recent video");
  });

  it("publicYouTube: only a YouTube account, in the public shape", () => {
    const post: PostRow = { external_id: "aaaaaaaaaaa", kind: "video", title: "Sermon", url: "https://www.youtube.com/watch?v=aaaaaaaaaaa", thumbnail_url: null, published_at: "2026-12-10T08:00:00Z", starts_at: null };
    expect(publicYouTube(null, [post])).toBeNull();
    expect(publicYouTube({ ...accountRow, platform: "instagram" }, [post])).toBeNull();
    expect(publicYouTube(accountRow, [post])).toEqual({
      title: "Church Example", handle: "@churchexample", url: "https://www.youtube.com/@churchexample", verified: false,
      items: [{ id: "aaaaaaaaaaa", kind: "video", title: "Sermon", url: "https://www.youtube.com/watch?v=aaaaaaaaaaa", thumbnail: null, published_at: "2026-12-10T08:00:00Z", starts_at: null }],
    });
  });

  it("orderPosts: live, upcoming soonest first, then videos newest first", () => {
    const p = (external_id: string, kind: PostRow["kind"], t: string): PostRow => ({
      external_id, kind, title: external_id, url: "", thumbnail_url: null,
      published_at: kind === "video" ? t : null, starts_at: kind === "video" ? null : t,
    });
    const out = orderPosts([p("old", "video", "2026-12-01"), p("later", "live_upcoming", "2026-12-20"), p("new", "video", "2026-12-15"), p("soon", "live_upcoming", "2026-12-17"), p("now", "live_now", "2026-12-16")]);
    expect(out.map((x) => x.external_id)).toEqual(["now", "soon", "later", "new", "old"]);
    const post = (id: string, kind: PostRow["kind"], published_at: string) => ({ ...p(id, kind, ""), published_at, starts_at: null });
    expect(orderPosts([post("reel", "video", "2026-12-30"), post("photo", "post", "2026-12-31"), post("words", "post", "2026-12-29")]).map((x) => x.external_id)).toEqual(["photo", "reel", "words"]);
  });
});
