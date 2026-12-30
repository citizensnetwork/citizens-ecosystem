/** Words somebody is still writing, and what waits on this device after the app is closed (`kept-lib.tsx`). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadFrontend } from "./support/loadFrontend";

type Device = { read: (key: string) => unknown; put: (key: string, value: unknown) => boolean; drop: (key: string) => void };
const kept = (localStorage: unknown = window.localStorage) => loadFrontend("kept-lib.tsx", { localStorage }).useKept as { device: Device; clear: () => void };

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
