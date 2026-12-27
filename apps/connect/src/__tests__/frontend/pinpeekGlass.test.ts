import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (file: string) => readFileSync(join(process.cwd(), "src/frontend/assets", file), "utf8");
const css = read("map-v2.css");
const rule = (selector: string) => {
  const at = css.indexOf(`\n${selector} {`);
  expect(at, selector).toBeGreaterThan(-1);
  return css.slice(at, css.indexOf("\n}", at));
};

describe("the map behind a pin's cards and behind its listing", () => {
  it("softens under the cards (founder, 2026-12-16): the map stays in view around them", () => {
    expect(rule("[data-mv2='pinpeek']:not([data-raised])::before")).toMatch(/backdrop-filter:\s*blur\(var\(--map-feather-blur\)\)/);
  });

  it("never shows through an open listing: that is a sheet, as in Explore (founder, 2026-12-27)", () => {
    expect(css).not.toContain("[data-mv2='pinpeek'][data-raised]::before");
    expect(read("explore.css")).toMatch(/\[data-mv2='pinpeek'\]\[data-raised\]\{[^}]*background:var\(--ex-s0\)/);
  });
});
