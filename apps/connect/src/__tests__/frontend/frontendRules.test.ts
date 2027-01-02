/**
 * The rules that keep the browser app in one piece (docs/FRONTEND_RULES.md): every screen is a typed file, every global is
 * declared with its real type, and a colour or a text size is written down once.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), "utf8");
const APP = "src/frontend/app";
const files = readdirSync(join(root, APP)).sort();
const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const RAW_COLOUR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|hsl)a?\(\s*\d/;

describe("every screen is a typed file", () => {
  it("holds .tsx files only", () => {
    expect(files.filter((f) => !f.endsWith(".tsx"))).toEqual([]);
  });

  it("is loaded: each file stands once in the build's order and once in index.html, in the same order", () => {
    const build = read("scripts/build-frontend.js");
    const list = (name: string) => [...build.slice(build.indexOf(`${name}: [`), build.indexOf("]", build.indexOf(`${name}: [`))).matchAll(/'([\w-]+\.tsx)'/g)].map((m) => m[1]);
    const first = list("appFileOrder");
    const later = [...list("laterFiles"), ...list("do"), ...list("find"), ...list("social"), ...list("series")];
    expect([...first, ...later].sort()).toEqual(files);
    const page = [...read("src/frontend/index.html").matchAll(/src="app\/([\w-]+\.tsx)/g)].map((m) => m[1]);
    expect([...page].sort()).toEqual(files);
    expect(page.filter((f) => first.includes(f))).toEqual(first);
  });

  it("switches the type checker off nowhere", () => {
    expect(files.filter((f) => /@ts-(?:nocheck|ignore)/.test(read(`${APP}/${f}`)))).toEqual([]);
  });
});

describe("every global is declared with its real type (globals.d.ts)", () => {
  const declared = new Map([...read("src/frontend/globals.d.ts").matchAll(/^ {4}(\w+): typeof import\('\.\/app\/([\w-]+)'\)\.(\w+);$/gm)].map((m) => [m[1], `${m[2]}.tsx ${m[3]}`]));
  const set = new Map<string, string>();
  for (const f of files) for (const m of read(`${APP}/${f}`).matchAll(/^window\.(\w+) = (\w+);/gm)) set.set(m[1], `${f} ${m[2]}`);

  it("lists what the files put on window, no more and no less, each from its own file", () => {
    expect(set.size).toBeGreaterThan(90);
    expect(Object.fromEntries([...set].sort())).toEqual(Object.fromEntries([...declared].sort()));
  });

  it("never puts something on window that has no name of its own to take a type from", () => {
    const loose = files.flatMap((f) => [...read(`${APP}/${f}`).matchAll(/^window\.(\w+) = (?!\w+;)/gm)].map((m) => `${f} ${m[1]}`));
    expect(loose).toEqual([]);
  });
});

describe("a colour, a text size and a corner are written down once", () => {
  const sheets = ["connect-shell.css", "map-v2.css", "explore.css", "create.css", "series.css"];

  it.each(sheets)("%s names a colour, and writes one only where it gives it its name", (sheet) => {
    const css = withoutComments(read(`src/frontend/assets/${sheet}`)).replace(/url\([^)]*\)/g, "");
    const loose = css.replace(/--[\w-]+\s*:[^;}]*/g, "").split("\n").filter((line) => RAW_COLOUR.test(line)).map((l) => l.trim().slice(0, 120));
    expect(loose).toEqual([]);
  });

  it.each(["connect-shell.css", "explore.css", "create.css", "series.css"])("%s gives nothing its name: its colours come from map-v2.css", (sheet) => {
    expect(withoutComments(read(`src/frontend/assets/${sheet}`))).not.toMatch(RAW_COLOUR);
  });

  it.each(sheets)("%s uses the shared text sizes", (sheet) => {
    const css = withoutComments(read(`src/frontend/assets/${sheet}`));
    expect([...css.matchAll(/font-size:\s*[\d.]+px/g)].map((m) => m[0])).toEqual([]);
  });

  it("every token a sheet uses exists", () => {
    const all = ["base.css", "map-v2.css", "connect-shell.css", "explore.css", "create.css", "series.css", "report.css", "listing-claim.css"].map((f) => withoutComments(read(`src/frontend/assets/${f}`))).join("\n");
    const code = files.map((f) => read(`${APP}/${f}`)).join("\n");
    const known = new Set([...all.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]).concat([...code.matchAll(/'(--[\w-]+)'/g)].map((m) => m[1])));
    const missing = [...new Set([...all.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1]).filter((t) => !known.has(t)))];
    expect(missing).toEqual([]);
  });

  // A colour in a screen's own code has to be a number there: Google's logo, a canvas, a QR code, or a colour the code mixes.
  const MAY: Record<string, number> = { "auth.tsx": 4, "connect-chrome.tsx": 6, "connect-explore.tsx": 1, "connect-previews.tsx": 1, "entity-card.tsx": 7, "map-v2-pins.tsx": 2, "map-v2-qr.tsx": 4, "map-v2-sheet.tsx": 1, "map.tsx": 2 };
  it("a screen takes its colours from the tokens too", () => {
    const over = files.filter((f) => f !== "data.tsx").flatMap((f) => {
      const n = (read(`${APP}/${f}`).match(/'#[0-9a-fA-F]{3,8}'/g) || []).length;
      return n > (MAY[f] || 0) ? [`${f}: ${n}, at most ${MAY[f] || 0}`] : [];
    });
    expect(over).toEqual([]);
  });

  it("the six groups have one colour each, the same in the code and in the tokens", () => {
    const css = read("src/frontend/assets/map-v2.css");
    const groups = [...read(`${APP}/connect-chrome.tsx`).matchAll(/\{ id: '(\w+)', name: '[^']+', hex: '(#[0-9a-f]{6})' \}/g)];
    expect(groups.length).toBe(6);
    for (const [, id, hex] of groups) expect(css).toContain(`--grp-${id}: ${hex};`);
  });
});
