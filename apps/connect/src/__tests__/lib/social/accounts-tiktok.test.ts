/**
 * The TikTok half of src/lib/social/accounts.ts (Connected accounts, Phase 3; no migration: 209 already allows
 * platform 'tiktok', and 210's token table holds the sealed pair of tokens).
 * What this pins down: both tokens are stored only sealed and bound to the listing, with the refresh token's expiry;
 * the account is verified (the owner logged in) and its videos carry no picture; the daily refresh renews a token near
 * its expiry and seals the new pair BEFORE anything else can fail; a token TikTok refuses asks the owner to connect
 * again, while a busy day leaves the listing alone; the removal webhook deletes only that person's TikTok rows.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { randomBytes } from "node:crypto";
import { connectTikTok, deleteTikTokUser, refreshTikTok, TIKTOK_FAILURE_STATUS, type AccountRow } from "@/lib/social/accounts";
import { openToken, sealToken } from "@/lib/social/crypto";
import type { TikTokConfig, TikTokTokens } from "@/lib/social/tiktok";

const ORG = "11111111-1111-4111-8111-111111111111";
const ACC = "66666666-6666-4666-8666-666666666666";
const OPEN_ID = "act.example-open-id";
const NOW = new Date("2026-12-17T00:00:00Z");
const KEY = randomBytes(32);
const CFG: TikTokConfig = { clientKey: "awtestclientkey01", clientSecret: "tiktoksecret0123456789" };

type Op = { table: string; op: string; args: unknown[] };
type Answer = { data?: unknown; error?: { code: string } | null; count?: number };
let ops: Op[] = [];
let answers: Record<string, Answer> = {};
function from(table: string) {
  const chain: Record<string, unknown> & { _op?: string } = {};
  const rec = (op: string) => (...args: unknown[]) => {
    ops.push({ table, op, args });
    if (!chain._op && ["upsert", "update", "delete", "insert", "select"].includes(op)) chain._op = op;
    return chain;
  };
  for (const m of ["upsert", "update", "delete", "insert", "select", "eq", "not", "in"]) chain[m] = rec(m);
  const answer = () => answers[`${table}.${chain._op}`] ?? { data: null, error: null };
  chain.single = () => Promise.resolve(answer());
  chain.maybeSingle = () => Promise.resolve(answer());
  chain.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(answer()).then(res, rej);
  return chain;
}
const admin = { from } as unknown as Parameters<typeof connectTikTok>[0];

const ROW: AccountRow = {
  id: ACC, contributor_id: ORG, platform: "tiktok", external_id: OPEN_ID, handle: "@grace.church", display_name: "Grace Church",
  profile_url: "https://www.tiktok.com/@grace.church", method: "oauth", verified: true, status: "active", last_synced_at: null, last_status: null,
};
const TOKENS: TikTokTokens = {
  openId: OPEN_ID, access: "act.ACCESS", accessExpiresAt: "2026-12-18T00:00:00.000Z",
  refresh: "rft.REFRESH", refreshExpiresAt: "2027-12-17T00:00:00.000Z", scopes: ["user.info.basic", "user.info.profile", "video.list"],
};

/** TikTok's API with one account and two videos; `fail` makes every call answer with that error. */
function tiktok(opts: { fail?: { status: number; body: unknown }; openId?: string; refreshBody?: unknown } = {}) {
  const calls: string[] = [];
  const fetcher = async (url: string) => {
    calls.push(url);
    if (opts.fail) return Response.json(opts.fail.body, { status: opts.fail.status });
    if (url.includes("/oauth/token/")) {
      return Response.json(opts.refreshBody ?? { access_token: "act.NEW", expires_in: 86400, open_id: OPEN_ID, refresh_token: "rft.NEW", refresh_expires_in: 31536000, scope: "video.list" });
    }
    if (url.includes("/user/info/")) return Response.json({ data: { user: { open_id: opts.openId ?? OPEN_ID, username: "grace.church", display_name: "Grace Church" } }, error: { code: "ok" } });
    if (url.includes("/video/list/")) {
      return Response.json({ data: { videos: [{ id: "7300000000000000001", title: "Sunday", create_time: 1765700000 }, { id: "7300000000000000002", title: "Carols", create_time: 1765800000 }] }, error: { code: "ok" } });
    }
    return new Response("{}", { status: 404 });
  };
  return { fetcher, calls };
}

const sealedBundle = (over: Partial<{ a: string; ae: string; r: string; re: string }> = {}) =>
  sealToken(JSON.stringify({ a: "act.ACCESS", ae: "2026-12-17T20:00:00.000Z", r: "rft.REFRESH", re: "2027-06-01T00:00:00.000Z", ...over }), ORG, KEY);
const upsertOf = (table: string) => ops.filter((o) => o.table === table && o.op === "upsert").map((o) => o.args[0] as Record<string, unknown>);

beforeEach(() => {
  ops = [];
  answers = { "contributor_social_accounts.upsert": { data: ROW, error: null } };
});

describe("connectTikTok", () => {
  it("stores the account as verified, its videos without pictures, and both tokens sealed", async () => {
    const { fetcher } = tiktok();
    const r = await connectTikTok(admin, KEY, ORG, TOKENS, { fetcher, now: NOW });
    expect(r.ok).toBe(true);
    const [account] = upsertOf("contributor_social_accounts");
    expect(account).toMatchObject({
      contributor_id: ORG, platform: "tiktok", external_id: OPEN_ID, handle: "@grace.church", display_name: "Grace Church",
      profile_url: "https://www.tiktok.com/@grace.church", method: "oauth", verified: true, status: "active", last_status: "2 recent videos",
    });
    const posts = upsertOf("contributor_social_posts")[0] as unknown as Record<string, unknown>[];
    expect(posts.map((p) => [p.kind, p.thumbnail_url, p.url])).toEqual([
      ["video", null, "https://www.tiktok.com/@grace.church/video/7300000000000000002"],
      ["video", null, "https://www.tiktok.com/@grace.church/video/7300000000000000001"],
    ]);
    const [token] = upsertOf("contributor_social_tokens");
    expect(token).toMatchObject({ account_id: ACC, contributor_id: ORG, provider_user_id: OPEN_ID, expires_at: TOKENS.refreshExpiresAt });
    const sealed = String(token.token_ciphertext);
    expect(sealed).not.toContain("ACCESS");
    expect(sealed).not.toContain("REFRESH");
    expect(JSON.parse(openToken(sealed, ORG, KEY) ?? "{}")).toEqual({ a: "act.ACCESS", ae: TOKENS.accessExpiresAt, r: "rft.REFRESH", re: TOKENS.refreshExpiresAt });
    expect(openToken(sealed, "22222222-2222-4222-8222-222222222222", KEY)).toBeNull();
  });

  it("refuses an account that is not the one that logged in, and keeps nothing", async () => {
    const { fetcher } = tiktok({ openId: "act.someone-else" });
    expect(await connectTikTok(admin, KEY, ORG, TOKENS, { fetcher, now: NOW })).toEqual({ ok: false, code: "unavailable" });
    expect(ops.some((o) => o.op === "upsert")).toBe(false);
  });

  it("says why when TikTok refuses", async () => {
    const { fetcher } = tiktok({ fail: { status: 403, body: { error: { code: "scope_not_authorized" } } } });
    expect(await connectTikTok(admin, KEY, ORG, TOKENS, { fetcher, now: NOW })).toEqual({ ok: false, code: "permission" });
  });
});

describe("refreshTikTok", () => {
  it("uses a token that is still good for hours without renewing it", async () => {
    answers["contributor_social_tokens.select"] = { data: { token_ciphertext: sealedBundle() } };
    const { fetcher, calls } = tiktok();
    const r = await refreshTikTok(admin, CFG, KEY, ROW, { fetcher, now: NOW });
    expect(r.ok).toBe(true);
    expect(calls.some((u) => u.includes("/oauth/token/"))).toBe(false);
    expect(upsertOf("contributor_social_tokens")).toEqual([]);
  });

  it("renews a token close to its expiry and seals the new pair first", async () => {
    answers["contributor_social_tokens.select"] = { data: { token_ciphertext: sealedBundle({ ae: "2026-12-17T00:30:00.000Z" }) } };
    const { fetcher, calls } = tiktok();
    const r = await refreshTikTok(admin, CFG, KEY, ROW, { fetcher, now: NOW });
    expect(r.ok).toBe(true);
    expect(calls[0]).toContain("/oauth/token/");
    const [token] = upsertOf("contributor_social_tokens");
    expect(JSON.parse(openToken(String(token.token_ciphertext), ORG, KEY) ?? "{}")).toMatchObject({ a: "act.NEW", r: "rft.NEW" });
    const firstTokenWrite = ops.findIndex((o) => o.table === "contributor_social_tokens" && o.op === "upsert");
    const firstAccountWrite = ops.findIndex((o) => o.table === "contributor_social_accounts" && o.op === "upsert");
    expect(firstTokenWrite).toBeLessThan(firstAccountWrite);
  });

  it("a refresh TikTok refuses asks the owner to connect again", async () => {
    answers["contributor_social_tokens.select"] = { data: { token_ciphertext: sealedBundle({ ae: "2026-12-16T00:00:00.000Z" }) } };
    const { fetcher } = tiktok({ fail: { status: 400, body: { error: "invalid_grant" } } });
    expect(await refreshTikTok(admin, CFG, KEY, ROW, { fetcher, now: NOW })).toEqual({ ok: false, code: "token_invalid" });
    const update = ops.find((o) => o.table === "contributor_social_accounts" && o.op === "update")?.args[0];
    expect(update).toMatchObject({ status: "needs_attention", last_status: TIKTOK_FAILURE_STATUS.token_invalid });
  });

  it("a busy day leaves the listing alone (no 'needs attention')", async () => {
    answers["contributor_social_tokens.select"] = { data: { token_ciphertext: sealedBundle() } };
    const { fetcher } = tiktok({ fail: { status: 429, body: { error: { code: "rate_limit_exceeded" } } } });
    expect(await refreshTikTok(admin, CFG, KEY, ROW, { fetcher, now: NOW })).toEqual({ ok: false, code: "rate_limited" });
    const update = ops.find((o) => o.table === "contributor_social_accounts" && o.op === "update")?.args[0] as Record<string, unknown>;
    expect(update.last_status).toBe(TIKTOK_FAILURE_STATUS.rate_limited);
    expect(update.status).toBeUndefined();
  });

  it("a token that will not open (key changed, or sealed for another listing) asks to connect again", async () => {
    answers["contributor_social_tokens.select"] = { data: { token_ciphertext: sealToken("{}", "22222222-2222-4222-8222-222222222222", KEY) } };
    const { fetcher, calls } = tiktok();
    expect(await refreshTikTok(admin, CFG, KEY, ROW, { fetcher, now: NOW })).toEqual({ ok: false, code: "token_missing" });
    expect(calls).toEqual([]);
  });

  it("a renewed token for a different account is refused", async () => {
    answers["contributor_social_tokens.select"] = { data: { token_ciphertext: sealedBundle({ ae: "2026-12-16T00:00:00.000Z" }) } };
    const { fetcher } = tiktok({ refreshBody: { access_token: "act.X", open_id: "act.other", refresh_token: "rft.X", expires_in: 1, refresh_expires_in: 1 } });
    expect(await refreshTikTok(admin, CFG, KEY, ROW, { fetcher, now: NOW })).toEqual({ ok: false, code: "token_invalid" });
    expect(upsertOf("contributor_social_tokens")).toEqual([]);
  });
});

describe("deleteTikTokUser", () => {
  it("deletes only that person's TikTok accounts", async () => {
    answers["contributor_social_tokens.select"] = { data: [{ account_id: ACC }] };
    answers["contributor_social_accounts.delete"] = { data: null, error: null, count: 1 };
    expect(await deleteTikTokUser(admin, OPEN_ID)).toEqual({ ok: true, removed: 1 });
    expect(ops).toContainEqual({ table: "contributor_social_tokens", op: "eq", args: ["provider_user_id", OPEN_ID] });
    expect(ops).toContainEqual({ table: "contributor_social_accounts", op: "eq", args: ["platform", "tiktok"] });
  });

  it("nothing to delete is fine; a failed lookup is not", async () => {
    answers["contributor_social_tokens.select"] = { data: [] };
    expect(await deleteTikTokUser(admin, OPEN_ID)).toEqual({ ok: true, removed: 0 });
    answers["contributor_social_tokens.select"] = { data: null, error: { code: "XX" } };
    expect(await deleteTikTokUser(admin, OPEN_ID)).toEqual({ ok: false, removed: 0 });
  });
});
