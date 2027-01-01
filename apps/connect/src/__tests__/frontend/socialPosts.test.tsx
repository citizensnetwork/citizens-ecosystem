/**
 * A connected account's posts and videos in Connect's own form (founder, 2027-01-01): the card in a sideways row
 * (`src/frontend/app/social-posts.tsx`) and the one that is open (`src/frontend/app/social-view.tsx`).
 *
 * What this pins down: only what plays has the play disc; a plain press opens it here and any other press follows the link to
 * the original; no player exists before a press, and never more than one; and a player's address is built only from a link
 * that is really that platform's.
 */
import React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { browserJs } from "./support/browserJs";
import { appStub, loadExplore, setApp, w } from "./support/exploreScreens";
import * as ReactDOM from "react-dom";

type Item = { id: string; kind: string; title: string; url: string; thumbnail: string | null; published_at: string | null; text?: string; pictures?: string[]; video?: string };
type Player = { how: string; src: string } | null;
type Posts = {
  Card: React.ComponentType<Record<string, unknown>>; Host: React.ComponentType; open: (s: { items: unknown[]; at: number }) => void;
  wordsOf: (v: Item) => { head: string; words: string }; playerOf: (v: Item, platform: string, unfit?: boolean) => Player; shapeOf: (v: Item, platform: string) => number;
};
const NOW = Date.parse("2026-12-20T09:00:00Z");
const PIC = "https://scontent.xx.fbcdn.net/a.jpg";
const post = (over: Partial<Item> = {}): Item => ({ id: "1_2", kind: "post", title: "Daily Thought", url: "https://www.facebook.com/1/posts/2", thumbnail: PIC, published_at: "2026-12-19T06:00:00Z", ...over });
const video = (over: Partial<Item> = {}): Item => ({ id: "aaaaaaaaaaa", kind: "video", title: "Sunday sermon", url: "https://www.youtube.com/watch?v=aaaaaaaaaaa", thumbnail: "https://i.ytimg.com/vi/aaaaaaaaaaa/hq.jpg", published_at: "2026-12-19T06:00:00Z", ...over });
let S: Posts;

beforeAll(() => {
  loadExplore();
  new Function("window", "React", "ReactDOM", "document", browserJs(readFileSync(join(process.cwd(), "src/frontend/app/social-view.tsx"), "utf8")))(window, React, ReactDOM, document);
  S = w.SocialPosts as Posts;
});
beforeEach(() => setApp(appStub()));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("what a post says", () => {
  it("a short first line with more under it is its heading; anything else is all words", () => {
    expect(S.wordsOf(post({ text: "Daily Thought\n\nBe still.\nAnd know." }))).toEqual({ head: "Daily Thought", words: "Be still.\nAnd know." });
    const long = "A first line that is far too long to be anybody's heading";
    expect(S.wordsOf(post({ text: long + "\nmore" }))).toEqual({ head: "", words: long + "\nmore" });
    expect(S.wordsOf(post({ title: "Only its first line" }))).toEqual({ head: "", words: "Only its first line" });      // kept before migration 239
  });
});

describe("what plays a video", () => {
  const src = (v: Item, platform: string, unfit?: boolean) => S.playerOf(v, platform, unfit)?.src ?? null;
  it("is the platform's own player, from a link that is really that platform's", () => {
    for (const url of ["https://www.youtube.com/watch?v=aaaaaaaaaaa", "https://www.youtube.com/watch?list=x&v=aaaaaaaaaaa", "https://www.youtube.com/shorts/aaaaaaaaaaa", "https://youtube.com/live/aaaaaaaaaaa?x=1"]) expect(src(video({ url }), "youtube")).toBe("https://www.youtube-nocookie.com/embed/aaaaaaaaaaa?autoplay=1&playsinline=1&rel=0");
    expect(src(video({ url: "https://www.instagram.com/reel/Cabc_-1/" }), "instagram")).toBe("https://www.instagram.com/reel/Cabc_-1/embed/");
    expect(src(video({ url: "https://www.facebook.com/reel/123/?a=1&b=2" }), "facebook")).toBe("https://www.facebook.com/plugins/video.php?show_text=false&href=https%3A%2F%2Fwww.facebook.com%2Freel%2F123%2F%3Fa%3D1%26b%3D2");
    expect(src(video({ url: "https://www.tiktok.com/@a.b/video/7300000000000000001" }), "tiktok")).toBe("https://www.tiktok.com/player/v1/7300000000000000001?autoplay=1&rel=0");
  });
  it("is nothing for any other address, and nothing for a post", () => {
    for (const url of ["https://youtube.com.elsewhere.example/watch?v=aaaaaaaaaaa", "https://elsewhere.example/?https://www.youtube.com/watch?v=aaaaaaaaaaa", "https://www.youtube.com/@channel", "https://www.youtube.com/watch?v=aaaaaaaaaaa%22onload"]) expect(src(video({ url }), "youtube")).toBeNull();
    expect(src(video({ url: "https://elsewhere.example/facebook.com/" }), "facebook")).toBeNull();
    expect(src(video(), "x")).toBeNull();
    expect(src(post(), "facebook")).toBeNull();
  });
  it("is the video's own file where there is one, and the platform's player once that file did not play", () => {
    const v = video({ url: "https://www.facebook.com/reel/123/", video: "https://video.xx.fbcdn.net/v.mp4" });
    expect(S.playerOf(v, "facebook")).toEqual({ how: "file", src: "https://video.xx.fbcdn.net/v.mp4" });
    expect(S.playerOf(v, "facebook", true)?.how).toBe("frame");
    expect(S.playerOf({ ...v, video: "javascript:alert(1)" }, "facebook")?.how).toBe("frame");
  });
});

describe("the card", () => {
  const card = (item: Item, platform: string, onOpen?: () => void) => render(React.createElement(S.Card, { item, platform, now: NOW, prefix: "c-", source: "Facebook", onOpen })).container.querySelector<HTMLAnchorElement>("a.so-card")!;
  it("links to the original, and a plain press opens it here instead", () => {
    const open = vi.fn();
    const a = card(post(), "facebook", open);
    expect(a.href).toBe("https://www.facebook.com/1/posts/2");
    expect(a.getAttribute("aria-haspopup")).toBe("dialog");
    expect(fireEvent.click(a)).toBe(false);
    expect(open).toHaveBeenCalledTimes(1);
    expect(fireEvent.click(a, { ctrlKey: true })).toBe(true);      // a new tab, as the link says
    expect(open).toHaveBeenCalledTimes(1);
  });
  it("has the play disc only on what plays, and no player of any kind", () => {
    expect(card(post(), "facebook").querySelector(".so-play")).toBeNull();
    cleanup();
    const a = card(video(), "youtube");
    expect(a.querySelector(".so-play")).not.toBeNull();
    expect(a.querySelector("video, iframe")).toBeNull();
  });
  it("keeps its picture's own shape, and becomes its words when the picture doesn't come", () => {
    const a = card(post({ text: "Daily Thought\nBe still." }), "facebook");
    const img = a.querySelector("img")!;
    Object.defineProperties(img, { naturalWidth: { value: 1000 }, naturalHeight: { value: 800 } });
    fireEvent.load(img);
    expect(a.style.getPropertyValue("--so-r")).toBe("1.25");
    expect(a.querySelector(".so-words")).toBeNull();
    fireEvent.error(img);
    expect(a.querySelector("img")).toBeNull();
    expect(a.querySelector(".so-words")!.textContent).toBe("Be still.");
    expect(a.textContent).toContain("Daily Thought");
  });
  it("is named by what it says and when it was posted", () => {
    card(post({ thumbnail: null, title: "Words alone" }), "facebook");
    expect(screen.getByRole("link", { name: /Words alone.*Yesterday.*Facebook/ })).toBeTruthy();
  });
});

describe("the one that is open", () => {
  const entry = (v: Item, platform: string) => ({ ...v, owner: "hillside", platform });
  const start = async (items: unknown[], at = 0) => { render(React.createElement(S.Host)); await act(async () => { S.open({ items, at }); }); return screen.getByRole("dialog"); };
  const box = () => document.querySelector(".so")!;

  it("a post: its whole picture, its heading, all its words, and the way to the original", async () => {
    const d = await start([entry(post({ text: "Daily Thought\n\nBe still.\nAnd know." }), "facebook")]);
    expect(box().getAttribute("data-look")).toBe("post");
    expect(d.querySelector(".so-shots img")!.getAttribute("src")).toBe(PIC);
    expect(d.querySelector(".so-head")!.textContent).toBe("Daily Thought");
    expect(d.querySelector(".so-text")!.textContent).toBe("Be still.\nAnd know.");
    expect(within(d).getByRole("link", { name: "See on Facebook" }).getAttribute("href")).toBe("https://www.facebook.com/1/posts/2");
    expect(d.querySelector("video, iframe, .so-play")).toBeNull();
  });

  it("several pictures go sideways; words alone stand large", async () => {
    await start([entry(post({ pictures: [PIC, PIC + "?2", PIC + "?3"] }), "facebook"), entry(post({ id: "3", thumbnail: null, title: "Be still" }), "facebook")]);
    expect(screen.getByRole("group", { name: "3 pictures" }).querySelectorAll("img")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "The next one" }));
    expect(box().getAttribute("data-look")).toBe("words");
    expect(document.querySelector(".so-text")!.getAttribute("data-size")).toBe("large");
    expect((screen.getByRole("button", { name: "The next one" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("a video plays here: one player, told which site it is on, and a new one for the next", async () => {
    const d = await start([entry(video(), "youtube"), entry(video({ id: "bbbbbbbbbbb", title: "Carols", url: "https://www.youtube.com/watch?v=bbbbbbbbbbb" }), "youtube")]);
    expect(box().getAttribute("data-look")).toBe("wide");
    const frame = () => [...document.querySelectorAll("iframe")];
    expect(frame().map((f) => f.getAttribute("src"))).toEqual(["https://www.youtube-nocookie.com/embed/aaaaaaaaaaa?autoplay=1&playsinline=1&rel=0"]);
    expect(frame()[0].getAttribute("referrerpolicy")).toBe("strict-origin-when-cross-origin");
    fireEvent.click(within(d).getByRole("button", { name: "Carols" }));
    expect(frame().map((f) => f.title)).toEqual(["Carols"]);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(frame()).toHaveLength(0);
  });

  it("a file that does not play gives way to the platform's own player", async () => {
    const d = await start([entry(video({ url: "https://www.facebook.com/reel/123/", video: "https://video.xx.fbcdn.net/v.mp4" }), "facebook")]);
    expect(d.querySelector("iframe")).toBeNull();
    fireEvent.error(d.querySelector("video")!);
    expect(d.querySelector("video")).toBeNull();
    expect(d.querySelector("iframe")!.getAttribute("data-player")).toBe("facebook");
  });

  it("says so when only its platform can play it", async () => {
    const d = await start([entry(video({ url: "https://www.youtube.com/@channel" }), "youtube")]);
    expect(d.textContent).toContain("This one only plays on YouTube.");
    expect(d.querySelector("iframe")).toBeNull();
  });

  it("the arrows and a swipe go to the next one, and the close button closes it", async () => {
    await start([entry(post(), "facebook"), entry(post({ id: "3", title: "The second" }), "facebook")]);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(document.querySelector(".so-text")!.textContent).toBe("The second");
    const d = screen.getByRole("dialog");
    fireEvent.pointerDown(d.querySelector(".so-text")!, { clientX: 100, clientY: 100, pointerType: "touch" });
    fireEvent.pointerUp(d.querySelector(".so-text")!, { clientX: 200, clientY: 105, pointerType: "touch" });
    expect(document.querySelector(".so-text")!.textContent).toBe("Daily Thought");
    fireEvent.click(within(d).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
