/**
 * Colours that go together (`look.tsx`, `palette-lib.tsx`; founder, 2027-01-01: "auto-picked from logos, or set by themselves", and 2027-01-02:
 * "atmosphere, but even softer"): what is offered comes from their own pictures, whatever they pick can be read, and nobody's page changes by itself.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadFrontend } from "./support/loadFrontend";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = loadFrontend("look.tsx").CCLook as Any;
const P = loadFrontend("palette-lib.tsx", { CCLook: C }).PaletteLib as Any;
const css = readFileSync(join(process.cwd(), "src/frontend/assets/map-v2.css"), "utf8");
const dark = css.slice(css.indexOf("\n[data-theme='dark'] {"));
const token = (from: string, name: string) => (new RegExp(`\\n  ${name}:\\s*([^;]+);`).exec(from) as RegExpExecArray)[1].trim();

const light = (hex: string) => C.light(C.rgbOf(hex));
const contrast = (a: string, b: string) => C.between(light(a), light(b));
const mix = (base: string, over: string, share: number) => C.hexOf(C.mix(C.rgbOf(base), C.rgbOf(over), share / 100));
/** A picture of blocks, each a colour and how many of its hundred rows it fills. */
function picture(...blocks: [string, number][]) {
  const px: number[] = [];
  blocks.forEach(([hex, rows]) => { for (let i = 0; i < rows * 20; i++) px.push(...C.rgbOf(hex), 255); });
  return P.study(px, 20, blocks.reduce((n, b) => n + b[1], 0), 1, true);
}

describe("what a picture offers", () => {
  it("is the very colour it has most of, and it notices black beside it", () => {
    const logo = picture(["#ffffff", 60], ["#c70203", 25], ["#0a0a0a", 15]);
    expect(logo.colours).toEqual(["#c70203"]);
    expect(logo.black).toBe(true);
    expect(P.sets(logo, null).map((s: Any) => [s.id, s.colour, s.accent])).toEqual([["one", "#c70203", C.INK], ["swap", C.INK, "#c70203"]]);
    // black behind a page would only make it dirty
    expect(P.sets(logo, null)[1].ground).not.toBe(C.INK);
  });
  it("is two colours where there are two, and a third set takes one from their photo", () => {
    const logo = picture(["#ffffff", 40], ["#1f5f46", 48], ["#f2a33a", 12]);
    const photo = picture(["#3a5f9f", 60], ["#ffffff", 40]);
    const all = P.sets(logo, photo);
    expect(all.map((s: Any) => s.id)).toEqual(["one", "swap", "both"]);
    expect(all[0]).toMatchObject({ colour: "#1f5f46", accent: "#f2a33a", ground: "#1f5f46" });
    expect(all[2]).toMatchObject({ colour: "#1f5f46", accent: "#3a5f9f", ground: "#3a5f9f" });
  });
  it("is nothing when there is no colour in it, and the other picture's when only that one has some", () => {
    const white = picture(["#ffffff", 100]);
    expect(P.sets(white, null)).toEqual([]);
    expect(P.sets(null, undefined)).toEqual([]);
    expect(P.sets(white, picture(["#3a5f9f", 100]))[0]).toMatchObject({ id: "other", colour: "#3a5f9f" });
  });
});

describe("picking one", () => {
  it("reads a code however it was typed, and nothing else", () => {
    expect(["#1F5F66", "1f5f66", " #abc "].map(P.typed)).toEqual(["#1f5f66", "1f5f66", "#abc"].map((v) => P.typed(v)));
    expect(P.typed("#abc")).toBe("#aabbcc");
    for (const bad of ["", "#12", "red", "#12345g", "#1234567"]) expect(P.typed(bad), bad).toBe("");
  });
  it("changes that one, and somebody who only followed starts from what they followed", () => {
    const theirs = { colour: "#111111", accent: "#222222", ground: "#333333" };
    expect(P.put(theirs, C.PLAIN, "accent", "#abcdef")).toEqual({ ...theirs, accent: "#abcdef" });
    expect(P.put(C.PLAIN, theirs, "ground", "#abcdef")).toEqual({ ...theirs, ground: "#abcdef" });
    expect(P.put(C.PLAIN, C.PLAIN, "colour", "#abcdef")).toEqual({ colour: "#abcdef", accent: "", ground: "" });
  });
  it("offers a table of real colours, none of them twice", () => {
    const all: string[] = P.table();
    expect(all).toHaveLength(84);
    expect(new Set(all).size).toBe(84);
    expect(all.every((c) => C.isHex(c))).toBe(true);
  });
});

describe("wearing them", () => {
  it("changes nothing for whoever has one colour or none", () => {
    expect(C.wear(C.PLAIN)).toEqual({});
    const one = C.wear({ ...C.PLAIN, colour: "#b80000" });
    expect(one).toMatchObject({ "data-brand": "", "data-duo": undefined, "data-air": undefined });
    expect(one.style).toEqual(C.colour("#b80000"));
    expect(Object.keys(one.style).sort()).toEqual(["--own", "--own-d", "--own-deep", "--own-l", "--own-on"]);
    // the two others never stand without the first
    expect(C.wear({ colour: "", accent: "#b80000", ground: "#b80000" })).toEqual({});
  });
  it("takes a whole set from one place: its own, else its organisation's", () => {
    const org = { pageColour: "#b80000", pageAccent: "#0a0908", pageGround: "#b80000" };
    expect(C.tonesOf({ pageColour: "" }, org)).toEqual({ colour: "#b80000", accent: "#0a0908", ground: "#b80000" });
    expect(C.tonesOf({ pageColour: "#1f5f66" }, org)).toEqual({ colour: "#1f5f66", accent: "", ground: "" });
    expect(C.tonesOf(C.ofEvent({ colour: "#222222", accent: "", ground: "#333333" }), org)).toEqual({ colour: "#222222", accent: "", ground: "#333333" });
    expect(C.tonesOf(C.ofEvent(null), org).colour).toBe("#b80000");
  });
  it("can be read by day and by night whatever they pick, with the words, the icons and the quiet lines of the page on it", () => {
    const picks: string[] = P.table().concat(["#000000", "#ffffff", C.INK, "#f2bd22", "#7f7f7f", "#c70203"]);
    const on = (v: string) => (v.includes("ink") ? C.INK : "#ffffff");
    const looks = [
      { base: token(css, "--surface-0"), quiet: token(css, "--text-2"), gold: token(css, "--ex-gild"), top: parseFloat(token(css, "--air-top")), air: "--air-l", ink: "--own-l", edges: ["--own-edge-l", "--own-2-edge-l"] },
      { base: token(dark, "--surface-0"), quiet: token(dark, "--text-2"), gold: token(css, "--ex-gold"), top: parseFloat(token(dark, "--air-top")), air: "--air-d", ink: "--own-d", edges: ["--own-edge-d", "--own-2-edge-d"] },
    ];
    const bad: string[] = [];
    for (const main of picks) for (const ground of picks) {
      const s = C.colour({ colour: main, accent: ground, ground }) as Record<string, string>;
      if (contrast(s["--own"], on(s["--own-on"])) < 4.5) bad.push(`words on the button ${main}`);
      if (contrast(s["--own-2"], on(s["--own-2-on"])) < 4.5) bad.push(`words on the chip ${ground}`);
      for (const l of looks) {
        const page = mix(l.base, s[l.air], l.top);
        if (contrast(l.quiet, page) < 4.5) bad.push(`quiet words on ${ground} ${page}`);
        if (contrast(l.gold, page) < 4.5) bad.push(`gold on ${ground} ${page}`);
        if (contrast(s[l.ink], page) < 4.5) bad.push(`icons ${main} on ${ground}`);
        [s["--own"], s["--own-2"]].forEach((fill, i) => { if (Math.max(contrast(fill, page), contrast(s[l.edges[i]], page)) < 1.6) bad.push(`the edge of ${fill} on ${ground}`); });
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });
  it("is strongest at the top and only a breath further down (founder: even softer)", () => {
    for (const from of [css, dark]) {
      const [top, odd, even] = ["--air-top", "--air-odd", "--air-even"].map((n) => parseFloat(token(from, n)));
      expect(top).toBeGreaterThan(even);
      expect(even).toBeGreaterThan(odd);
      expect(even).toBeLessThanOrEqual(top / 2);
    }
  });
});
