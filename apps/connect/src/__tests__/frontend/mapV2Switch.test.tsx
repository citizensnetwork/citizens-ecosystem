/**
 * The gold ring round a Contributor's picture (`src/frontend/app/map-v2-switch.tsx`): quiet, static, with words for a screen reader.
 */
import React from "react";
import { describe, it, expect, beforeAll, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserJs } from "./support/browserJs";

type Api = {
  Ring: React.ComponentType<{ on: string; children?: React.ReactNode }>;
};

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");
const load = (file: string) => new Function("window", "React", "document", browserJs(read("src/frontend/app/" + file)))(window, React, document);
const w = window as unknown as Record<string, unknown>;
let X: Api;

beforeAll(() => {
  load("map-v2-strings.tsx");
  load("map-v2-switch.tsx");
  X = w.MapV2Switch as Api;
});
afterEach(() => cleanup());

describe("the moment ring", () => {
  it("is a quiet static wrapper with words for a screen reader, and absent without a live note", () => {
    const on = render(React.createElement(X.Ring, { on: "new" }, React.createElement("i", null))).container;
    expect(on.querySelector("[data-mv2='moment-ring'] i")).not.toBeNull();
    expect(on.querySelector("[data-mv2='sr']")?.textContent).toBeTruthy();
    expect(on.querySelector("[data-seen]")).toBeNull();
    cleanup();
    const seen = render(React.createElement(X.Ring, { on: "seen" }, React.createElement("i", null))).container;
    expect(seen.querySelector("[data-mv2='moment-ring'][data-seen] i")).not.toBeNull();        // it stays, in grey
    cleanup();
    const off = render(React.createElement(X.Ring, { on: "" }, React.createElement("i", null))).container;
    expect(off.querySelector("[data-mv2='moment-ring']")).toBeNull();
    expect(off.querySelector("i")).not.toBeNull();
    const css = read("src/frontend/assets/map-v2.css");
    const rule = css.slice(css.indexOf("[data-mv2='moment-ring'] {"), css.indexOf("}", css.indexOf("[data-mv2='moment-ring'] {")));
    expect(rule).not.toMatch(/animation|transition|@keyframes/);
  });
});
