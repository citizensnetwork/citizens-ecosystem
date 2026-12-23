/**
 * Issue #210 part 2: the expanded listing sheet. The behaviour is covered end to end in
 * e2e/map-v2-listing-sheet.spec.ts (real touch); this file pins the contracts that are cheaper to read in the source:
 * the tab order, who opens the expanded sheet, the swipe rule, and the motion and token rules in the stylesheet.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");
const sheet = read("src/frontend/app/map-v2-sheet.jsx");
const home = read("src/frontend/app/home.jsx");
const css = read("src/frontend/assets/map-v2.css");

describe("the expanded listing sheet (#210)", () => {
  it("lists the tabs Events, News, Gallery in that order, then Socials (connected accounts) and Today, each only with content", () => {
    const pushes = [...sheet.matchAll(/if \(([^)]*(?:\([^)]*\))?[^)]*)\) tabs\.push\(\{ id: '(\w+)'/g)].map((m) => m[2]);
    expect(pushes).toEqual(["events", "news", "gallery", "socials", "today"]);
    expect(sheet).toContain("if (socials.length) tabs.push");
    expect(sheet).toContain("if (posts.length) tabs.push");
    expect(sheet).toContain("if (images.length) tabs.push");
    expect(sheet).toContain("if (moments.length) tabs.push");
  });

  it("opens at full only when a card opened it; the clean map's pin keeps the half sheet", () => {
    expect(sheet).toContain("const opensAt = expanded || inline ? 'full' : 'half';");
    expect(sheet).toContain("useState(opensAt)");
    expect(home).toContain("expanded: !clean, view: sheet.view");
  });

  it("closes an expanded sheet on a flick down or a release past a quarter of its height, never to half", () => {
    expect(sheet).toContain("const COLLAPSE_AT = 0.25;");
    expect(sheet).toMatch(/if \(expanded\) target = v >= FLICK \|\| \(v > -FLICK && y > m\.fullH \* COLLAPSE_AT\) \? 'close' : 'full';/);
  });

  it("leaves a swipe that starts on a sideways row to the row, and ignores the mouse", () => {
    expect(sheet).toContain("const ROW_SEL = \"[data-mv2='hrow'] [data-layout='row']\";");
    expect(sheet).toMatch(/onSwipeDown = \(e\) => \{\s*if \(e\.pointerType === 'mouse'/);
    expect(sheet).toContain("if (e.target.closest && e.target.closest(ROW_SEL)) return;");
    // the sheet's own vertical drag gives way once a press on the tab block moves sideways first
    expect(sheet).toContain("if (d.sideways && Math.abs(dx) >= DRAG_START_PX && Math.abs(dx) > Math.abs(dy))");
  });

  it("measures the distance with the Explore row's words, from where the map was looking at the tap", () => {
    expect(sheet).toContain("N.distanceText(meters, view.user ? words : words.centre)");
    expect(home).toContain("const view = from || (mapApi.current && mapApi.current.view ? mapApi.current.view() : null);");
    // a Nearby pick keeps the first measuring point
    expect(home).toContain("onPick: (id, t) => openSheet(id, t, sheet.view)");
  });

  it("slides a newly chosen panel in over the duration tokens only (so reduced motion shows it at once)", () => {
    expect(css).toMatch(/\[data-mv2='panel'\]\[data-enter='next'\] \{\s*animation: mv2-panel-next var\(--dur-base\)/);
    expect(css).toMatch(/\[data-mv2='panel'\]\[data-enter='prev'\] \{\s*animation: mv2-panel-prev var\(--dur-base\)/);
  });

  it("gives the header chip the card's group outline, and keeps the bar's controls at --hit", () => {
    expect(css).toMatch(/\[data-mv2='explore-card'\] \[data-mv2='card-chip'\],\s*\[data-mv2='xhead'\] \[data-mv2='card-chip'\] \{[^}]*border: 1px solid var\(--cat-c, var\(--divider\)\);/);
    expect(css).toMatch(/\[data-mv2='xbar'\] \{[^}]*grid-template-columns: var\(--hit\) 1fr var\(--hit\);[^}]*min-height: var\(--hit\);/);
  });

  it("opened in the pull-up, paints splashes of its own photo (or its category's colour) under a veil (2026-12-23)", () => {
    // only the inline sheet, behind everything, from the same cover the hero shows, never a read of the photo's pixels
    expect(sheet).toContain("inline ? h(Splash, { src: coverSrc, group: group }) : null,");
    expect(sheet).toMatch(/function Splash\(\{ src, group \}\) \{[\s\S]*?window\.UI\.safeUrl\(src\)[\s\S]*?'aria-hidden': 'true'/);
    expect(sheet).not.toMatch(/getImageData|getContext\(/);
    const splash = /\[data-mv2='sheet-splash'\] \{([^}]*)\}/.exec(css)![1];
    expect(splash).toContain("z-index: var(--z-under);");
    expect(splash).toContain("pointer-events: none;");
    // full width of the pull-up, from the top down to the "Connecting the Kingdom" rule, brightened (founder, 2026-12-23)
    expect(splash).toContain("left: calc(var(--space-4) * -1);");
    expect(splash).toContain("right: calc(var(--space-4) * -1);");
    expect(splash).toContain("bottom: 0;");
    expect(splash).not.toMatch(/radial-gradient/);
    expect(sheet).toMatch(/function splashHeight\(el\) \{[\s\S]*?\[data-mv2='slogan-rule'\]/);
    expect(sheet).toContain("new ResizeObserver(fit)");
    expect(css).toMatch(/\[data-mv2='sheet-splash'\] img \{[^}]*brightness\(var\(--sheet-splash-bright\)\)/);
    expect(css.match(/--sheet-splash-bright: [\d.]+;/g)!.length).toBe(2);
    // ...and carries on above the cover, fading into the raised carousel's top bar, with no line (founder, 2026-12-23)
    expect(splash).toMatch(/mask-image: linear-gradient\(to bottom, transparent 0%, black var\(--space-8\)/);
    expect(sheet).toContain("peek.style.setProperty('--peek-glow', img);");
    expect(sheet).toContain("peek.removeAttribute('data-glow');");
    const glow = /\[data-mv2='pinpeek'\]\[data-raised\]\[data-glow\]::after \{([^}]*)\}/.exec(css)![1];
    expect(glow).toContain("height: var(--pp-glow-h);");
    expect(glow).toContain("var(--peek-glow, none) center top / cover no-repeat");
    expect(glow).toContain("pointer-events: none;");
    expect(glow).toMatch(/mask-image: linear-gradient\(to bottom, transparent 0%/);
    expect(splash).not.toMatch(/backdrop-filter/);
    expect(css).toMatch(/\[data-mv2='sheet-splash'\]::after \{[^}]*background: color-mix\(in srgb, var\(--theme-base\) var\(--sheet-splash-veil\), transparent\);/);
    expect(css).toMatch(/\[data-mv2='sheet-splash'\]:not\(\[data-photo\]\) \{\s*background: var\(--cat-c, var\(--accent\)\);/);
    // the sheet isolates, so the splash's --z-under stays inside it
    expect(css).toMatch(/\[data-mv2='sheet'\]\[data-inline\] \{\s*isolation: isolate;/);
    // both looks set a veil
    expect(css.match(/--sheet-splash-veil: \d+%;/g)!.length).toBe(2);
  });

  it("keeps the cover's distance and date at its top-right, clear of the host's name at its foot (2026-12-23)", () => {
    const rail = /\[data-mv2='cover-rail'\] \{([^}]*)\}/.exec(css)![1];
    expect(rail).toContain("top: var(--space-3);");
    expect(rail).not.toMatch(/bottom:/);
    const copy = /\[data-mv2='cover-copy'\] \{([^}]*)\}/.exec(css)![1];
    expect(copy).not.toMatch(/padding-right/);
  });

  it("centres the host's picture or initials inside the ring on a listing's full page (2026-12-23)", () => {
    const face = /\[data-lp='face'\] \{([^}]*)\}/.exec(css)![1];
    expect(face).toContain("align-items: center;");
    expect(face).toContain("justify-content: center;");
  });

  it("lifts every foot card row by --card-foot and lets the chosen card read larger than its neighbours (2026-12-23)", () => {
    expect(css).toMatch(/--card-foot: 8px;/);
    // the pin carousel sits 5 px higher than the other foot rows (founder, 2026-12-23)
    expect(css).toMatch(/--pp-foot: 13px;/);
    expect(css).toMatch(/--pp-peek: calc\(var\(--hit\) \+ var\(--space-1\) \+ var\(--pp-square\) \+ var\(--pp-foot\) \+ var\(--safe-bottom\)\);/);
    expect(css).toMatch(/--xp-focus: calc\(var\(--xp-focus-head\) \+ var\(--space-1\) \+ var\(--pp-square\) \+ var\(--card-foot\)\);/);
    expect(css).toMatch(/\[data-mv2='xcard'\]:not\(\[data-selected\]\) \{\s*opacity: 0\.55;\s*transform: scale\(0\.88\);/);
    expect(css).toMatch(/\[data-mv2='xfocus'\] \[data-mv2='xrow'\]:has\(\[data-mv2='xcard'\]\[data-selected\]\) \[data-mv2='xcard'\]:not\(\[data-selected\]\) \{\s*transform: scale\(0\.94\);/);
    // the chosen card keeps its own size: nothing grows past the row's edge
    expect(css).not.toMatch(/\[data-mv2='xcard'\]\[data-selected\] \{[^}]*transform: scale\(1\.\d+\)/);
  });
});
