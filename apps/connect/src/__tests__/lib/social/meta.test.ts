/**
 * The Meta Graph client (src/lib/social/meta.ts, Connected accounts Phase 2). Answered from memory: no network.
 * What this pins down: the app's settings come only from the environment; the login dialog asks for a configuration or
 * the smallest read-only scopes; tokens travel in a header with an appsecret_proof, never in the URL; every field Meta
 * returns is checked (ids, links on facebook.com / instagram.com, pictures on Meta's image hosts) and dropped when
 * wrong; Meta's errors map to what Connect does; and a signed_request verifies only with the app secret.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { createHmac } from "node:crypto";
import {
  GRAPH_BASE,
  META_IMAGE,
  MetaError,
  appSecretProof,
  dialogUrl,
  exchangeCode,
  instagramMedia,
  itemFromMedia,
  itemFromPagePost,
  listPages,
  metaConfig,
  metaErrorCode,
  MAX_BODY,
  pagePosts,
  parseSignedRequest,
  type MetaConfig,
} from "@/lib/social/meta";

const CFG: MetaConfig = { appId: "123456789", appSecret: "abcdef0123456789abcdef", configId: null };
afterEach(() => vi.unstubAllEnvs());

type Call = { url: URL; headers: Record<string, string> };
function fake(answers: Array<{ status?: number; body: unknown }>) {
  const calls: Call[] = [];
  const fetcher = vi.fn(async (input: string, init?: RequestInit) => {
    calls.push({ url: new URL(input), headers: (init?.headers ?? {}) as Record<string, string> });
    const a = answers.shift() ?? { status: 500, body: {} };
    return new Response(JSON.stringify(a.body), { status: a.status ?? 200 });
  });
  return { fetcher, calls };
}

describe("metaConfig", () => {
  it("needs a numeric app id and a plausible secret; the configuration id is optional", () => {
    expect(metaConfig()).toBeNull();
    vi.stubEnv("META_APP_ID", "123456789");
    vi.stubEnv("META_APP_SECRET", "short");
    expect(metaConfig()).toBeNull();
    vi.stubEnv("META_APP_SECRET", "abcdef0123456789abcdef");
    expect(metaConfig()).toEqual({ appId: "123456789", appSecret: "abcdef0123456789abcdef", configId: null });
    vi.stubEnv("META_LOGIN_CONFIG_ID", "987654321");
    expect(metaConfig()?.configId).toBe("987654321");
  });
});

describe("dialogUrl", () => {
  it("asks for a code with the state; a configuration replaces the scope list", () => {
    const plain = new URL(dialogUrl(CFG, "https://app.example/api/social/meta/callback", "S"));
    expect(plain.origin + plain.pathname).toBe("https://www.facebook.com/v26.0/dialog/oauth");
    expect(plain.searchParams.get("response_type")).toBe("code");
    expect(plain.searchParams.get("state")).toBe("S");
    expect(plain.searchParams.get("scope")).toBe("pages_show_list,pages_read_engagement,instagram_basic,business_management");
    const withConfig = new URL(dialogUrl({ ...CFG, configId: "555" }, "https://app.example/cb", "S"));
    expect(withConfig.searchParams.get("config_id")).toBe("555");
    expect(withConfig.searchParams.has("scope")).toBe(false);
  });
});

describe("exchangeCode", () => {
  it("code, then a long-lived token; the secret goes only to the token endpoint", async () => {
    const { fetcher, calls } = fake([{ body: { access_token: "SHORT" } }, { body: { access_token: "LONG", expires_in: 5184000 } }]);
    const t = await exchangeCode(CFG, "AQD_code-1", "https://app.example/cb", fetcher, 0);
    expect(t).toEqual({ token: "LONG", expiresAt: new Date(5184000 * 1000).toISOString() });
    expect(calls[0].url.pathname).toBe("/v26.0/oauth/access_token");
    expect(calls[0].url.searchParams.get("code")).toBe("AQD_code-1");
    expect(calls[1].url.searchParams.get("grant_type")).toBe("fb_exchange_token");
    expect(calls[1].url.searchParams.get("fb_exchange_token")).toBe("SHORT");
  });

  it("refuses a code with odd characters before calling anyone", async () => {
    const { fetcher } = fake([]);
    await expect(exchangeCode(CFG, "a b&c=d", "https://x.example", fetcher)).rejects.toBeInstanceOf(MetaError);
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("listPages", () => {
  it("token in the header with a proof, never in the URL; keeps only well-formed Pages", async () => {
    const { fetcher, calls } = fake([
      {
        body: {
          data: [
            { id: "1001", name: "Grace\u0007 Church", link: "https://www.facebook.com/grace", access_token: "PAGE1", instagram_business_account: { id: "17841400000000001", username: "grace.church" } },
            { id: "1002", name: "No IG", access_token: "PAGE2", link: "javascript:alert(1)" },
            { id: "not-a-page", name: "Bad", access_token: "X" },
            { id: "1003", name: "", access_token: "Y" },
            { id: "1004", name: "Bad IG", access_token: "Z", instagram_business_account: { id: "1", username: "bad name!" } },
          ],
        },
      },
    ]);
    const pages = await listPages(CFG, "USER", fetcher);
    expect(calls[0].url.toString()).not.toContain("USER");
    expect(calls[0].headers.authorization).toBe("Bearer USER");
    expect(calls[0].url.searchParams.get("appsecret_proof")).toBe(appSecretProof("USER", CFG.appSecret));
    expect(pages).toEqual([
      { id: "1001", name: "Grace Church", link: "https://www.facebook.com/grace", accessToken: "PAGE1", instagram: { id: "17841400000000001", username: "grace.church" } },
      { id: "1002", name: "No IG", link: "https://www.facebook.com/1002", accessToken: "PAGE2", instagram: null },
      { id: "1004", name: "Bad IG", link: "https://www.facebook.com/1004", accessToken: "Z", instagram: null },
    ]);
  });
});

describe("items", () => {
  it("a Page post: first line of the message, Facebook link, Meta picture only", () => {
    expect(
      itemFromPagePost({ id: "1001_55", message: "\n Sunday service \nmore", permalink_url: "https://www.facebook.com/1001/posts/55", full_picture: "https://scontent.xx.fbcdn.net/v/a.jpg?x=1", created_time: "2026-12-14T08:00:00+0000" }),
    ).toEqual({ externalId: "1001_55", kind: "post", title: "Sunday service", url: "https://www.facebook.com/1001/posts/55", thumbnailUrl: "https://scontent.xx.fbcdn.net/v/a.jpg?x=1", publishedAt: "2026-12-14T08:00:00.000Z", body: "Sunday service\nmore", pictures: null, videoUrl: null });
    expect(itemFromPagePost({ id: "1_2", permalink_url: "https://www.facebook.com/x", full_picture: "https://evil.example/a.jpg" })).toMatchObject({ title: "A post on Facebook", thumbnailUrl: null });
    expect(itemFromPagePost({ id: "1_2", permalink_url: "https://evil.example/facebook.com/" })).toBeNull();
    expect(itemFromPagePost({ id: "1 2", permalink_url: "https://www.facebook.com/x" })).toBeNull();
  });

  it("an Instagram post: a video shows its cover, an image its picture; links stay on instagram.com", () => {
    const base = { id: "18000000000000001", permalink: "https://www.instagram.com/p/abc/", timestamp: "2026-12-15T10:00:00+0000" };
    expect(itemFromMedia({ ...base, media_type: "VIDEO", media_url: "https://scontent.cdninstagram.com/v.mp4", thumbnail_url: "https://scontent.cdninstagram.com/t.jpg" })?.thumbnailUrl).toBe("https://scontent.cdninstagram.com/t.jpg");
    expect(itemFromMedia({ ...base, media_type: "IMAGE", media_url: "https://scontent-jnb1-1.cdninstagram.com/i.jpg", caption: "Hello" })).toMatchObject({ title: "Hello", thumbnailUrl: "https://scontent-jnb1-1.cdninstagram.com/i.jpg" });
    expect(itemFromMedia({ ...base, permalink: "https://instagram.com.evil.example/p/abc/" })).toBeNull();
  });

  it("tells videos from posts: a reel, a Page's own video and an Instagram video play; a photo, an album and a shared link do not", () => {
    const fb = (permalink_url: string, attachment?: Record<string, string>) =>
      itemFromPagePost({ id: "1_2", permalink_url, ...(attachment ? { attachments: { data: [attachment] } } : {}) })?.kind;
    expect(fb("https://www.facebook.com/reel/1860825801730069/")).toBe("video");
    expect(fb("https://www.facebook.com/impact/videos/55/")).toBe("video");
    expect(fb("https://www.facebook.com/1001/posts/55", { media_type: "video", type: "video_inline" })).toBe("video");
    expect(fb("https://www.facebook.com/1001/posts/55", { media_type: "video", type: "video_share_youtube" })).toBe("post");
    expect(fb("https://www.facebook.com/1001/posts/55", { media_type: "photo", type: "photo" })).toBe("post");
    expect(fb("https://www.facebook.com/1001/posts/55")).toBe("post");
    const ig = (media_type: string) => itemFromMedia({ id: "18", permalink: "https://www.instagram.com/p/abc/", media_type })?.kind;
    expect([ig("VIDEO"), ig("IMAGE"), ig("CAROUSEL_ALBUM")]).toEqual(["video", "post", "post"]);
  });

  it("keeps all the words with their lines, cleaned, and at most 3,000 characters", () => {
    const body = (message: string) => itemFromPagePost({ id: "1_2", permalink_url: "https://www.facebook.com/x", message })?.body;
    expect(body("Daily Thought\r\n\r\n\r\n\r\nRejoice\u202E  always. \n Pray. ")).toBe("Daily Thought\n\nRejoice always.\nPray.");
    expect(body("x".repeat(5000))).toHaveLength(MAX_BODY);
    expect(body(" \n ")).toBeNull();
  });

  it("keeps every picture of an album, and the file of a video that is theirs; only from Meta's media hosts", () => {
    const at = (n: number | string) => ({ media: { image: { src: `https://scontent.xx.fbcdn.net/${n}.jpg` } } });
    const post = (attachment: object) => itemFromPagePost({ id: "1_2", permalink_url: "https://www.facebook.com/1001/posts/55", attachments: { data: [attachment] } })!;
    expect(post({ media_type: "album", subattachments: { data: [at(1), at(2), at(2), { media: { image: { src: "https://evil.example/3.jpg" } } }] } }).pictures).toEqual(["https://scontent.xx.fbcdn.net/1.jpg", "https://scontent.xx.fbcdn.net/2.jpg"]);
    expect(post({ media_type: "album", subattachments: { data: [at(1)] } }).pictures).toBeNull();
    expect(post({ media_type: "video", type: "video_inline", media: { source: "https://video.xx.fbcdn.net/v.mp4?x=1" } }).videoUrl).toBe("https://video.xx.fbcdn.net/v.mp4?x=1");
    expect(post({ media_type: "video", type: "video_inline", media: { source: "https://evil.example/v.mp4" } })).toMatchObject({ kind: "video", videoUrl: null });
    const ig = (m: object) => itemFromMedia({ id: "18", permalink: "https://www.instagram.com/p/abc/", ...m })!;
    expect(ig({ media_type: "VIDEO", media_url: "https://scontent.cdninstagram.com/v.mp4" }).videoUrl).toBe("https://scontent.cdninstagram.com/v.mp4");
    expect(ig({ media_type: "VIDEO", thumbnail_url: "https://scontent.cdninstagram.com/t.jpg" }).videoUrl).toBeNull();      // licensed music: Meta leaves the file out
    expect(ig({ media_type: "CAROUSEL_ALBUM", children: { data: [{ media_type: "IMAGE", media_url: "https://scontent.cdninstagram.com/1.jpg" }, { media_type: "VIDEO", media_url: "https://scontent.cdninstagram.com/2.mp4", thumbnail_url: "https://scontent.cdninstagram.com/2.jpg" }] } }).pictures).toEqual(["https://scontent.cdninstagram.com/1.jpg", "https://scontent.cdninstagram.com/2.jpg"]);
  });

  it("the picture rule is the database's: Meta image hosts only, lookalikes refused", () => {
    expect(META_IMAGE.test("https://scontent.xx.fbcdn.net/a.jpg")).toBe(true);
    expect(META_IMAGE.test("https://fbcdn.net/a.jpg")).toBe(false);
    expect(META_IMAGE.test("https://evil.fbcdn.net.example.com/a.jpg")).toBe(false);
    expect(META_IMAGE.test("http://scontent.cdninstagram.com/a.jpg")).toBe(false);
  });

  it("pagePosts and instagramMedia read the right edges, newest first, at most ten", async () => {
    const posts = Array.from({ length: 12 }, (_, i) => ({ id: `1001_${i}`, permalink_url: `https://www.facebook.com/1001/posts/${i}`, created_time: new Date(Date.UTC(2026, 11, i + 1)).toISOString() }));
    const { fetcher, calls } = fake([{ body: { data: posts } }, { body: { data: [] } }]);
    const got = await pagePosts(CFG, "1001", "PAGE", fetcher);
    expect(calls[0].url.pathname).toBe("/v26.0/1001/published_posts");
    expect(got).toHaveLength(10);
    expect(got[0].externalId).toBe("1001_11");
    expect(await instagramMedia(CFG, "17841400000000001", "PAGE", fetcher)).toEqual([]);
    expect(calls[1].url.pathname).toBe("/v26.0/17841400000000001/media");
    await expect(pagePosts(CFG, "../me", "PAGE", fetcher)).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("errors", () => {
  it("maps Meta's codes to what Connect does", () => {
    expect(metaErrorCode(400, { error: { code: 190 } })).toBe("token_invalid");
    expect(metaErrorCode(400, { error: { code: 4 } })).toBe("rate_limited");
    expect(metaErrorCode(400, { error: { code: 80001 } })).toBe("rate_limited");
    expect(metaErrorCode(403, { error: { code: 10 } })).toBe("permission");
    expect(metaErrorCode(400, { error: { code: 200 } })).toBe("permission");
    expect(metaErrorCode(400, { error: { code: 100, error_subcode: 33 } })).toBe("not_found");
    expect(metaErrorCode(500, null)).toBe("unavailable");
  });

  it("a 200 with an error body is still an error; a network failure is unavailable", async () => {
    const { fetcher } = fake([{ body: { error: { code: 190 } } }]);
    await expect(listPages(CFG, "U", fetcher)).rejects.toMatchObject({ code: "token_invalid" });
    const broken = vi.fn(async () => { throw new Error("socket"); });
    await expect(listPages(CFG, "U", broken)).rejects.toMatchObject({ code: "unavailable" });
  });
});

describe("parseSignedRequest", () => {
  const sign = (payload: object, secret = CFG.appSecret) => {
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    return `${createHmac("sha256", secret).update(body).digest("base64url")}.${body}`;
  };
  it("returns the user id only for Meta's own signature", () => {
    expect(parseSignedRequest(sign({ algorithm: "HMAC-SHA256", user_id: "10200300", issued_at: 1 }), CFG.appSecret)).toEqual({ userId: "10200300" });
    expect(parseSignedRequest(sign({ algorithm: "HMAC-SHA256", user_id: "10200300" }, "another-secret-123456"), CFG.appSecret)).toBeNull();
    expect(parseSignedRequest(sign({ algorithm: "none", user_id: "1" }), CFG.appSecret)).toBeNull();
    expect(parseSignedRequest(sign({ algorithm: "HMAC-SHA256", user_id: "1 OR 1=1" }), CFG.appSecret)).toBeNull();
    for (const bad of [undefined, "", "abc", "a.b.c", 42]) expect(parseSignedRequest(bad, CFG.appSecret)).toBeNull();
  });
});

it("talks only to graph.facebook.com", () => {
  expect(GRAPH_BASE).toBe("https://graph.facebook.com/v26.0");
});

it("never keeps half an emoji where a long post is cut (the database refuses it, and every other post with it)", async () => {
  const { fetcher } = fake([{ body: { data: [{ id: "1_2", message: "a".repeat(MAX_BODY - 1) + "🙏 more", permalink_url: "https://www.facebook.com/1/posts/2", created_time: "2026-12-20T08:00:00+0000" }] } }]);
  const [got] = await pagePosts(CFG, "1", "PAGE", fetcher);
  expect(got.body).toBe("a".repeat(MAX_BODY - 1));
  expect(got.title).toMatch(/^a+$/);
});

it("still reads the posts when Meta cannot answer for their pictures and videos, and asks only once more", async () => {
  const one = { id: "1_2", message: "Good morning", permalink_url: "https://www.facebook.com/1/posts/2", created_time: "2026-12-20T08:00:00+0000" };
  const { fetcher, calls } = fake([{ status: 400, body: { error: { code: 100 } } }, { body: { data: [one] } }]);
  expect((await pagePosts(CFG, "1", "PAGE", fetcher)).map((i) => i.title)).toEqual(["Good morning"]);
  expect(calls[0].url.searchParams.get("fields")).toContain("subattachments");
  expect(calls[1].url.searchParams.get("fields")).not.toContain("subattachments");
  const ended = fake([{ status: 400, body: { error: { code: 190 } } }]);
  await expect(pagePosts(CFG, "1", "PAGE", ended.fetcher)).rejects.toMatchObject({ code: "token_invalid" });
  expect(ended.calls).toHaveLength(1);
});
