/**
 * Connected accounts on the public listing (migration 209): the "Videos" row and tab, and the "Live now" pill
 * (`src/frontend/app/map-v2-sheet.jsx`, `MapV2Sheet.videos`; the card itself is `map-v2-card.jsx`).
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

type V = { id: string; kind: string; title: string; url: string; thumbnail: string | null; published_at: string | null; starts_at: string | null };
type Videos = {
  youTubeOf: (social: unknown) => { title: string; url: string; items: V[] } | null;
  isLiveNow: (v: V, now: number) => boolean;
  card: (v: V, now: number, prefix: string) => React.ReactElement;
  LIVE_FRESH_MS: number;
};
let videos: Videos;

function load(file: string) {
  const src = readFileSync(join(process.cwd(), "src/frontend/app", file), "utf8");
  new Function("window", "React", "document", src)(window, React, document);
}

beforeAll(() => {
  const w = window as unknown as Record<string, unknown>;
  w.Icon = function Icon({ name }: { name: string }) {
    return React.createElement("svg", { "data-icon": name });
  };
  w.UI = { safeUrl: (u: unknown) => (/^https:\/\//i.test(String(u || "").trim()) ? String(u).trim() : "") };
  load("data.jsx");
  load("map-v2-strings.jsx");
  load("map-v2-time.jsx");
  load("map-v2-card.jsx");
  load("map-v2-sheet.jsx");
  videos = (window as unknown as { MapV2Sheet: { videos: Videos } }).MapV2Sheet.videos;
});
afterEach(() => cleanup());

const NOW = Date.parse("2026-12-20T09:00:00Z");
const v = (over: Partial<V>): V => ({
  id: "aaaaaaaaaaa", kind: "video", title: "Sunday sermon", url: "https://www.youtube.com/watch?v=aaaaaaaaaaa",
  thumbnail: "https://i.ytimg.com/vi/aaaaaaaaaaa/mqdefault.jpg", published_at: "2026-12-19T09:00:00Z", starts_at: null, ...over,
});
const mount = (item: V) => render(videos.card(item, NOW, "t-")).container;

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
});
