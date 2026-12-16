import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const css = readFileSync(join(process.cwd(), "src/frontend/assets/map-v2.css"), "utf8");
const rule = (selector: string) => {
  const at = css.indexOf(`\n${selector} {`);
  expect(at, selector).toBeGreaterThan(-1);
  return css.slice(at, css.indexOf("\n}", at));
};

describe("the raised pin pull-up keeps its frosted glass (founder, 2026-12-16)", () => {
  it("draws its own scrim: a generated, positioned pseudo-element that blurs the map behind the scrolled details", () => {
    const raised = rule("[data-mv2='pinpeek'][data-raised]::before");
    expect(raised).toMatch(/content:\s*''/);
    expect(raised).toMatch(/position:\s*absolute/);
    expect(raised).toMatch(/backdrop-filter:\s*blur\(var\(--map-feather-blur\)\)/);
    expect(raised).toMatch(/--theme-base/);
  });

  it("uses the same blur token as the lowered peek and the Explore panel", () => {
    for (const sel of ["[data-mv2='pinpeek']:not([data-raised])::before", "[data-mv2='explore']::before"]) {
      expect(rule(sel)).toMatch(/backdrop-filter:\s*blur\(var\(--map-feather-blur\)\)/);
    }
  });
});
