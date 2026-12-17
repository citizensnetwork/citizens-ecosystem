/**
 * src/lib/social/tiktok.ts (Connected accounts, Phase 3): TikTok's Login Kit and Display API, faked.
 * What this pins down: the client secret only travels in a server-to-server form body; tokens travel in the
 * Authorization header, never a URL; every field is checked (ids, usernames, links rebuilt on www.tiktok.com);
 * no picture is ever kept; TikTok's errors are grouped into what Connect does about them; webhooks verify.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { createHmac } from "node:crypto";
import {
  authorizeUrl,
  bundleOf,
  exchangeCode,
  hasAllScopes,
  itemFromVideo,
  latestVideos,
  readBundle,
  refreshTokens,
  revokeToken,
  tiktokConfig,
  tiktokErrorCode,
  userInfo,
  verifyWebhook,
  TikTokError,
  type TikTokConfig,
} from "@/lib/social/tiktok";

const CFG: TikTokConfig = { clientKey: "awtestclientkey01", clientSecret: "tiktoksecret0123456789" };
const NOW = Date.parse("2026-12-17T00:00:00Z");

type Call = { url: string; init?: RequestInit };
function fake(answer: (url: string, init?: RequestInit) => Response) {
  const calls: Call[] = [];
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return answer(url, init);
  });
  return { fetcher, calls };
}
const TOKEN_BODY = {
  access_token: "act.ACCESS",
  expires_in: 86400,
  open_id: "act.example-open-id",
  refresh_token: "rft.REFRESH",
  refresh_expires_in: 31536000,
  scope: "user.info.basic,user.info.profile,video.list",
  token_type: "Bearer",
};

afterEach(() => vi.unstubAllEnvs());

describe("config", () => {
  it("is null until both settings look right", () => {
    vi.stubEnv("TIKTOK_CLIENT_KEY", "");
    vi.stubEnv("TIKTOK_CLIENT_SECRET", CFG.clientSecret);
    expect(tiktokConfig()).toBeNull();
    vi.stubEnv("TIKTOK_CLIENT_KEY", "bad key!");
    expect(tiktokConfig()).toBeNull();
    vi.stubEnv("TIKTOK_CLIENT_KEY", CFG.clientKey);
    vi.stubEnv("TIKTOK_CLIENT_SECRET", "short");
    expect(tiktokConfig()).toBeNull();
    vi.stubEnv("TIKTOK_CLIENT_SECRET", ` ${CFG.clientSecret} `);
    expect(tiktokConfig()).toEqual(CFG);
  });
});

describe("login", () => {
  it("asks for the three read-only scopes, comma separated, with the state", () => {
    const url = new URL(authorizeUrl(CFG, "https://site.example/api/social/tiktok/callback", "STATE"));
    expect(url.origin + url.pathname).toBe("https://www.tiktok.com/v2/auth/authorize/");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_key: CFG.clientKey,
      scope: "user.info.basic,user.info.profile,video.list",
      response_type: "code",
      redirect_uri: "https://site.example/api/social/tiktok/callback",
      state: "STATE",
    });
  });

  it("trades the code server to server, the secret in the form body only", async () => {
    const { fetcher, calls } = fake(() => Response.json(TOKEN_BODY));
    const t = await exchangeCode(CFG, "CODE_abc*!", "https://site.example/cb", fetcher, NOW);
    expect(calls[0].url).toBe("https://open.tiktokapis.com/v2/oauth/token/");
    expect(calls[0].url).not.toContain(CFG.clientSecret);
    expect(calls[0].init?.method).toBe("POST");
    const body = new URLSearchParams(String(calls[0].init?.body));
    expect(Object.fromEntries(body)).toEqual({
      client_key: CFG.clientKey, client_secret: CFG.clientSecret, code: "CODE_abc*!", grant_type: "authorization_code", redirect_uri: "https://site.example/cb",
    });
    expect(t).toEqual({
      openId: "act.example-open-id", access: "act.ACCESS", refresh: "rft.REFRESH",
      accessExpiresAt: "2026-12-18T00:00:00.000Z", refreshExpiresAt: "2027-12-17T00:00:00.000Z",
      scopes: ["user.info.basic", "user.info.profile", "video.list"],
    });
    expect(hasAllScopes(t.scopes)).toBe(true);
    expect(hasAllScopes(["user.info.basic", "video.list"])).toBe(false);
  });

  it("refuses a malformed code without calling TikTok, and an answer without usable tokens", async () => {
    const { fetcher } = fake(() => Response.json(TOKEN_BODY));
    await expect(exchangeCode(CFG, "bad code", "https://x/cb", fetcher)).rejects.toBeInstanceOf(TikTokError);
    expect(fetcher).not.toHaveBeenCalled();
    const bad = fake(() => Response.json({ ...TOKEN_BODY, open_id: "has space" }));
    await expect(exchangeCode(CFG, "c", "https://x/cb", bad.fetcher)).rejects.toMatchObject({ code: "unavailable" });
  });

  it("refreshes with the refresh token and keeps whatever new refresh token comes back", async () => {
    const { fetcher, calls } = fake(() => Response.json({ ...TOKEN_BODY, refresh_token: "rft.NEW" }));
    const t = await refreshTokens(CFG, "rft.REFRESH", fetcher, NOW);
    expect(Object.fromEntries(new URLSearchParams(String(calls[0].init?.body)))).toMatchObject({ grant_type: "refresh_token", refresh_token: "rft.REFRESH" });
    expect(t.refresh).toBe("rft.NEW");
    const dead = fake(() => Response.json({ error: "invalid_grant", error_description: "expired" }, { status: 400 }));
    await expect(refreshTokens(CFG, "rft.REFRESH", dead.fetcher)).rejects.toMatchObject({ code: "token_invalid" });
  });

  it("revoking is best effort", async () => {
    const ok = fake(() => Response.json({}));
    expect(await revokeToken(CFG, "act.ACCESS", ok.fetcher)).toBe(true);
    expect(ok.calls[0].url).toBe("https://open.tiktokapis.com/v2/oauth/revoke/");
    expect(Object.fromEntries(new URLSearchParams(String(ok.calls[0].init?.body)))).toMatchObject({ token: "act.ACCESS" });
    const down = fake(() => { throw new Error("offline"); });
    expect(await revokeToken(CFG, "act.ACCESS", down.fetcher)).toBe(false);
  });
});

describe("reading", () => {
  it("reads who the account is with the token in the header, never the URL", async () => {
    const { fetcher, calls } = fake(() =>
      Response.json({ data: { user: { open_id: "act.example-open-id", username: "grace.church", display_name: "Grace\u202E Church\n" } }, error: { code: "ok", message: "" } }),
    );
    const u = await userInfo("act.ACCESS", fetcher);
    expect(u).toEqual({ openId: "act.example-open-id", username: "grace.church", displayName: "Grace Church" });
    expect(calls[0].url).toBe("https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,username");
    expect(calls[0].url).not.toContain("ACCESS");
    expect((calls[0].init?.headers as Record<string, string>).authorization).toBe("Bearer act.ACCESS");
  });

  it("refuses a user without a safe username (links are built from it)", async () => {
    const { fetcher } = fake(() => Response.json({ data: { user: { open_id: "act.x", username: "../evil" } }, error: { code: "ok" } }));
    await expect(userInfo("act.ACCESS", fetcher)).rejects.toMatchObject({ code: "unavailable" });
  });

  it("lists the latest public videos, newest first, links rebuilt on www.tiktok.com, no pictures", async () => {
    const { fetcher, calls } = fake(() =>
      Response.json({
        data: {
          videos: [
            { id: "7300000000000000001", title: "", video_description: "Sunday worship\nmore text", create_time: 1765700000, cover_image_url: "https://p16-sign.tiktokcdn.com/x.jpeg", share_url: "https://evil.example/" },
            { id: "7300000000000000002", title: "Carols night", create_time: 1765800000 },
            { id: "not-a-number", title: "dropped" },
          ],
          cursor: 0,
          has_more: false,
        },
        error: { code: "ok" },
      }),
    );
    const items = await latestVideos("act.ACCESS", "grace.church", fetcher);
    expect(calls[0].init?.method).toBe("POST");
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ max_count: 10 });
    expect(calls[0].url).toContain("/v2/video/list/?fields=");
    expect(calls[0].url).not.toContain("cover_image_url");
    expect(items).toEqual([
      { externalId: "7300000000000000002", title: "Carols night", url: "https://www.tiktok.com/@grace.church/video/7300000000000000002", thumbnailUrl: null, publishedAt: new Date(1765800000 * 1000).toISOString() },
      { externalId: "7300000000000000001", title: "Sunday worship", url: "https://www.tiktok.com/@grace.church/video/7300000000000000001", thumbnailUrl: null, publishedAt: new Date(1765700000 * 1000).toISOString() },
    ]);
  });

  it("an untitled video still has a title", () => {
    expect(itemFromVideo({ id: "1" }, "grace")?.title).toBe("A video on TikTok");
  });

  it("groups TikTok's errors", () => {
    expect(tiktokErrorCode(401, { error: { code: "access_token_invalid" } })).toBe("token_invalid");
    expect(tiktokErrorCode(400, { error: "invalid_grant" })).toBe("token_invalid");
    expect(tiktokErrorCode(429, null)).toBe("rate_limited");
    expect(tiktokErrorCode(200, { error: { code: "rate_limit_exceeded" } })).toBe("rate_limited");
    expect(tiktokErrorCode(403, { error: { code: "scope_not_authorized" } })).toBe("permission");
    expect(tiktokErrorCode(500, null)).toBe("unavailable");
  });

  it("an envelope with an error code is a failure even with status 200", async () => {
    const { fetcher } = fake(() => Response.json({ data: {}, error: { code: "scope_not_authorized" } }));
    await expect(userInfo("act.ACCESS", fetcher)).rejects.toMatchObject({ code: "permission" });
    const down = fake(() => { throw new Error("offline"); });
    await expect(userInfo("act.ACCESS", down.fetcher)).rejects.toMatchObject({ code: "unavailable" });
  });
});

describe("token bundle", () => {
  it("round-trips and refuses anything malformed", () => {
    const b = bundleOf({ openId: "o", access: "act.A", accessExpiresAt: "2026-12-18T00:00:00.000Z", refresh: "rft.R", refreshExpiresAt: "2027-12-17T00:00:00.000Z", scopes: [] });
    expect(readBundle(JSON.stringify(b))).toEqual(b);
    expect(readBundle(null)).toBeNull();
    expect(readBundle("not json")).toBeNull();
    expect(readBundle(JSON.stringify({ ...b, ae: "soon" }))).toBeNull();
    expect(readBundle(JSON.stringify({ ...b, a: "" }))).toBeNull();
  });
});

describe("webhook", () => {
  const raw = JSON.stringify({ client_key: CFG.clientKey, event: "authorization.removed", create_time: 1, user_openid: "act.example-open-id", content: "{}" });
  const t = Math.floor(NOW / 1000);
  const sig = (body = raw, ts = t, secret = CFG.clientSecret) => `t=${ts},s=${createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex")}`;

  it("accepts a fresh delivery signed with the client secret", () => {
    expect(verifyWebhook(sig(), raw, CFG, NOW)).toEqual({ event: "authorization.removed", openId: "act.example-open-id" });
  });

  it("refuses everything else", () => {
    expect(verifyWebhook(null, raw, CFG, NOW)).toBeNull();
    expect(verifyWebhook("garbage", raw, CFG, NOW)).toBeNull();
    expect(verifyWebhook(sig(raw, t, "another-secret-0123456"), raw, CFG, NOW)).toBeNull();
    expect(verifyWebhook(sig(raw, t - 301), raw, CFG, NOW)).toBeNull();
    expect(verifyWebhook(sig(raw, t + 301), raw, CFG, NOW)).toBeNull();
    expect(verifyWebhook(sig(), raw + " ", CFG, NOW)).toBeNull();
    const other = raw.replace(CFG.clientKey, "anotherappkey0001");
    expect(verifyWebhook(sig(other), other, CFG, NOW)).toBeNull();
    const noUser = JSON.stringify({ event: "authorization.removed", user_openid: "" });
    expect(verifyWebhook(sig(noUser), noUser, CFG, NOW)).toBeNull();
  });
});
