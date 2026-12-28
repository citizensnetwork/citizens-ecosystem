/**
 * The clean map's half sheet (map-v2-sheet.tsx) and the listing a pin opens (explore-pin.tsx, explore-listing.tsx): the contracts that are cheaper to read in
 * the source. The behaviour is covered end to end in e2e/map-v2-listing-sheet.spec.ts and e2e/map-v2-sheet.spec.ts (real touch).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");
const sheet = read("src/frontend/app/map-v2-sheet.tsx");
const kit = read("src/frontend/app/explore-kit.tsx");
const listing = read("src/frontend/app/explore-listing.tsx");
const pin = read("src/frontend/app/explore-pin.tsx");
const look = read("src/frontend/assets/explore.css");
const home = read("src/frontend/app/home.tsx");
const css = read("src/frontend/assets/map-v2.css");

describe("the listing sheet and the pull-up", () => {
  it("lists the tabs Events, News, Gallery in that order, then Socials (connected accounts) and Today, each only with content", () => {
    const pushes = [...sheet.matchAll(/if \(([^)]*(?:\([^)]*\))?[^)]*)\) tabs\.push\(\{ id: '(\w+)'/g)].map((m) => m[2]);
    expect(pushes).toEqual(["events", "news", "gallery", "socials", "today"]);
    expect(sheet).toContain("if (socials.length) tabs.push");
    expect(sheet).toContain("if (posts.length) tabs.push");
    expect(sheet).toContain("if (images.length) tabs.push");
    expect(sheet).toContain("if (moments.length) tabs.push");
  });

  it("belongs to the clean map alone: Explore, a pin and an owner's name all open the pull-up", () => {
    expect(sheet).toContain("function MapV2Sheet({ id, type, onClose, onOccupy, nearby, onPick }");
    expect(sheet).not.toMatch(/\binline,|data-expanded/);
    expect(home).toContain("if (clean) { openSheet(id, t); return; }");
    expect(home).toContain("React.createElement(window.ExplorePin.Peek");
    // one body for a listing, in Explore's sheet and in the panel of a pin (founder, 2026-12-27)
    expect(pin).toContain("h(window.ExploreListing.Body,");
    expect(read("src/frontend/app/explore-sheets.tsx")).toContain("h(window.ExploreListing.Body,");
  });

  it("leaves a swipe that starts on a sideways row to the row, and ignores the mouse", () => {
    expect(sheet).toContain("const ROW_SEL = \"[data-mv2='hrow'] [data-layout='row']\";");
    expect(sheet).toMatch(/onSwipeDown = \(e\) => \{\s*if \(e\.pointerType === 'mouse'/);
    expect(sheet).toContain("if (e.target.closest && e.target.closest(ROW_SEL)) return;");
    // the sheet's own vertical drag gives way once a press on the tab block moves sideways first
    expect(sheet).toContain("if (d.sideways && Math.abs(dx) >= DRAG_START_PX && Math.abs(dx) > Math.abs(dy))");
  });

  it("measures the distance with Explore's words, from where the person is", () => {
    expect(pin).toContain("why: L.about(r, x.from, x.middle)");
    // from the person, or not said: the middle of the map was wherever it had been looking (founder, 2026-12-28)
    expect(pin).not.toMatch(/view\.centre/);
    expect(home).toContain("view: peek.view,");
  });

  it("slides a newly chosen panel in over the duration tokens only (so reduced motion shows it at once)", () => {
    expect(css).toMatch(/\[data-mv2='panel'\]\[data-enter='next'\] \{\s*animation: mv2-panel-next var\(--dur-base\)/);
    expect(css).toMatch(/\[data-mv2='panel'\]\[data-enter='prev'\] \{\s*animation: mv2-panel-prev var\(--dur-base\)/);
  });

  it("opens with its cover photo fading into the card, the same in a sheet and in the panel of a pin; without one, with its picture's soft colours", () => {
    expect(kit).toMatch(/const Splash = \(\{ photo \}[^)]*\) => \(photo \? h\('div', \{ className: 'ex-splash', 'aria-hidden': 'true' \}/);
    expect(listing).toContain("h(K.Hero, { ...top, of: r, words,");
    expect(pin).not.toMatch(/K\.(Splash|Top)\b/);                        // one top, wherever it opens
    expect(look).toMatch(/\.ex-hero-pic::after\{[^}]*linear-gradient\(transparent[^}]*var\(--ex-s0\) 98%\)/);
    expect(kit + listing).not.toMatch(/getImageData|getContext\(/);      // another site's photo could refuse to be read
    const splash = /\n\.ex-splash\{([^}]*)\}/.exec(look)![1];
    expect(splash).toContain("pointer-events:none");
    expect(splash).toContain("mask-image:linear-gradient(var(--cn-black) 20%,transparent)");
    // the raised panel has a sheet's corners and colour
    const corners = (sel: RegExp) => /border-radius:([^;}]*)/.exec(sel.exec(look)![1])![1];
    expect(corners(/\[data-mv2='pinpeek'\]\[data-raised\]\{([^}]*)\}/)).toBe(corners(/\n\.ex-sheet\{([^}]*)\}/));
    expect(look).toMatch(/\[data-mv2='pinpeek'\]\[data-raised\]\{[^}]*background:var\(--ex-s0\)/);
  });

  it("the buttons of a listing have the shape and the size of an event's own page (founder, 2026-12-27)", () => {
    const rule = (sheet: string, from: string) => sheet.slice(sheet.indexOf(from), sheet.indexOf("}", sheet.indexOf(from)));
    const tile = rule(look, ".ex .ex-tile{");
    const hero = rule(css, "[data-mv2='hero-tile'] {");
    for (const [what, value] of [["min-height", "var(--hero-tile-h)"], ["border-radius", "var(--radius-lg)"], ["font-size", "var(--fs-1)"], ["padding", "var(--space-1)"]]) {
      expect(tile).toContain(`${what}:${value}`);
      expect(hero).toContain(`${what}: ${value}`);
    }
  });

  it("keeps a pin's cards clear of the screen's foot and lets the chosen card read larger than its neighbours (2026-12-23)", () => {
    // 13 px (founder, 2026-12-23)
    expect(css).toMatch(/--pp-foot: 13px;/);
    expect(css).toMatch(/--pp-peek: calc\(var\(--hit\) \+ var\(--pp-ring\) \+ var\(--pp-card-h\) \+ var\(--pp-ring\) \+ var\(--pp-foot\) \+ var\(--safe-bottom\)\);/);
    // a pin's card is the size of the card in Explore's pull-up
    expect(look).toContain("width:var(--pp-card-w);height:var(--pp-card-h)");
    // the chosen card keeps its own size: its neighbours shrink, so nothing grows past the row's edge
    expect(css).toMatch(/\.ex-ncard:not\(\[aria-pressed='true'\]\) \{\s*transform: scale\(0\.94\);/);
    expect(css + look).not.toMatch(/ex-ncard\[aria-pressed='true'\] ?\{[^}]*scale\(1\.\d+\)/);
  });
});
