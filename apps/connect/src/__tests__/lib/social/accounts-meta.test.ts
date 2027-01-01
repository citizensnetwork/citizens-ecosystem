/**
 * The Meta half of src/lib/social/accounts.ts (Connected accounts Phase 2, migration 210): connecting a Page with its
 * linked Instagram account, the daily refresh with the sealed Page token, and Meta's data-deletion callback.
 * What this pins down: tokens are only ever stored sealed and bound to the listing; a Page without Instagram drops the
 * old Instagram row; a token Meta no longer accepts (or one that will not open) asks the owner to connect again, while a
 * busy day leaves the listing alone; and a deletion removes only Facebook and Instagram rows of that person.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { randomBytes } from "node:crypto";
import { connectMetaPage, deleteMetaUser, refreshMeta, META_FAILURE_STATUS, type AccountRow } from "@/lib/social/accounts";
import { openToken, sealToken } from "@/lib/social/crypto";
import type { MetaConfig, MetaPage } from "@/lib/social/meta";

const ORG = "11111111-1111-4111-8111-111111111111";
const FB_ACC = "33333333-3333-4333-8333-333333333333";
const IG_ACC = "44444444-4444-4444-8444-444444444444";
const NOW = new Date("2026-12-16T10:00:00Z");
const KEY = randomBytes(32);
const CFG: MetaConfig = { appId: "123456789", appSecret: "abcdef0123456789abcdef", configId: null };

type Op = { table: string; op: string; args: unknown[] };
type Answer = { data?: unknown; error?: { code: string; message?: string } | null; count?: number };
let ops: Op[] = [];
let answers: Record<string, Answer | ((args: Op[]) => Answer)> = {};

/** A Supabase stand-in: records each chain per table and answers by "table.firstOp". */
function from(table: string) {
  const chain: Record<string, unknown> & { _op?: string; _ops: Op[] } = { _ops: [] };
  const rec = (op: string) => (...args: unknown[]) => {
    const o = { table, op, args };
    ops.push(o);
    chain._ops.push(o);
    if (!chain._op && ["upsert", "update", "delete", "insert", "select"].includes(op)) chain._op = op;
    return chain;
  };
  for (const m of ["upsert", "update", "delete", "insert", "select", "eq", "not", "in"]) chain[m] = rec(m);
  const answer = () => {
    const a = answers[`${table}.${chain._op}`];
    return typeof a === "function" ? a(chain._ops) : (a ?? { data: null, error: null });
  };
  chain.single = () => Promise.resolve(answer());
  chain.maybeSingle = () => Promise.resolve(answer());
  chain.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(answer()).then(res, rej);
  return chain;
}
const admin = { from } as unknown as Parameters<typeof connectMetaPage>[0];

const row = (platform: "facebook" | "instagram"): AccountRow => ({
  id: platform === "facebook" ? FB_ACC : IG_ACC, contributor_id: ORG, platform,
  external_id: platform === "facebook" ? "1001" : "17841400000000001",
  handle: platform === "facebook" ? null : "@grace.church",
  display_name: platform === "facebook" ? "Grace Church" : "@grace.church",
  profile_url: platform === "facebook" ? "https://www.facebook.com/grace" : "https://www.instagram.com/grace.church/",
  method: "oauth", verified: true, status: "active", last_synced_at: NOW.toISOString(), last_status: "",
});

/** Answers the account upsert with the row of the platform it was asked for. */
const accountUpsert = (chainOps: Op[]): Answer => {
  const p = (chainOps[0].args[0] as { platform: "facebook" | "instagram" }).platform;
  return { data: row(p), error: null };
};

/** A Graph API with one Page, its posts, and its Instagram media (or the given error on every call). */
function graph(opts: { error?: { code: number; error_subcode?: number }; status?: number } = {}) {
  return async (input: string) => {
    if (opts.error) return new Response(JSON.stringify({ error: opts.error }), { status: opts.status ?? 400 });
    const path = new URL(input).pathname.replace("/v26.0/", "");
    if (path === "1001/published_posts") {
      return Response.json({ data: [{ id: "1001_1", message: "Carols", permalink_url: "https://www.facebook.com/1001/posts/1", full_picture: "https://scontent.xx.fbcdn.net/a.jpg", created_time: "2026-12-14T08:00:00+0000" }] });
    }
    if (path === "17841400000000001/media") {
      return Response.json({ data: [{ id: "18000000000000001", caption: "Hi", media_type: "IMAGE", media_url: "https://scontent.cdninstagram.com/i.jpg", permalink: "https://www.instagram.com/p/abc/", timestamp: "2026-12-15T10:00:00+0000" }] });
    }
    if (path === "1001") return Response.json({ id: "1001", name: "Grace Church Renamed", link: "https://www.facebook.com/grace" });
    if (path === "17841400000000001") return Response.json({ id: "17841400000000001", username: "grace.renamed" });
    return new Response("{}", { status: 404 });
  };
}

const PAGE: MetaPage = {
  id: "1001", name: "Grace Church", link: "https://www.facebook.com/grace", accessToken: "PAGE_TOKEN",
  instagram: { id: "17841400000000001", username: "grace.church" },
};

beforeEach(() => {
  ops = [];
  answers = { "contributor_social_accounts.upsert": accountUpsert };
});

const upserts = (table: string) => ops.filter((o) => o.table === table && o.op === "upsert").map((o) => o.args[0]);

describe("connectMetaPage", () => {
  it("stores the Page and its Instagram as verified, with the Page token sealed and bound to the listing", async () => {
    const r = await connectMetaPage(admin, CFG, KEY, ORG, PAGE, "10200300", { fetcher: graph(), now: NOW });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.facebook.posts.map((p) => p.external_id)).toEqual(["1001_1"]);
    expect(r.instagram?.posts.map((p) => p.external_id)).toEqual(["18000000000000001"]);

    expect(upserts("contributor_social_accounts")).toEqual([
      expect.objectContaining({ platform: "facebook", external_id: "1001", display_name: "Grace Church", method: "oauth", verified: true, last_status: "1 recent post" }),
      expect.objectContaining({ platform: "instagram", handle: "@grace.church", profile_url: "https://www.instagram.com/grace.church/", verified: true }),
    ]);
    const tokens = upserts("contributor_social_tokens") as { account_id: string; token_ciphertext: string; provider_user_id: string }[];
    expect(tokens.map((t) => t.account_id)).toEqual([FB_ACC, IG_ACC]);
    for (const t of tokens) {
      expect(t.token_ciphertext).not.toContain("PAGE_TOKEN");
      expect(t.provider_user_id).toBe("10200300");
      expect(openToken(t.token_ciphertext, ORG, KEY)).toBe("PAGE_TOKEN");
      expect(openToken(t.token_ciphertext, "99999999-9999-4999-8999-999999999999", KEY)).toBeNull();
    }
  });

  it("a Page with no Instagram drops the listing's earlier Instagram account", async () => {
    const r = await connectMetaPage(admin, CFG, KEY, ORG, { ...PAGE, instagram: null }, "10200300", { fetcher: graph(), now: NOW });
    expect(r).toMatchObject({ ok: true, instagram: null });
    const drop = ops.filter((o) => o.table === "contributor_social_accounts" && (o.op === "delete" || o.op === "eq"));
    expect(drop.map((o) => [o.op, ...o.args])).toEqual([["delete"], ["eq", "contributor_id", ORG], ["eq", "platform", "instagram"]]);
  });

  it("keeps the words and the video's file, and writes again without them while the database has no place for them (migration 239)", async () => {
    await connectMetaPage(admin, CFG, KEY, ORG, PAGE, "10200300", { fetcher: graph(), now: NOW });
    const [fb] = upserts("contributor_social_posts") as Record<string, unknown>[][];
    expect(fb[0]).toMatchObject({ external_id: "1001_1", kind: "post", title: "Carols", body: "Carols", pictures: null, video_url: null });
    ops = [];
    answers["contributor_social_posts.upsert"] = (chain) =>
      "body" in (chain[0].args[0] as object[])[0] ? { error: { code: "PGRST204", message: "Could not find the 'body' column of 'contributor_social_posts' in the schema cache" } } : { error: null };
    const r = await connectMetaPage(admin, CFG, KEY, ORG, PAGE, "10200300", { fetcher: graph(), now: NOW });
    expect(r.ok).toBe(true);
    const tries = upserts("contributor_social_posts") as Record<string, unknown>[][];
    expect(tries).toHaveLength(4);      // each account: once with, once without
    expect(Object.keys(tries[1][0])).not.toEqual(expect.arrayContaining(["body"]));
    expect(tries[1][0]).toMatchObject({ external_id: "1001_1", title: "Carols" });
  });

  it("stores nothing when Meta refuses, and says why", async () => {
    const r = await connectMetaPage(admin, CFG, KEY, ORG, PAGE, "10200300", { fetcher: graph({ error: { code: 190 } }), now: NOW });
    expect(r).toEqual({ ok: false, code: "token_invalid" });
    expect(ops).toEqual([]);
  });

  it("a failed token write is a failed connection", async () => {
    answers["contributor_social_tokens.upsert"] = { error: { code: "42501" } };
    const r = await connectMetaPage(admin, CFG, KEY, ORG, PAGE, "10200300", { fetcher: graph(), now: NOW });
    expect(r).toEqual({ ok: false, code: "store_failed" });
  });
});

describe("refreshMeta", () => {
  const withToken = (contributorId = ORG) => {
    answers["contributor_social_tokens.select"] = { data: { token_ciphertext: sealToken("PAGE_TOKEN", contributorId, KEY), provider_user_id: "10200300" }, error: null };
  };
  const statusUpdate = () => ops.find((o) => o.table === "contributor_social_accounts" && o.op === "update")?.args[0];

  it("re-reads a Page with its own token and takes Meta's current name", async () => {
    withToken();
    const r = await refreshMeta(admin, CFG, KEY, row("facebook"), { fetcher: graph(), now: NOW });
    expect(r.ok).toBe(true);
    expect(upserts("contributor_social_accounts")[0]).toMatchObject({ platform: "facebook", display_name: "Grace Church Renamed" });
  });

  it("re-reads an Instagram account and follows a new username", async () => {
    withToken();
    const r = await refreshMeta(admin, CFG, KEY, row("instagram"), { fetcher: graph(), now: NOW });
    expect(r.ok).toBe(true);
    expect(upserts("contributor_social_accounts")[0]).toMatchObject({ handle: "@grace.renamed", profile_url: "https://www.instagram.com/grace.renamed/" });
  });

  it("a missing token, or one sealed for another listing, asks the owner to connect again", async () => {
    let r = await refreshMeta(admin, CFG, KEY, row("facebook"), { fetcher: graph(), now: NOW });
    expect(r).toEqual({ ok: false, code: "token_missing" });
    expect(statusUpdate()).toMatchObject({ status: "needs_attention", last_status: META_FAILURE_STATUS.token_missing });

    ops = [];
    withToken("99999999-9999-4999-8999-999999999999");
    r = await refreshMeta(admin, CFG, KEY, row("facebook"), { fetcher: graph(), now: NOW });
    expect(r).toEqual({ ok: false, code: "token_missing" });
  });

  it("an expired permission asks for a new connection; a busy day only says so", async () => {
    withToken();
    let r = await refreshMeta(admin, CFG, KEY, row("facebook"), { fetcher: graph({ error: { code: 190 } }), now: NOW });
    expect(r).toEqual({ ok: false, code: "token_invalid" });
    expect(statusUpdate()).toMatchObject({ status: "needs_attention" });

    ops = [];
    r = await refreshMeta(admin, CFG, KEY, row("facebook"), { fetcher: graph({ error: { code: 4 } }), now: NOW });
    expect(r).toEqual({ ok: false, code: "rate_limited" });
    expect(statusUpdate()).toEqual({ last_status: META_FAILURE_STATUS.rate_limited, updated_at: NOW.toISOString() });
    expect(upserts("contributor_social_accounts")).toEqual([]);
  });

  it("refuses an account that is not Facebook or Instagram", async () => {
    withToken();
    expect(await refreshMeta(admin, CFG, KEY, { ...row("facebook"), platform: "youtube" }, { fetcher: graph(), now: NOW })).toEqual({ ok: false, code: "not_found" });
  });
});

describe("deleteMetaUser", () => {
  it("removes that person's Facebook and Instagram accounts and anything still waiting for them", async () => {
    answers["contributor_social_tokens.select"] = { data: [{ account_id: FB_ACC }, { account_id: IG_ACC }], error: null };
    answers["contributor_social_accounts.delete"] = { error: null, count: 2 };
    expect(await deleteMetaUser(admin, "10200300")).toEqual({ ok: true, removed: 2 });
    const del = ops.filter((o) => o.table === "contributor_social_accounts").map((o) => [o.op, ...o.args]);
    expect(del).toEqual([["delete", { count: "exact" }], ["in", "id", [FB_ACC, IG_ACC]], ["in", "platform", ["facebook", "instagram"]]]);
    expect(ops.filter((o) => o.table === "contributor_social_pending").map((o) => [o.op, ...o.args])).toEqual([["delete"], ["eq", "provider_user_id", "10200300"]]);
  });

  it("someone with nothing connected still has their waiting connection removed", async () => {
    answers["contributor_social_tokens.select"] = { data: [], error: null };
    expect(await deleteMetaUser(admin, "10200300")).toEqual({ ok: true, removed: 0 });
    expect(ops.some((o) => o.table === "contributor_social_accounts")).toBe(false);
    expect(ops.some((o) => o.table === "contributor_social_pending" && o.op === "delete")).toBe(true);
  });

  it("reports a failure so Meta's callback can say so", async () => {
    answers["contributor_social_tokens.select"] = { error: { code: "XX000" } };
    expect(await deleteMetaUser(admin, "10200300")).toEqual({ ok: false, removed: 0 });
  });
});
