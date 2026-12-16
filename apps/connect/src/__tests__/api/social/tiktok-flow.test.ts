import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { createHmac } from "node:crypto";

/**
 * "Connect with TikTok" end to end, with TikTok and the database faked (Connected accounts, Phase 3):
 *   start (owner only) → TikTok → callback (state AND this browser's cookie AND still the listing's manager) → connected.
 * Plus TikTok's authorization.removed webhook, which only acts on a delivery signed with the client secret.
 * The point of most of these: nothing connects without the owner, a login link made by someone else cannot connect a
 * stranger's TikTok to their listing, a partial permission is handed back, and tokens never appear anywhere but sealed.
 */
const ORG = "11111111-1111-4111-8111-111111111111";
const USER = "33333333-3333-4333-8333-333333333333";
const CLIENT_KEY = "awtestclientkey01";
const CLIENT_SECRET = "tiktoksecret0123456789";
const TOKEN_KEY = Buffer.alloc(32, 9);

type Access = { hasAccess: false } | { hasAccess: true; isOwner: boolean; isAdminWithAccess: boolean; contributorId: string; teamRole?: string };
let access: Access;
vi.mock("@/lib/dashboard/access", () => ({ checkDashboardAccess: vi.fn(async () => access) }));
vi.mock("@/lib/supabase/route", () => ({ getRouteAuth: vi.fn(async () => ({ supabase: {}, user: { id: USER } })) }));
vi.mock("@/lib/rate-limit", async () => {
  const actual = await vi.importActual<typeof import("@/lib/rate-limit")>("@/lib/rate-limit");
  return { ...actual, checkRateLimit: vi.fn(async () => ({ success: true, resetMs: 0 })) };
});

const exchangeCode = vi.fn();
const revokeToken = vi.fn();
vi.mock("@/lib/social/tiktok", async () => {
  const actual = await vi.importActual<typeof import("@/lib/social/tiktok")>("@/lib/social/tiktok");
  return { ...actual, exchangeCode: (...a: unknown[]) => exchangeCode(...a), revokeToken: (...a: unknown[]) => revokeToken(...a) };
});
const connectTikTok = vi.fn();
const deleteTikTokUser = vi.fn();
const readTikTokTokens = vi.fn();
vi.mock("@/lib/social/accounts", async () => {
  const actual = await vi.importActual<typeof import("@/lib/social/accounts")>("@/lib/social/accounts");
  return {
    ...actual,
    connectTikTok: (...a: unknown[]) => connectTikTok(...a),
    deleteTikTokUser: (...a: unknown[]) => deleteTikTokUser(...a),
    readTikTokTokens: (...a: unknown[]) => readTikTokTokens(...a),
  };
});

type Op = { table: string; op: string; args: unknown[] };
let ops: Op[] = [];
let answers: Record<string, { data?: unknown; error?: { code?: string } | null }> = {};
function from(table: string) {
  let first = "";
  const chain: Record<string, unknown> = {};
  const rec = (op: string) => (...args: unknown[]) => {
    ops.push({ table, op, args });
    if (!first && ["upsert", "update", "delete", "insert", "select"].includes(op)) first = op;
    return chain;
  };
  for (const m of ["upsert", "update", "delete", "insert", "select", "eq", "gt", "is", "not", "in", "order", "limit"]) chain[m] = rec(m);
  const answer = () => answers[`${table}.${first}`] ?? { data: null, error: null };
  chain.maybeSingle = () => Promise.resolve(answer());
  chain.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => {
    const a = answer();
    return Promise.resolve(first === "select" && !Array.isArray(a.data) ? { ...a, data: a.data ? [a.data] : [] } : a).then(res, rej);
  };
  return chain;
}
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn(() => ({ from })) }));

const accountsRoute = await import("@/app/api/contributor/[handle]/social-accounts/route");
const { GET: callback } = await import("@/app/api/social/tiktok/callback/route");
const { POST: webhook } = await import("@/app/api/social/tiktok/webhook/route");
const { signPayload, verifySigned } = await import("@/lib/social/crypto");

const ctx = { params: Promise.resolve({ handle: "church-example" }) };
const API = "http://localhost/api/contributor/church-example/social-accounts";
const owner: Access = { hasAccess: true, isOwner: true, isAdminWithAccess: false, contributorId: ORG, teamRole: "owner" };
const editor: Access = { hasAccess: true, isOwner: false, isAdminWithAccess: false, contributorId: ORG, teamRole: "editor" };

async function send(fn: (r: NextRequest, c: typeof ctx) => Promise<Response | undefined>, method: string, body?: unknown, qs = "") {
  const res = await fn(new NextRequest(API + qs, { method, headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }), ctx);
  if (!res) throw new Error("no response");
  return res;
}

const TOKENS = {
  openId: "act.example-open-id",
  access: "act.ACCESS",
  accessExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  refresh: "rft.REFRESH",
  refreshExpiresAt: new Date(Date.now() + 365 * 86_400_000).toISOString(),
  scopes: ["user.info.basic", "user.info.profile", "video.list"],
};
const state = (over: Record<string, unknown> = {}) => signPayload({ k: "tiktok", c: ORG, u: USER, n: "nonce-abc", exp: Date.now() + 60_000, ...over }, TOKEN_KEY);
const cb = (q: string, cookie: string | null = "nonce-abc") =>
  callback(new NextRequest(`http://localhost/api/social/tiktok/callback?${q}`, { headers: cookie ? { cookie: `cc_tiktok_nonce=${cookie}` } : {} }));
const landing = (res: Response) => new URL(res.headers.get("location") ?? "").searchParams.get("social");

beforeEach(() => {
  vi.stubEnv("TIKTOK_CLIENT_KEY", CLIENT_KEY);
  vi.stubEnv("TIKTOK_CLIENT_SECRET", CLIENT_SECRET);
  vi.stubEnv("SOCIAL_TOKEN_KEY", TOKEN_KEY.toString("base64"));
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://site.example");
  access = owner;
  ops = [];
  answers = { "team_memberships.select": { data: { role: "owner" } } };
  for (const f of [exchangeCode, revokeToken, connectTikTok, deleteTikTokUser, readTikTokTokens]) f.mockReset();
  exchangeCode.mockResolvedValue(TOKENS);
  revokeToken.mockResolvedValue(true);
  connectTikTok.mockResolvedValue({ ok: true, account: { id: "acc" }, posts: [] });
  deleteTikTokUser.mockResolvedValue({ ok: true, removed: 1 });
});
afterEach(() => vi.unstubAllEnvs());

describe("start", () => {
  it("gives the owner TikTok's login address with a signed state, bound to this browser with a cookie", async () => {
    const res = await send(accountsRoute.POST, "POST", { platform: "tiktok", action: "start" });
    expect(res.status).toBe(200);
    const url = new URL((await res.json()).url);
    expect(url.origin + url.pathname).toBe("https://www.tiktok.com/v2/auth/authorize/");
    expect(url.searchParams.get("client_key")).toBe(CLIENT_KEY);
    expect(url.searchParams.get("scope")).toBe("user.info.basic,user.info.profile,video.list");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("redirect_uri")).toBe("https://site.example/api/social/tiktok/callback");
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/^cc_tiktok_nonce=[A-Za-z0-9_-]+;/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toMatch(/Path=\/api\/social\/tiktok\/callback/);
    const s = verifySigned<{ k: string; c: string; u: string; n: string }>(url.searchParams.get("state"), TOKEN_KEY);
    expect(s).toMatchObject({ k: "tiktok", c: ORG, u: USER });
    expect(cookie.startsWith(`cc_tiktok_nonce=${s?.n};`)).toBe(true);
    // the client secret never leaves the server
    expect(JSON.stringify(url.toString())).not.toContain(CLIENT_SECRET);
  });

  it("only the owner, and only once TikTok is set up", async () => {
    access = editor;
    expect((await send(accountsRoute.POST, "POST", { platform: "tiktok", action: "start" })).status).toBe(403);
    access = owner;
    vi.stubEnv("TIKTOK_CLIENT_SECRET", "");
    expect((await send(accountsRoute.POST, "POST", { platform: "tiktok", action: "start" })).status).toBe(503);
  });

  it("the card says whether TikTok is set up", async () => {
    const on = await (await send(accountsRoute.GET, "GET")).json();
    expect(on.tiktok_configured).toBe(true);
    expect(on.tiktok).toBeNull();
    vi.stubEnv("TIKTOK_CLIENT_KEY", "");
    expect((await (await send(accountsRoute.GET, "GET")).json()).tiktok_configured).toBe(false);
  });
});

describe("callback", () => {
  it("connects the account with the exchanged tokens and lands on the card", async () => {
    const res = await cb(`code=CODE_abc&state=${state()}`);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://site.example/dashboard/profile?social=tiktok");
    expect(res.headers.get("set-cookie")).toMatch(/cc_tiktok_nonce=;.*Max-Age=0/i);
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(exchangeCode).toHaveBeenCalledWith(expect.anything(), "CODE_abc", "https://site.example/api/social/tiktok/callback");
    expect(connectTikTok).toHaveBeenCalledWith(expect.anything(), TOKEN_KEY, ORG, TOKENS);
  });

  it("refuses a state from another browser, a forged or expired state, or one made for Facebook", async () => {
    expect(landing(await cb(`code=c&state=${state()}`, "other-nonce"))).toBe("tiktok-error");
    expect(landing(await cb(`code=c&state=${state()}`, null))).toBe("tiktok-error");
    expect(landing(await cb(`code=c&state=${state({ exp: Date.now() - 1 })}`))).toBe("tiktok-error");
    expect(landing(await cb(`code=c&state=${state({ k: "meta" })}`))).toBe("tiktok-error");
    expect(landing(await cb(`code=c&state=${state()}x`))).toBe("tiktok-error");
    expect(exchangeCode).not.toHaveBeenCalled();
    expect(connectTikTok).not.toHaveBeenCalled();
  });

  it("refuses someone who no longer manages the listing (checked again, the redirect carries no sign-in)", async () => {
    answers = { "team_memberships.select": { data: { role: "editor" } }, "profiles.select": { data: { role: "contributor" } } };
    expect(landing(await cb(`code=c&state=${state()}`))).toBe("tiktok-error");
    expect(exchangeCode).not.toHaveBeenCalled();
  });

  it("an admin needs an approved, unexpired grant", async () => {
    answers = { "team_memberships.select": { data: null }, "profiles.select": { data: { role: "admin" } }, "contributor_access_requests.select": { data: null } };
    expect(landing(await cb(`code=c&state=${state()}`))).toBe("tiktok-error");
    answers["contributor_access_requests.select"] = { data: { id: "grant" } };
    expect(landing(await cb(`code=c&state=${state()}`))).toBe("tiktok");
  });

  it("Cancel on TikTok comes back without a code: nothing is exchanged", async () => {
    expect(landing(await cb(`error=access_denied&state=${state()}`))).toBe("tiktok-cancelled");
    expect(exchangeCode).not.toHaveBeenCalled();
  });

  it("a partial permission is handed straight back, and nothing is connected", async () => {
    exchangeCode.mockResolvedValue({ ...TOKENS, scopes: ["user.info.basic"] });
    expect(landing(await cb(`code=c&state=${state()}`))).toBe("tiktok-scopes");
    expect(revokeToken).toHaveBeenCalledWith(expect.anything(), TOKENS.access);
    expect(connectTikTok).not.toHaveBeenCalled();
  });

  it("a failed connect hands the permission back too", async () => {
    connectTikTok.mockResolvedValue({ ok: false, code: "unavailable" });
    expect(landing(await cb(`code=c&state=${state()}`))).toBe("tiktok-error");
    expect(revokeToken).toHaveBeenCalled();
  });

  it("is off until TikTok is set up", async () => {
    vi.stubEnv("TIKTOK_CLIENT_KEY", "");
    expect(landing(await cb(`code=c&state=${state()}`))).toBe("tiktok-error");
  });
});

describe("disconnect", () => {
  it("revokes at TikTok, then deletes the account (its videos and sealed tokens go with it)", async () => {
    answers["contributor_social_accounts.select"] = { data: { id: "acc-1", contributor_id: ORG } };
    readTikTokTokens.mockResolvedValue({ a: "act.ACCESS", ae: TOKENS.accessExpiresAt, r: "rft.REFRESH", re: TOKENS.refreshExpiresAt });
    const res = await send(accountsRoute.DELETE, "DELETE", undefined, "?platform=tiktok");
    expect(res.status).toBe(200);
    expect(revokeToken).toHaveBeenCalledWith(expect.anything(), "act.ACCESS");
    expect(ops).toContainEqual({ table: "contributor_social_accounts", op: "eq", args: ["platform", "tiktok"] });
    expect(ops.some((o) => o.table === "contributor_social_accounts" && o.op === "delete")).toBe(true);
  });

  it("still disconnects when TikTok cannot be reached", async () => {
    answers["contributor_social_accounts.select"] = { data: { id: "acc-1", contributor_id: ORG } };
    readTikTokTokens.mockResolvedValue(null);
    expect((await send(accountsRoute.DELETE, "DELETE", undefined, "?platform=tiktok")).status).toBe(200);
    expect(revokeToken).not.toHaveBeenCalled();
    expect(ops.some((o) => o.table === "contributor_social_accounts" && o.op === "delete")).toBe(true);
  });

  it("only the owner", async () => {
    access = editor;
    expect((await send(accountsRoute.DELETE, "DELETE", undefined, "?platform=tiktok")).status).toBe(403);
  });
});

describe("webhook", () => {
  const body = JSON.stringify({ client_key: CLIENT_KEY, event: "authorization.removed", create_time: 1765900000, user_openid: "act.example-open-id", content: "{\"reason\":1}" });
  const sign = (raw: string, t = Math.floor(Date.now() / 1000), secret = CLIENT_SECRET) =>
    `t=${t},s=${createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex")}`;
  const post = (raw: string, sig: string | null) =>
    webhook(new Request("http://localhost/api/social/tiktok/webhook", { method: "POST", body: raw, headers: sig ? { "TikTok-Signature": sig } : {} }));

  it("deletes the person's TikTok accounts on a signed authorization.removed", async () => {
    const res = await post(body, sign(body));
    expect(res.status).toBe(200);
    expect(deleteTikTokUser).toHaveBeenCalledWith(expect.anything(), "act.example-open-id");
  });

  it("refuses a missing, forged, stale or tampered signature, and touches nothing", async () => {
    expect((await post(body, null)).status).toBe(400);
    expect((await post(body, sign(body, undefined, "wrong-secret-0123456789"))).status).toBe(400);
    expect((await post(body, sign(body, Math.floor(Date.now() / 1000) - 3600))).status).toBe(400);
    expect((await post(body.replace("act.example", "act.someone"), sign(body))).status).toBe(400);
    expect(deleteTikTokUser).not.toHaveBeenCalled();
  });

  it("refuses an event for another app", async () => {
    const other = body.replace(CLIENT_KEY, "someotherclientkey");
    expect((await post(other, sign(other))).status).toBe(400);
  });

  it("acknowledges other events without acting", async () => {
    const other = JSON.stringify({ client_key: CLIENT_KEY, event: "video.publish.complete", create_time: 1, user_openid: "act.x", content: "{}" });
    expect((await post(other, sign(other))).status).toBe(200);
    expect(deleteTikTokUser).not.toHaveBeenCalled();
  });

  it("refuses a large body before reading it", async () => {
    const big = body + " ".repeat(20_000);
    const req = new Request("http://localhost/api/social/tiktok/webhook", { method: "POST", body: big, headers: { "TikTok-Signature": sign(big), "Content-Length": String(big.length) } });
    expect((await webhook(req)).status).toBe(413);
    // without a length header the size is still checked once read
    expect((await post(big, sign(big))).status).toBe(400);
    expect(deleteTikTokUser).not.toHaveBeenCalled();
  });

  it("is off until TikTok is set up", async () => {
    vi.stubEnv("TIKTOK_CLIENT_SECRET", "");
    expect((await post(body, sign(body))).status).toBe(503);
  });
});
