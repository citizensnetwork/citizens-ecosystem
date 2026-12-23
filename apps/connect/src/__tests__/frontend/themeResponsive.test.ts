/**
 * No screen may ignore the light and dark look (founder, 2026-12-23: "find all sections that are not theme responsive").
 * Until then the Tailwind config held fixed light colours, so about thirty screens stayed white and cream in the dark
 * look. Every colour class now reads a token from map-v2.css, light and dark. What this pins down: the config's second
 * value is the light token itself, each token has a dark value, and no screen writes a raw colour again.
 * The browser half, every screen opened in both looks, is e2e/theme-responsive.spec.ts.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");
const css = read("src/frontend/assets/map-v2.css");
const base = read("src/frontend/assets/base.css");
const config = read("tailwind.config.cjs");
const block = (open: RegExp) => open.exec(css)![1];
const light = block(/:root\s*\{([\s\S]*?)\n\}/);
const dark = block(/\[data-theme='dark'\]\s*\{([\s\S]*?)\n\}/);
const valueOf = (from: string, name: string) => new RegExp(`${name}:\\s*([^;]+);`).exec(from)?.[1].trim().toLowerCase();

/** Files whose raw colours are data or drawings, the same in both looks: category colours, brand marks, map pins, a canvas. */
const DRAWN = new Set([
  "data.jsx",
  "icons.jsx",
  "map.jsx",
  "connect-chrome.jsx",
  "connect-explore.jsx",
  "connect-me.jsx",
  "connect-previews.jsx",
  "entity-card.jsx",
  "tweaks-panel.jsx",
  "auth.jsx", // the Google mark
]);
const screens = readdirSync(join(process.cwd(), "src/frontend/app"))
  .filter((f) => f.endsWith(".jsx") && !f.startsWith("map-v2"))
  .map((f) => ({
    f,
    lines: read(`src/frontend/app/${f}`)
      .split("\n")
      .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)),
  }));

describe("every colour follows the theme", () => {
  const tokens = [...config.matchAll(/token\("(--[a-z0-9-]+)", "([^"]+)"\)/g)].map((m) => ({
    name: m[1],
    fallback: m[2],
  }));

  it("the Tailwind config names tokens only, and its second value is the light token itself", () => {
    expect(tokens.length).toBeGreaterThan(20);
    const colours = /colors: \{([\s\S]*?)\n {6}\}/
      .exec(config)![1]
      .split("\n")
      .filter((l) => l.includes(":"));
    for (const l of colours) expect(l, l).toContain("token(");
    for (const { name, fallback } of tokens) expect(valueOf(light, name), name).toBe(fallback.toLowerCase());
  });

  it("each of those tokens has its own dark value, or is the one gold and its label", () => {
    for (const { name } of tokens) expect(valueOf(dark, name), name).toBeTruthy();
  });

  it("no screen writes a raw colour in a class", () => {
    const raw =
      /(?:^|[\s'"`:])(?:bg|text|border|from|via|to|ring|fill|stroke|accent|outline|divide)-(?:\[(?:#|rgb)[^\]]*\]|(?:red|green|amber|blue|gray|yellow|orange|emerald|slate|stone|neutral|purple|rose|sky|indigo|teal)-\d+|white\b|black\b)/;
    const bad: string[] = [];
    for (const { f, lines } of screens) {
      if (DRAWN.has(f)) continue;
      for (const l of lines) {
        const m = raw.exec(l);
        // white on a dark veil over a photo, and white words the gold rule turns near-black (base.css), are meant
        if (m && !/bg-black(?:\/| )|from-black\/|gold-gradient|bg-gold/.test(l)) bad.push(`${f}: ${m[0].trim()} in ${l.trim().slice(0, 90)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("no screen writes a raw colour in an inline style", () => {
    const bad = screens
      .filter(({ f }) => !DRAWN.has(f))
      .flatMap(({ f, lines }) =>
        lines
          .filter((l) => /(?:color|background|fill|stroke|border\w*|ring|bg):\s*[`'"][^`'"]*(?:#[0-9a-fA-F]{3,8}\b|rgba?\()/.test(l) && !/var\(--[a-z-]+, #/.test(l))
          .map((l) => `${f}: ${l.trim().slice(0, 110)}`),
      );
    expect(bad).toEqual([]);
  });

  it("the boot screen and the sign-in screen have a dark look, the same by choice and by the phone's setting", () => {
    const chosen = /\[data-theme='dark'\] \{([^}]*)\}/.exec(base)![1].replace(/\s+/g, " ").trim();
    const phone = /prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme\]\) \{([^}]*)\}/.exec(base)![1].replace(/\s+/g, " ").trim();
    expect(chosen).toContain("--boot-wash");
    expect(phone).toBe(chosen);
    expect(read("scripts/frontend-styles.js")).toMatch(/\.cc-boot\{[^}]*background:var\(--boot-wash\)/);
    expect(read("src/frontend/viewport.js")).toContain("citizens-theme"); // the choice is worn before React starts
  });
});
