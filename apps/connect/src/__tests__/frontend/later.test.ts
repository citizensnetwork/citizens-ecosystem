/** The screens a visitor never needs (`laterFiles`, app/later.tsx): in the build once, and in no visitor's first script. */
import { describe, it, expect, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadFrontend } from "./support/loadFrontend";

type Later = { load: (group?: string) => Promise<void> };
const build = readFileSync(join(process.cwd(), "scripts/build-frontend.js"), "utf8");
const list = (key: string) => [...new RegExp(`${key}: \\[([^\\]]*)\\]`).exec(build)![1].matchAll(/'([\w-]+\.tsx)'/g)].map((m) => m[1]);

afterEach(() => { document.head.innerHTML = ""; });
/** The styles of these screens come with the first script; nothing fetches them in a test, so it says when they are here. */
const sheet = (event = "load") => { const l = document.head.querySelector("link[data-later-sheet]"); l?.dispatchEvent(new Event(event)); return l?.getAttribute("href"); };

describe("the later script", () => {
  it("every file the page lists is in exactly one of the scripts", () => {
    const html = readFileSync(join(process.cwd(), "src/frontend/index.html"), "utf8");
    const page = [...html.matchAll(/src="app\/([\w-]+\.tsx)\?v=/g)].map((m) => m[1]);
    const built = [...list("appFileOrder"), ...list("laterFiles"), ...list("do"), ...list("find"), ...list("social"), ...list("series")];
    expect(new Set(built).size).toBe(built.length);
    expect([...built].sort()).toEqual([...page].sort());
  });
  it("is fetched once, and may be asked for again after a failure", async () => {
    const source = (loadFrontend("later.tsx", {}, document).CCLater as Later).load();          // run from source: only the styles to fetch
    expect(sheet()).toMatch(/^\/assets\/create\.css\?v=/);
    await expect(source).resolves.toBeUndefined();
    const L = loadFrontend("later.tsx", {}, document).CCLater as Later;
    document.head.innerHTML = '<script type="text/plain" data-later="app/later.0123456789.js"></script>';
    const scripts = () => [...document.head.querySelectorAll<HTMLScriptElement>("script[src]")];
    const first = L.load();
    expect(L.load()).toBe(first);
    expect(scripts().map((s) => s.getAttribute("src"))).toEqual(["app/later.0123456789.js"]);
    scripts()[0].dispatchEvent(new Event("error"));
    await expect(first).rejects.toThrow("later");
    expect(scripts()).toHaveLength(0);
    const second = L.load();
    sheet("error");                                           // a sheet that didn't come holds nothing up
    scripts()[0].dispatchEvent(new Event("load"));
    await expect(second).resolves.toBeUndefined();
  });
  it("runs nothing but an address the build wrote", async () => {
    const L = loadFrontend("later.tsx", {}, document).CCLater as Later;
    for (const wrong of ["https://elsewhere.example/app/later.0123456789.js", "app/later.js", "javascript:void 0"]) {
      document.head.innerHTML = `<script type="text/plain" data-later="${wrong}"></script>`;
      await expect(L.load()).rejects.toThrow("address");
      expect(document.head.querySelectorAll("script[src]")).toHaveLength(0);
    }
  });
  it("fetches Find it in the Kingdom from a script of its own", async () => {
    const L = loadFrontend("later.tsx", {}, document).CCLater as Later;
    document.head.innerHTML = '<script type="text/plain" data-later="app/later.0123456789.js" data-later-find="app/later-find.0123456789.js"></script>';
    const got = L.load("find");
    const scripts = [...document.head.querySelectorAll<HTMLScriptElement>("script[src]")];
    expect(scripts.map((s) => s.getAttribute("src"))).toEqual(["app/later-find.0123456789.js"]);
    scripts[0].dispatchEvent(new Event("load"));
    await expect(got).resolves.toBeUndefined();
  });
  it("fetches the courses, playlists and recordings with the sheet they are drawn with", async () => {
    const L = loadFrontend("later.tsx", {}, document).CCLater as Later;
    document.head.innerHTML = '<script type="text/plain" data-later="app/later.0123456789.js" data-later-series="app/later-series.0123456789.js"></script>';
    const got = L.load("series");
    const sheet = document.head.querySelector<HTMLLinkElement>('link[data-later-sheet="series"]')!;
    expect(sheet.getAttribute("href")).toMatch(/^\/?assets\/series\.css\?v=\d{8}[a-z]$/);
    const scripts = [...document.head.querySelectorAll<HTMLScriptElement>("script[src]")];
    expect(scripts.map((s) => s.getAttribute("src"))).toEqual(["app/later-series.0123456789.js"]);
    sheet.dispatchEvent(new Event("load"));
    scripts[0].dispatchEvent(new Event("load"));
    await expect(got).resolves.toBeUndefined();
  });
  it("fetches Do's pages from a script of their own", async () => {
    const L = loadFrontend("later.tsx", {}, document).CCLater as Later;
    document.head.innerHTML = '<script type="text/plain" data-later="app/later.0123456789.js" data-later-do="app/later-do.0123456789.js"></script>';
    const got = L.load("do");
    const scripts = [...document.head.querySelectorAll<HTMLScriptElement>("script[src]")];
    expect(scripts.map((s) => s.getAttribute("src"))).toEqual(["app/later-do.0123456789.js"]);
    scripts[0].dispatchEvent(new Event("load"));
    await expect(got).resolves.toBeUndefined();
  });
});
