/**
 * The pin and the address follow each other (`LocationPicker` in map.tsx; founder, 2026-12-26: "moving a pin updates the address bar").
 * The map is a stand-in that says what MapLibre says; e2e/event-location.spec.ts drags the real one.
 */
import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, cleanup, act, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserJs } from "./support/browserJs";

type Pt = { lat: number; lng: number };
type Value = { address: string; lat: number | null; lng: number | null; needsConfirm?: boolean };
type Patch = Partial<Value>;
const src = readFileSync(join(process.cwd(), "src/frontend/app/map.tsx"), "utf8");
const part = src.slice(src.indexOf("const STILL_DEG"), src.indexOf("// Exported so tests"));
const lib = readFileSync(join(process.cwd(), "src/frontend/app/location-lib.tsx"), "utf8");

let centre: Pt;
let hear: Record<string, (e?: unknown) => void>;
let made: Record<string, unknown>;
class FakeMap {
  constructor(o: { center: [number, number] }) { made = o; centre = { lng: o.center[0], lat: o.center[1] }; hear = {}; }
  on(name: string, fn: (e?: unknown) => void) { hear[name] = fn; }
  getCenter() { return { ...centre }; }
  getZoom() { return 15; }
  flyTo({ center }: { center: [number, number] }) { centre = { lng: center[0], lat: center[1] }; hear.moveend(); }
  addControl() {}
  resize() {}
  remove() {}
}

let answers: ((a: string | null) => void)[];
let patches: Patch[];
let found: Pt | null;
const reading = vi.fn();
const win: Record<string, unknown> = {
  maplibregl: { Map: FakeMap, NavigationControl: class {} }, Icon: () => null,
  reverseGeocode: () => new Promise((r) => answers.push(r as (a: string | null) => void)),
};
new Function("window", browserJs(lib))(win);
(win.CCLocation as { resolveLocation: unknown }).resolveLocation = async () => (found ? { status: "ok", best: found } : { status: "none" });
const Picker = new Function("window", "React", "PRETORIA", "styleUrl", "whenMaplibreReady", "mapTilerLogoControl", `${browserJs(part)}\nreturn LocationPicker;`)(
  win, React, [28.2, -25.7], () => "style", (go: () => void) => { go(); return () => {}; }, () => ({})) as React.FC<Record<string, unknown>>;

let words: (a: string) => void;
function Form({ start }: { start: Value }) {
  const [v, setV] = React.useState(start);
  words = (address) => setV((x) => ({ ...x, address }));
  return <><output>{JSON.stringify(v)}</output><Picker value={v} confirmMode onReading={reading} onChange={(p: Patch) => { patches.push(p); setV((x) => ({ ...x, ...p })); }} /></>;
}
const now = () => JSON.parse(screen.getByRole("status", { name: "" }).textContent!) as Value;
const START: Value = { address: "12 Park Street", lat: -25.75, lng: 28.23 };
const move = (to: Pt) => act(async () => { centre = to; hear.moveend({ originalEvent: {} }); });
const later = () => act(async () => { await vi.advanceTimersByTimeAsync(1000); });
beforeEach(() => { vi.useFakeTimers(); answers = []; patches = []; found = null; reading.mockClear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("the pin and the address", () => {
  it("a moved pin counts at once, and its address follows; the form is told to wait in between", async () => {
    render(<Form start={{ ...START, needsConfirm: true }} />);
    await move({ lat: -25.76, lng: 28.24 });
    expect(now()).toEqual({ address: "12 Park Street", lat: -25.76, lng: 28.24, needsConfirm: false });
    expect(reading.mock.calls).toEqual([[true]]);
    await act(async () => { answers[0]("9 Long Road, Hatfield"); });
    expect(now()).toMatchObject({ address: "9 Long Road, Hatfield", lat: -25.76, lng: 28.24 });
    expect(reading.mock.calls).toEqual([[true], [false]]);
    await later();
    expect(now()).toMatchObject({ lat: -25.76, lng: 28.24 });      // the new words are not looked up again
  });
  it("only the last of two moves is written, and a spot the map cannot name keeps the words", async () => {
    render(<Form start={START} />);
    await move({ lat: -25.76, lng: 28.24 });
    await move({ lat: -25.77, lng: 28.25 });
    await act(async () => { answers[1]("Second"); answers[0]("First"); });
    expect(now().address).toBe("Second");
    await move({ lat: -25.78, lng: 28.26 });
    await act(async () => { answers[2](null); });
    expect(now()).toMatchObject({ address: "Second", lat: -25.78 });
    expect(reading).toHaveBeenLastCalledWith(false);
  });
  it("words typed while the answer was on its way win over it", async () => {
    render(<Form start={START} />);
    await move({ lat: -25.76, lng: 28.24 });
    await act(async () => { words("The old mill"); });
    await act(async () => { answers[0]("9 Long Road"); });
    expect(now().address).toBe("The old mill");
  });
  it("looking closer never moves the pin or changes the words", async () => {
    render(<Form start={START} />);
    expect(made).toMatchObject({ scrollZoom: { around: "center" }, touchZoomRotate: { around: "center" } });
    await move({ lat: -25.75, lng: 28.23 });
    expect(patches).toEqual([]);
    expect(answers).toHaveLength(0);
  });
  it("words added afterwards keep a pin put down by hand while they name the same spot, and move it when they name another", async () => {
    render(<Form start={START} />);
    await move({ lat: -25.76, lng: 28.24 });
    await act(async () => { answers[0]("9 Long Road"); });
    found = { lat: -25.7605, lng: 28.2405 };
    await act(async () => { words("Unit 4, 9 Long Road"); });
    await later();
    expect(now()).toMatchObject({ address: "Unit 4, 9 Long Road", lat: -25.76, lng: 28.24 });
    found = { lat: -25.9, lng: 28.1 };
    await act(async () => { words("1 Other Street"); });
    await later();
    expect(now()).toMatchObject({ address: "1 Other Street", lat: -25.9, lng: 28.1 });
  });
});
