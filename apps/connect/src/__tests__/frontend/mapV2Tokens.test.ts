/**
 * Map v2 token contrast (tracker P1-02, M5). The maths and the pair list live in
 * `scripts/map-v2/contrast.mjs` (it also writes docs/audit/contrast.md); this test
 * runs it, so a token edit that drops a pair under its threshold (text 4.5:1,
 * icons / rings / pin borders 3:1) fails here instead of in review. It also
 * enforces the "no raw hex or px outside the tokens" rule for component CSS.
 */
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const css = readFileSync(join(process.cwd(), "src/frontend/assets/map-v2.css"), "utf8");

/** Everything after the token blocks, comments removed. */
const components = (() => {
  const i = css.indexOf("/* ── 4. Components");
  return css.slice(i).replace(/\/\*[\s\S]*?\*\//g, "");
})();
const valuesOf = (prop: string) => [...components.matchAll(new RegExp(`(?<![\\w-])${prop}:\\s*([^;]+);`, "g"))].map((m) => m[1].trim());

describe("Map v2 visual consistency (tracker section 12.3)", () => {
  // The shared look (founder, 2026-11-26) adds Explore's section titles (--fs-4) and its one page title (--fs-display).
  it("three body type sizes, two title sizes and two weights only: every font-size and font-weight is a token", () => {
    for (const v of valuesOf("font-size")) expect(v).toMatch(/^(var\(--fs-([1234]|display)\)|inherit)$/);
    for (const v of valuesOf("font-weight")) expect(v).toMatch(/^var\(--fw-(regular|semibold)\)$/);
    expect(css).toMatch(/--fw-regular:\s*400;/);
    expect(css).toMatch(/--fw-semibold:\s*600;/);
  });

  // The shared look (founder, 2026-11-26) adds the card corner (24) and the inner corner (16).
  it("radii come from {8, 12, 16, 20, 24, 999}: every border-radius is a radius token", () => {
    const radii = [...css.matchAll(/--radius-(sm|md|lg|full):\s*(\d+)px;/g)].map((m) => Number(m[2])).sort((a, b) => a - b);
    expect(radii).toEqual([8, 12, 20, 999]);
    for (const v of valuesOf("border-radius")) {
      for (const part of v.split(/\s+/)) expect(part).toMatch(/^(var\(--(radius-(sm|md|lg|full|card|inner)|sheet-radius|reader-radius)\)|0)$/);
    }
    expect(css).toMatch(/--radius-card:\s*24px;/);
    expect(css).toMatch(/--radius-inner:\s*16px;/);
  });

  it("spacing comes from the 4-pt scale: 4, 8, 12, 16, 20, 24, 32, 48", () => {
    const sp = [...css.matchAll(/--space-\d:\s*(\d+)px;/g)].map((m) => Number(m[1]));
    expect(sp).toEqual([4, 8, 12, 16, 20, 24, 32, 48]);
    // padding, margin and gap in components read tokens (or 0)
    // max() is a token-or-safe-area padding (the news reader). It carries no raw length of its own.
    const strip = (v: string) => v.replace(/max\([^;]*\)|var\(--[a-z0-9-]+\)|calc\([^;]*\)|env\([^)]*\)|\b0\b|auto/g, "").trim();
    for (const prop of ["padding", "margin", "gap", "padding-top", "padding-bottom", "margin-top", "margin-bottom"]) {
      for (const v of valuesOf(prop)) expect(strip(v), `${prop}: ${v}`).toBe("");
    }
  });

  it("one accent: gold is only ever read through the accent tokens, and no new gold exists", () => {
    // The crown gold (the fill, and the dark look's ink) and its dark ink: the founder's 2026-10-31 decision. Nothing else.
    expect(components).not.toMatch(/#f2bd22|#836100|#c9a84c|#d4af37|#8b6914|#e8d48b/i);
    const gold = (css.match(/#f2bd22|#836100|#c9a84c|#d4af37|#8b6914|#e8d48b/gi) || []).map((x) => x.toLowerCase());
    expect(new Set(gold)).toEqual(new Set(["#f2bd22", "#836100"]));
    // the retired golds are gone from the token blocks too
    expect(css).not.toMatch(/#c9a84c|#d4af37|#8b6914|#e8d48b|201, 168, 76/i);
  });
});

describe("Map v2 tokens", () => {
  it("every contrast pair meets its threshold in the light and the dark set", () => {
    // Exits non-zero (so execFileSync throws) when any pair is below its threshold.
    const out = execFileSync(process.execPath, [join(process.cwd(), "scripts/map-v2/contrast.mjs")], { encoding: "utf8" });
    expect(out).toContain("| Pair | Needs | Light | Dark |");
    expect(out).not.toContain("**FAIL**");
  });

  it("defines a dark set under [data-theme='dark'] and a light set on :root", () => {
    expect(css).toMatch(/:root\s*\{/);
    expect(css).toMatch(/\[data-theme='dark'\]\s*\{/);
    for (const role of ["--surface-0", "--surface-1", "--surface-2", "--text-1", "--text-2", "--accent", "--accent-contrast", "--ok", "--closed", "--error", "--pin-border", "--scrim"]) {
      expect(css.match(new RegExp(`${role}:`, "g"))?.length, role).toBeGreaterThanOrEqual(2);
    }
  });

  it("the nav's icons are the logo's gold in both looks; the screen you are on has a bordered pill round it", () => {
    expect(css.match(/--nav-ico:/g)).toHaveLength(1); // one value: the dark look does not change it
    expect(css).toContain("--nav-ico: var(--accent);");
    expect(css).not.toContain("--nav-ico-on");
    for (const token of ["--nav-pill:", "--nav-pill-line:"]) expect(css.match(new RegExp(token, "g")), token).toHaveLength(2); // light and dark
    expect(css).toContain("--nav-pill: transparent;"); // no fill on cream: the border alone says where you are
    const pill = css.slice(css.indexOf("[data-mv2='explore-nav'][aria-current='page']::before {")).split("}")[0];
    expect(pill).toContain("width: min(var(--nav-pill-w), var(--nav-pill-most));");
    expect(pill).toContain("border: 1px solid var(--nav-pill-line);");
    expect(pill).toContain("border-radius: var(--radius-full);");
    expect(pill).toContain("background: var(--nav-pill);");
    expect(pill).toContain("pointer-events: none;");
  });

  it("a phone's nav stands at one height on every screen: the map's (founder, 2026-12-24)", () => {
    expect(css.match(/--nav-lift:/g)).toHaveLength(1);
    const phone = css.slice(css.indexOf("@media (max-width: 47.9375rem) {\n  [data-mv2='explore-dock']"));
    const lifted = "transform: translate(-50%, calc(var(--nav-lift) * -1));";
    const rule = (sel: string) => phone.slice(phone.indexOf(`  ${sel} {`)).split("}")[0];
    expect(rule("[data-mv2='explore-dock']")).toContain(lifted);                             // every screen, the map included
    expect(css).not.toMatch(/\[data-mv2='explore-dock'\]\[data-ride\](\[data-rest\])? \{[^}]*transform/);   // which moves it nowhere else
    const shell = readFileSync(join(process.cwd(), "src/frontend/assets/connect-shell.css"), "utf8");
    expect(shell).toMatch(/--phone-dock-clear:calc\(var\(--xp-dock-h\) \+ var\(--nav-lift\)/);   // and the end of a page clears it there
  });

  it("the nav's band runs past the foot of the screen, so no line of the page shows under it (founder, 2026-12-24)", () => {
    expect(css).toContain("--nav-over: var(--space-2);");
    const past = "bottom: calc((var(--safe-bottom) + var(--space-1) + var(--nav-lift) + var(--nav-over)) * -1);";
    for (const sel of ["[data-mv2='explore-dock']:not([data-ride])::before", "[data-mv2='explore-dock'][data-ride][data-rest]::before"])
      expect(css.slice(css.indexOf(`  ${sel} {`)).split("}")[0], sel).toContain(past);   // every screen off the map, and the map
  });

  it("component rules (everything after the token blocks) use no raw hex or px values", () => {
    // Components start after the reduced-motion block's closing brace (section 4).
    const marker = "/* ── 4. Components";
    const idx = css.indexOf(marker);
    expect(idx).toBeGreaterThan(0);
    const components = css.slice(idx).replace(/\/\*[\s\S]*?\*\//g, "");
    expect(components).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    // 0 and 1px are allowed; anything else in px must come from a token.
    const px = [...components.matchAll(/(?<![\w.-])(\d+(?:\.\d+)?)px\b/g)].map((m) => m[1]).filter((n) => n !== "0" && n !== "1");
    expect(px).toEqual([]);
  });
});
