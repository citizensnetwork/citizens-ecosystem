/**
 * Pins that matter sit on top where pins overlap (founder, 2026-12-22): a Where to… card's lit pin was drawn under
 * faded neighbours. map-v2-pins.jsx layerOf / applyLayer put one attribute on the marker; map-v2.css orders the layers.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadFrontend } from "./support/loadFrontend";

type Pins = {
  layerOf: (selected: boolean, lit: boolean, kept: boolean) => string;
  applyLayer: (w: HTMLElement, layer: string) => void;
};
let P: Pins;
beforeAll(() => {
  P = loadFrontend("map-v2-pins.jsx").MapV2Pins as Pins;
});

describe("the pin layers", () => {
  it("puts the chosen pin over the lit one, the lit one over the filter's own, and leaves the rest alone", () => {
    expect(P.layerOf(true, true, true)).toBe("chosen");
    expect(P.layerOf(false, true, false)).toBe("lit");
    expect(P.layerOf(false, false, true)).toBe("kept");
    expect(P.layerOf(false, false, false)).toBe("");
  });
  it("sets and clears one attribute on the marker", () => {
    const w = document.createElement("div");
    P.applyLayer(w, "lit");
    expect(w.getAttribute("data-layer")).toBe("lit");
    P.applyLayer(w, "");
    expect(w.hasAttribute("data-layer")).toBe(false);
  });
  it("orders the layers in the stylesheet from tokens, chosen highest", () => {
    const css = readFileSync(join(process.cwd(), "src/frontend/assets/map-v2.css"), "utf8");
    const z = (name: string) => Number((css.match(new RegExp(`--z-pin-${name}:\\s*(\\d+);`)) || [])[1]);
    expect(z("chosen")).toBeGreaterThan(z("lit"));
    expect(z("lit")).toBeGreaterThan(z("kept"));
    for (const name of ["kept", "lit", "chosen"]) {
      expect(css).toContain(`.maplibregl-marker[data-layer='${name}'] {\n  z-index: var(--z-pin-${name});`);
    }
  });
});
