/**
 * Who offers what the map's search was asked for (src/frontend/app/services.tsx, useOffers): the niche the words name, or the words
 * themselves once somebody's own service holds them, and nothing while nobody does.
 */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { browserJs } from "./support/browserJs";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const w = window as any;
const load = (file: string) => new Function("window", "React", "document", browserJs(readFileSync(join(process.cwd(), "src/frontend/app", file), "utf8")))(window, React, document);
let root: Root;
let seen: unknown;
const findLive = vi.fn();
function Probe({ query }: { query: string }) { seen = w.CCServices.useOffers(query); return null; }
const ask = (query: string) => act(async () => { root.render(React.createElement(Probe, { query })); });
const later = () => act(async () => { await vi.advanceTimersByTimeAsync(400); });

beforeAll(() => {
  w.IS_REACT_ACT_ENVIRONMENT = true;
  w.UI = { safeUrl: (u: string) => u };
  ["services-lib.tsx", "services.tsx"].forEach(load);
  w.CCServicesLib.findLive = findLive;
});
beforeEach(() => { vi.useFakeTimers(); findLive.mockReset(); root = createRoot(document.createElement("div")); });
afterEach(async () => { await act(async () => root.unmount()); vi.useRealTimers(); });

describe("useOffers", () => {
  it("opens at the niche the words name, without asking the database", async () => {
    await ask("Sound hire");
    await later();
    expect(seen).toEqual({ start: "pa-hire", words: "" });
    expect(findLive).not.toHaveBeenCalled();
  });
  it("offers the words themselves only when somebody's own service holds them", async () => {
    findLive.mockResolvedValue({ list: [], missing: false });
    await ask("zzyzx");
    expect(seen).toBeNull();
    await later();
    expect(seen).toBeNull();
    findLive.mockResolvedValue({ list: [{ id: "s1" }], missing: false });
    await ask("zzyzx sourdough");
    await later();
    expect(seen).toEqual({ start: "", words: "zzyzx sourdough" });
    await ask("");
    expect(seen).toBeNull();
  });
});
