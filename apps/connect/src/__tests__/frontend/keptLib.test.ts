/** Words somebody is still writing, and what waits on this device after the app is closed (`kept-lib.tsx`). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { loadFrontend } from "./support/loadFrontend";

type Device = { read: (key: string) => unknown; put: (key: string, value: unknown) => boolean; drop: (key: string) => void };
const kept = (localStorage: unknown = window.localStorage) => loadFrontend("kept-lib.tsx", { localStorage }).useKept as { device: Device; clear: () => void; holds: (typed: string[]) => boolean };

beforeEach(() => window.localStorage.clear());

describe("kept on this device", () => {
  it("is there again, until it is dropped", () => {
    const { device } = kept();
    expect(device.read("look:a")).toBeNull();
    expect(device.put("look:a", { words: "Hi" })).toBe(true);
    expect(kept().device.read("look:a")).toEqual({ words: "Hi" });
    device.drop("look:a");
    expect(device.read("look:a")).toBeNull();
  });
  it("goes when somebody signs out, and takes nothing of anybody else along", () => {
    const { device, clear } = kept();
    window.localStorage.setItem("theme", "dark");
    device.put("look:a", 1);
    clear();
    expect(device.read("look:a")).toBeNull();
    expect(window.localStorage.getItem("theme")).toBe("dark");
  });
  it("says so when it could not be kept", () => {
    const full = { getItem: () => "{not json", setItem: vi.fn(() => { throw new Error("full"); }), removeItem: () => {} };
    expect(kept(full).device.put("a", 1)).toBe(false);
    expect(kept(full).device.read("a")).toBeNull();
    expect(kept(null).device.put("a", 1)).toBe(false);
  });
});

describe("is anything typed still kept (the page may not load again then)", () => {
  type Hook = ((key: string, start: unknown) => readonly [unknown, (v: unknown) => void, () => void]) & { holds: (typed: string[]) => boolean };
  const hook = () => loadFrontend("kept-lib.tsx", { localStorage: window.localStorage }).useKept as Hook;
  it("knows the words somebody typed until they are forgotten, and not a choice they made", () => {
    const useKept = hook();
    const form = renderHook(() => useKept("post", { title: "", body: "" }));
    const tab = renderHook(() => useKept("open", ""));
    act(() => { form.result.current[1]({ title: "", body: 'He said "come"' }); tab.result.current[1]("needs"); });
    expect(useKept.holds(['He said "come"'])).toBe(true);
    expect(useKept.holds(["come"])).toBe(false);
    act(() => form.result.current[2]());
    expect(useKept.holds(['He said "come"'])).toBe(false);
  });
  it("knows a photo they chose", () => {
    const useKept = hook();
    const photo = renderHook(() => useKept("photo", null));
    expect(useKept.holds([])).toBe(false);
    act(() => photo.result.current[1](new Blob(["x"])));
    expect(useKept.holds([])).toBe(true);
  });
});
