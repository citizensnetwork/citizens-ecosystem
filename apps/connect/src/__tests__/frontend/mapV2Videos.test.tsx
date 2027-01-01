/**
 * Connected accounts on the public listing (migrations 209, 210): the rows, the Socials tab, and the "Live now" pill
 * (`src/frontend/app/map-v2-sheet.tsx`, `MapV2Sheet.videos`; the card itself is `map-v2-card.tsx`).
 *
 * What this pins down: only items with a safe link are shown; a video opens on YouTube in a new tab and never mounts a
 * player; its thumbnail is fetched with NO referrer (the founder allowed YouTube's image host on that condition); and
 * because the channel is read once a day, "live" is believed only for a few hours after the stream started.
 */
import React from "react";
import { describe, it, expect, beforeAll, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserJs } from "./support/browserJs";

type V = { in_explore?: boolean; id: string; kind: string; title: string; url: string; thumbnail: string | null; published_at: string | null; starts_at: string | null };
type Videos = {
  youTubeOf: (social: unknown) => { title: string; url: string; items: V[] } | null;
  isLiveNow: (v: V, now: number) => boolean;
  accountOf: (social: unknown, platform: string) => { platform: string; title: string; url: string; verified: boolean; items: V[] } | null;
  socialsOf: (social: unknown) => { platform: string; verified: boolean }[];
  exploreItems: (acc: { items: V[] } | null) => V[];
  chosenItems: (acc: { items: V[] } | null) => V[];
  card: (v: V, now: number, prefix: string, source?: string) => React.ReactElement;
  LIVE_FRESH_MS: number;
};
let videos: Videos;

function load(file: string) {
  const src = readFileSync(join(process.cwd(), "src/frontend/app", file), "utf8");
  new Function("window", "React", "document", browserJs(src))(window, React, document);
}

beforeAll(() => {
  const w = window as unknown as Record<string, unknown>;
  w.Icon = function Icon({ name }: { name: string }) {
    return React.createElement("svg", { "data-icon": name });
  };
  w.UI = { safeUrl: (u: unknown) => (/^https:\/\//i.test(String(u || "").trim()) ? String(u).trim() : "") };
  load("data.tsx");
  load("map-v2-strings.tsx");
  load("map-v2-time.tsx");
  load("map-v2-card.tsx");
  load("map-v2-sheet.tsx");
  videos = (window as unknown as { MapV2Sheet: { videos: Videos } }).MapV2Sheet.videos;
});
afterEach(() => cleanup());

const NOW = Date.parse("2026-12-20T09:00:00Z");
const v = (over: Partial<V>): V => ({
  id: "aaaaaaaaaaa", kind: "video", title: "Sunday sermon", url: "https://www.youtube.com/watch?v=aaaaaaaaaaa",
  thumbnail: "https://i.ytimg.com/vi/aaaaaaaaaaa/mqdefault.jpg", published_at: "2026-12-19T09:00:00Z", starts_at: null, ...over,
});
const mount = (item: V) => render(videos.card(item, NOW, "t-")).container;
const mount2 = (item: V, source: string) => render(videos.card(item, NOW, "t-", source)).container;

describe("what the Explore pull-up shows of a connected account (migration 213)", () => {
  const items = ["a", "b", "c", "d"].map((id, i) => v({ id, in_explore: i === 1 ? false : i === 3 ? undefined : true }));

  it("leaves out the items the owner turned off, and keeps those with no choice (from before the migration)", () => {
    expect(videos.exploreItems({ items }).map((i) => i.id)).toEqual(["a", "c", "d"]);
  });

  it("shows at most eight, and nothing for no account", () => {
    const many = Array.from({ length: 12 }, (_, i) => v({ id: "i" + i }));
    expect(videos.exploreItems({ items: many })).toHaveLength(8);
    expect(videos.exploreItems(null)).toEqual([]);
  });

  it("the Socials tab uses the same choice with no cap of eight", () => {
    const many = Array.from({ length: 12 }, (_, i) => v({ id: "i" + i, in_explore: i !== 2 }));
    expect(videos.chosenItems({ items: many })).toHaveLength(11);
  });

  it("accountOf keeps the choice, so the Socials tab can still list everything", () => {
    const acc = videos.accountOf({ youtube: { title: "P", url: "https://www.youtube.com/@p", items: [v({ in_explore: false })] } }, "youtube")!;
    expect(acc.items).toHaveLength(1);
    expect(acc.items[0].in_explore).toBe(false);
    expect(videos.exploreItems(acc)).toEqual([]);
  });
});

describe("the connected channel on the listing", () => {
  it("keeps only items with a safe link, and nothing at all without a channel", () => {
    expect(videos.youTubeOf(null)).toBeNull();
    expect(videos.youTubeOf({ youtube: null })).toBeNull();
    const yt = videos.youTubeOf({
      youtube: { title: "Probe", url: "https://www.youtube.com/@probe", items: [v({}), v({ id: "b", url: "javascript:alert(1)" }), { id: 3 }, null] },
    })!;
    expect(yt.url).toBe("https://www.youtube.com/@probe");
    expect(yt.items.map((i) => i.id)).toEqual(["aaaaaaaaaaa"]);
  });

  it("a video opens on YouTube in a new tab, says when it was posted, and fetches its thumbnail with no referrer", () => {
    const c = mount(v({}));
    const a = c.querySelector("a[data-mv2='card2']")!;
    expect(a.getAttribute("href")).toBe("https://www.youtube.com/watch?v=aaaaaaaaaaa");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toBe("noopener noreferrer");
    expect(a.getAttribute("data-video")).toBe("video");
    expect(c.querySelector("img")!.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(c.querySelector("video, iframe")).toBeNull();
    expect(c.textContent).toContain("Yesterday");
    expect(c.textContent).toContain("YouTube");
  });

  it("an upcoming livestream says so and when it starts, and is never marked live", () => {
    const c = mount(v({ kind: "live_upcoming", published_at: null, starts_at: "2026-12-20T15:00:00Z" }));
    expect(c.textContent).toContain("Livestream");
    expect(c.textContent).toMatch(/Starts in 6/);
    expect(c.querySelector("[data-mv2='card-live']")).toBeNull();
  });

  it("is live only for a few hours after the stream started, then reads as a plain livestream", () => {
    const fresh = v({ kind: "live_now", starts_at: new Date(NOW - 3600_000).toISOString() });
    const stale = v({ kind: "live_now", starts_at: new Date(NOW - videos.LIVE_FRESH_MS - 1).toISOString() });
    expect(videos.isLiveNow(fresh, NOW)).toBe(true);
    expect(videos.isLiveNow(stale, NOW)).toBe(false);
    expect(videos.isLiveNow(v({ kind: "live_now", starts_at: null }), NOW)).toBe(false);
    expect(videos.isLiveNow(v({ kind: "live_now", starts_at: new Date(NOW + 60_000).toISOString() }), NOW)).toBe(false);
    expect(mount(fresh).querySelector("[data-mv2='card-live']")).not.toBeNull();
    cleanup();
    const old = mount(stale);
    expect(old.querySelector("[data-mv2='card-live']")).toBeNull();
    expect(old.textContent).toContain("Livestream");
  });

  it("a video with no thumbnail is still a card, with no picture", () => {
    const c = mount(v({ thumbnail: null }));
    expect(c.querySelector("img")).toBeNull();
    expect(c.textContent).toContain("Sunday sermon");
  });

  it("lists every connected account, YouTube first, and is Verified only when the server says so", () => {
    const social = {
      facebook: { title: "Probe Page", url: "https://www.facebook.com/probe", verified: true, items: [] },
      youtube: { title: "Probe", url: "https://www.youtube.com/@probe", verified: false, items: [v({})] },
      instagram: { title: "@probe", url: "javascript:alert(1)", verified: "yes", items: [] },
      tiktok: { title: "@probe", url: "https://www.tiktok.com/@probe", verified: true, items: [] },
      x: { title: "never shown", url: "https://x.com/probe", items: [] },
    };
    expect(videos.socialsOf(social).map((a) => [a.platform, a.verified])).toEqual([["youtube", false], ["instagram", false], ["facebook", true], ["tiktok", true]]);
    expect(videos.accountOf(social, "instagram")!.url).toBe("");
    expect(videos.socialsOf(null)).toEqual([]);
  });

  it("drops a post picture that is not a safe link, and keeps the post", () => {
    const fb = videos.accountOf({ facebook: { title: "P", url: "https://www.facebook.com/p", items: [{ ...v({}), id: "1_2", kind: "post", thumbnail: "javascript:x" }] } }, "facebook")!;
    expect(fb.items).toHaveLength(1);
    expect(fb.items[0].thumbnail).toBeNull();
  });

  it("a post opens on its platform, says when it was posted, and names the platform", () => {
    const c = mount2(v({ id: "1001_2", kind: "post", url: "https://www.facebook.com/1001/posts/2", thumbnail: "https://scontent.xx.fbcdn.net/a.jpg" }), "Facebook");
    const a = c.querySelector("a[data-mv2='card2']")!;
    expect(a.getAttribute("href")).toBe("https://www.facebook.com/1001/posts/2");
    expect(a.getAttribute("data-video")).toBe("post");
    expect(c.querySelector("img")!.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(c.textContent).toContain("Yesterday");
    expect(c.textContent).toContain("Facebook");
    expect(c.textContent).not.toContain("YouTube");
    expect(c.querySelector("[data-mv2='card-play']")).toBeNull();      // only what plays has the play disc
    expect(mount(v({})).querySelector("[data-mv2='card-play']")).not.toBeNull();
  });

  it("a TikTok video has no picture (TikTok's picture links expire), so it is a text card that still opens on TikTok", () => {
    const c = mount2(v({ id: "7300000000000000001", kind: "video", url: "https://www.tiktok.com/@probe/video/7300000000000000001", thumbnail: null }), "TikTok");
    const a = c.querySelector("a[data-mv2='card2']")!;
    expect(a.getAttribute("href")).toBe("https://www.tiktok.com/@probe/video/7300000000000000001");
    expect(c.querySelector("img")).toBeNull();
    expect(c.textContent).toContain("TikTok");
  });
});
