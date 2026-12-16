import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { createHmac } from "node:crypto";

/**
 * "Connect with Facebook" end to end, with Meta and the database faked (Connected accounts, Phase 2):
 *   start (owner only) → Facebook → callback (state AND this browser's cookie) → Pages wait, sealed → the owner picks one.
 * Plus Meta's deauthorize and data-deletion callbacks, which only act on a request signed with the app secret.
 * The point of most of these: nothing connects without the owner, a login link made by someone else cannot bring a
 * stranger's Pages to their listing, and a token never appears anywhere but sealed.
 */
const ORG = "11111111-1111-4111-8111-111111111111";
const USER = "33333333-3333-4333-8333-333333333333";
const OTHER = "55555555-5555-4555-8555-555555555555";
const APP_SECRET = "abcdef0123456789abcdef";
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
const metaUserId = vi.fn();
const listPages = vi.fn();
vi.mock("@/lib/social/meta", async () => {
  const actual = await vi.importActual<typeof import("@/lib/social/meta")>("@/lib/social/meta");
  return {
    ...actual,
    exchangeCode: (...a: unknown[]) => exchangeCode(...a),
    metaUserId: (...a: unknown[]) => metaUserId(...a),
    listPages: (...a: unknown[]) => listPages(...a),
  };
});
const connectMetaPage = vi.fn();
const deleteMetaUser = vi.fn();
vi.mock("@/lib/social/accounts", async () => {
  const actual = await vi.importActual<typeof import("@/lib/social/accounts")>("@/lib/social/accounts");
  return { ...actual, connectMetaPage: (...a: unknown[]) => connectMetaPage(...a), deleteMetaUser: (...a: unknown[]) => deleteMetaUser(...a) };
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
  for (const m of ["upsert", "update", "delete", "insert", "select", "eq", "gt", "not", "in", "order", "limit"]) chain[m] = rec(m);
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
const { GET: callback } = await import("@/app/api/social/meta/callback/route");
const { POST: dataDeletion } = await import("@/app/api/social/meta/data-deletion/route");
const { POST: deauthorize } = await import("@/app/api/social/meta/deauthorize/route");
const { sealToken, signPayload, openToken } = await import("@/lib/social/crypto");

const ctx = { params: Promise.resolve({ handle: "church-example" }) };
const API = "http://localhost/api/contributor/church-example/social-accounts";
const owner: Access = { hasAccess: true, isOwner: true, isAdminWithAccess: false, contributorId: ORG, teamRole: "owner" };
const editor: Access = { hasAccess: true, isOwner: false, isAdminWithAccess: false, contributorId: ORG, teamRole: "editor" };

async function send(fn: (r: NextRequest, c: typeof ctx) => Promise<Response | undefined>, method: string, body?: unknown, qs = "") {
  const res = await fn(new NextRequest(API + qs, { method, headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }), ctx);
  if (!res) throw new Error("no response");
  return res;
}

const PAGE = { id: "1001", name: "Grace Church", link: "https://www.facebook.com/grace", accessToken: "PAGE_TOKEN", instagram: { id: "17841400000000001", username: "grace.church" } };
const state = (over: Record<string, unknown> = {}) =>
  signPayload({ k: "meta", c: ORG, u: USER, n: "nonce-abc", exp: Date.now() + 60_000, ...over }, TOKEN_KEY);
const cb = (q: string, cookie: string | null = "nonce-abc") =>
  callback(new NextRequest(`http://localhost/api/social/meta/callback?${q}`, { headers: cookie ? { cookie: `cc_meta_nonce=${cookie}` } : {} }));
const landing = (res: Response) => new URL(res.headers.get("location") ?? "").searchParams.get("social");

beforeEach(() => {
  vi.stubEnv("META_APP_ID", "123456789");
  vi.stubEnv("META_APP_SECRET", APP_SECRET);
  vi.stubEnv("SOCIAL_TOKEN_KEY", TOKEN_KEY.toString("base64"));
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://site.example");
  access = owner;
  ops = [];
  answers = {};
  for (const f of [exchangeCode, metaUserId, listPages, connectMetaPage, deleteMetaUser]) f.mockReset();
  exchangeCode.mockResolvedValue({ token: "USER_TOKEN", expiresAt: null });
  metaUserId.mockResolvedValue("10200300");
  listPages.mockResolvedValue([PAGE]);
});
afterEach(() => vi.unstubAllEnvs());

describe("start", () => {
  it("gives the owner Facebook's login address with a signed state, and binds it to this browser with a cookie", async () => {
    const res = await send(accountsRoute.POST, "POST", { platform: "meta", action: "start" });
    expect(res.status).toBe(200);
    const url = new URL((await res.json()).url);
    expect(url.origin + url.pathname).toBe("https://www.facebook.com/v26.0/dialog/oauth");
    expect(url.searchParams.get("redirect_uri")).toBe("https://site.example/api/social/meta/callback");
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/^cc_meta_nonce=[A-Za-z0-9_-]+;/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toMatch(/Path=\/api\/social\/meta\/callback/);
    const { verifySigned } = await import("@/lib/social/crypto");
    const s = verifySigned<{ c: string; u: string; n: string }>(url.searchParams.get("state"), TOKEN_KEY);
    expect(s).toMatchObject({ k: "meta", c: ORG, u: USER });
    expect(cookie.startsWith(`cc_meta_nonce=${s?.n};`)).toBe(true);
  });

  it("only the owner, and only once Meta is set up", async () => {
    access = editor;
    expect((await send(accountsRoute.POST, "POST", { platform: "meta", action: "start" })).status).toBe(403);
    access = owner;
    vi.stubEnv("SOCIAL_TOKEN_KEY", "");
    expect((await send(accountsRoute.POST, "POST", { platform: "meta", action: "start" })).status).toBe(503);
  });
});

describe("callback", () => {
  it("keeps the person's Pages for 15 minutes with the token SEALED, then lands on the picker", async () => {
    const res = await cb(`code=AQD_code&state=${state()}`);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://site.example/dashboard/profile?social=pick");
    expect(res.headers.get("set-cookie")).toMatch(/cc_meta_nonce=;.*Max-Age=0/i);
    expect(exchangeCode).toHaveBeenCalledWith(expect.anything(), "AQD_code", "https://site.example/api/social/meta/callback");
    const up = ops.find((o) => o.table === "contributor_social_pending" && o.op === "upsert")!;
    const row = up.args[0] as Record<string, string>;
    expect(row).toMatchObject({ contributor_id: ORG, user_id: USER, provider: "meta", provider_user_id: "10200300", pages: [{ id: "1001", name: "Grace Church", instagram: "grace.church" }] });
    expect(JSON.stringify(row)).not.toContain("USER_TOKEN");
    expect(JSON.stringify(row)).not.toContain("PAGE_TOKEN");
    expect(openToken(row.token_ciphertext, ORG, TOKEN_KEY)).toBe("USER_TOKEN");
    expect(Date.parse(row.expires_at) - Date.parse(row.created_at)).toBe(15 * 60_000);
  });

  it("refuses a login started in another browser (no cookie, or another nonce): nothing is read or stored", async () => {
    for (const cookie of [null, "someone-else"]) {
      const res = await cb(`code=AQD_code&state=${state()}`, cookie);
      expect(landing(res)).toBe("error");
    }
    expect(exchangeCode).not.toHaveBeenCalled();
    expect(ops).toEqual([]);
  });

  it("refuses a state that was changed, expired, or is not ours", async () => {
    const good = state();
    const forged = `${Buffer.from(JSON.stringify({ k: "meta", c: OTHER, u: USER, n: "nonce-abc", exp: Date.now() + 60_000 })).toString("base64url")}.${good.split(".")[1]}`;
    for (const s of [forged, state({ exp: Date.now() - 1 }), state({ k: "other" }), state({ c: "not-a-uuid" }), "rubbish"]) {
      expect(landing(await cb(`code=AQD_code&state=${s}`))).toBe("error");
    }
    expect(ops).toEqual([]);
  });

  it("Cancel on Facebook lands as cancelled; no Pages lands as none; Meta failing lands as error", async () => {
    expect(landing(await cb(`error=access_denied&state=${state()}`))).toBe("cancelled");
    listPages.mockResolvedValueOnce([]);
    expect(landing(await cb(`code=c&state=${state()}`))).toBe("none");
    exchangeCode.mockRejectedValueOnce(new Error("boom"));
    expect(landing(await cb(`code=c&state=${state()}`))).toBe("error");
    expect(ops).toEqual([]);
  });
});

describe("pick a Page", () => {
  const pending = (over: Record<string, unknown> = {}) => ({
    user_id: USER, provider_user_id: "10200300", token_ciphertext: sealToken("USER_TOKEN", ORG, TOKEN_KEY),
    pages: [{ id: "1001", name: "Grace Church", instagram: "grace.church" }], expires_at: new Date(Date.now() + 60_000).toISOString(), ...over,
  });

  it("connects the chosen Page, read again with the person's own token, and clears the waiting list", async () => {
    answers["contributor_social_pending.select"] = { data: pending() };
    connectMetaPage.mockResolvedValue({ ok: true });
    const res = await send(accountsRoute.POST, "POST", { platform: "facebook", page_id: "1001" });
    expect(res.status).toBe(201);
    expect(listPages).toHaveBeenCalledWith(expect.anything(), "USER_TOKEN");
    expect(connectMetaPage).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.any(Buffer), ORG, PAGE, "10200300");
    expect(ops.some((o) => o.table === "contributor_social_pending" && o.op === "delete")).toBe(true);
  });

  it("only the person who logged in, before it expires, and only one of the Pages Facebook listed", async () => {
    answers["contributor_social_pending.select"] = { data: pending({ user_id: OTHER }) };
    expect((await send(accountsRoute.POST, "POST", { platform: "facebook", page_id: "1001" })).status).toBe(409);
    answers["contributor_social_pending.select"] = { data: pending({ expires_at: new Date(Date.now() - 1).toISOString() }) };
    expect((await send(accountsRoute.POST, "POST", { platform: "facebook", page_id: "1001" })).status).toBe(409);
    answers["contributor_social_pending.select"] = { data: pending() };
    expect((await send(accountsRoute.POST, "POST", { platform: "facebook", page_id: "2002" })).status).toBe(400);
    expect((await send(accountsRoute.POST, "POST", { platform: "facebook", page_id: "../me" })).status).toBe(400);
    listPages.mockResolvedValueOnce([]);
    expect((await send(accountsRoute.POST, "POST", { platform: "facebook", page_id: "1001" })).status).toBe(409);
    expect(connectMetaPage).not.toHaveBeenCalled();
  });

  it("an editor cannot pick", async () => {
    access = editor;
    expect((await send(accountsRoute.POST, "POST", { platform: "facebook", page_id: "1001" })).status).toBe(403);
  });
});

describe("the card", () => {
  it("shows the waiting Pages only to the person who logged in, and never a token", async () => {
    answers["contributor_social_pending.select"] = { data: { user_id: USER, pages: [{ id: "1001", name: "Grace Church", instagram: null }], expires_at: "2026-12-16T10:15:00Z" } };
    const mine = await (await send(accountsRoute.GET, "GET")).json();
    expect(mine.meta_configured).toBe(true);
    expect(mine.meta_pending.pages).toEqual([{ id: "1001", name: "Grace Church", instagram: null }]);
    expect(JSON.stringify(mine)).not.toMatch(/token/i);

    answers["contributor_social_pending.select"] = { data: { user_id: OTHER, pages: [{ id: "1001", name: "Grace Church" }], expires_at: "2026-12-16T10:15:00Z" } };
    expect((await (await send(accountsRoute.GET, "GET")).json()).meta_pending).toBeUndefined();
    access = editor;
    expect((await (await send(accountsRoute.GET, "GET")).json()).meta_pending).toBeUndefined();
  });

  it("disconnects Facebook or Instagram (their token cascades), or drops the waiting Pages", async () => {
    await send(accountsRoute.DELETE, "DELETE", undefined, "?platform=instagram");
    expect(ops.filter((o) => o.table === "contributor_social_accounts" && o.op === "eq").map((o) => o.args)).toContainEqual(["platform", "instagram"]);
    expect(ops.some((o) => o.table === "listing_sources" && (o.op === "delete" || o.op === "update"))).toBe(false);
    ops = [];
    await send(accountsRoute.DELETE, "DELETE", undefined, "?platform=pending");
    expect(ops.some((o) => o.table === "contributor_social_pending" && o.op === "delete")).toBe(true);
    expect(ops.some((o) => o.table === "contributor_social_accounts" && o.op === "delete")).toBe(false);
    expect((await send(accountsRoute.DELETE, "DELETE", undefined, "?platform=tiktok")).status).toBe(400);
  });
});

describe("Meta's deauthorize and data-deletion callbacks", () => {
  const signed = (payload: object, secret = APP_SECRET) => {
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    return `${createHmac("sha256", secret).update(body).digest("base64url")}.${body}`;
  };
  const post = (fn: (r: Request) => Promise<Response>, value: string) =>
    fn(new Request("http://localhost/api/social/meta/x", { method: "POST", body: new URLSearchParams({ signed_request: value }) }));

  it("deletes what that person connected and answers Meta with a status page and a code", async () => {
    deleteMetaUser.mockResolvedValue({ ok: true, removed: 2 });
    const res = await post(dataDeletion, signed({ algorithm: "HMAC-SHA256", user_id: "10200300" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.confirmation_code).toMatch(/^[A-Za-z0-9_-]{12}$/);
    expect(body.url).toBe(`https://site.example/data-deletion?code=${body.confirmation_code}`);
    expect(deleteMetaUser).toHaveBeenCalledWith(expect.anything(), "10200300");

    expect(await (await post(deauthorize, signed({ algorithm: "HMAC-SHA256", user_id: "10200300" }))).json()).toEqual({ ok: true });
    expect(deleteMetaUser).toHaveBeenCalledTimes(2);
  });

  it("refuses anything not signed with the app secret, and deletes nothing", async () => {
    for (const v of [signed({ algorithm: "HMAC-SHA256", user_id: "10200300" }, "not-the-app-secret-000"), "x.y", ""]) {
      expect((await post(dataDeletion, v)).status).toBe(400);
      expect((await post(deauthorize, v)).status).toBe(400);
    }
    expect(deleteMetaUser).not.toHaveBeenCalled();
  });

  it("503 until Meta is set up; 500 (so Meta retries) when the deletion fails", async () => {
    deleteMetaUser.mockResolvedValue({ ok: false, removed: 0 });
    expect((await post(dataDeletion, signed({ algorithm: "HMAC-SHA256", user_id: "1" }))).status).toBe(500);
    vi.stubEnv("META_APP_SECRET", "");
    expect((await post(dataDeletion, signed({ algorithm: "HMAC-SHA256", user_id: "1" }))).status).toBe(503);
  });
});
