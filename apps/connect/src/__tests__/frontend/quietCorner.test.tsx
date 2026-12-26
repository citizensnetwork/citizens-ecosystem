/**
 * The quiet corner (src/frontend/app/quiet-corner.tsx): only lines that open something, a suggestion that reaches the route it is
 * kept by, and the list an admin answers.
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
let box: HTMLElement;
let answer: { status: number; json: unknown };
const calls: { url: string; init?: RequestInit }[] = [];
const toast = vi.fn();
const show = (what: React.ReactNode) => act(async () => { root.render(what); });
const press = (el: Element | null) => act(async () => { el!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); });

beforeAll(() => {
  w.IS_REACT_ACT_ENVIRONMENT = true;
  w.Icon = function Icon() { return null; };
  w.UI = { Button: function Button({ size, variant, ...rest }: Record<string, unknown>) { void size; void variant; return React.createElement("button", rest); } };
  w.useKept = function useKept(_key: string, start: unknown) { const [v, set] = React.useState(start); return [v, set, () => set(start)]; };
  w.authedFetch = async (url: string, init?: RequestInit) => { calls.push({ url, init }); return { ok: answer.status < 400, status: answer.status, json: async () => answer.json }; };
  ["map-v2-strings.tsx", "quiet-corner.tsx"].forEach(load);
});
beforeEach(() => { calls.length = 0; toast.mockClear(); answer = { status: 201, json: {} }; box = document.body.appendChild(document.createElement("div")); root = createRoot(box); });
afterEach(async () => { await act(async () => root.unmount()); box.remove(); });

const type = (words: string) => act(async () => {
  const area = box.querySelector("textarea")!;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, words);
  area.dispatchEvent(new Event("input", { bubbles: true }));
});
const send = () => act(async () => { box.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });

describe("the corner", () => {
  it("draws a line only when the page says what it opens, with Suggest something last", async () => {
    const onSuggest = vi.fn();
    await show(React.createElement(w.QuietCorner.Corner, { onSaved: vi.fn(), onSuggest }, React.createElement("i", { "data-space": "own" })));
    expect([...box.querySelectorAll("[data-space]")].map((e) => (e as HTMLElement).dataset.space)).toEqual(["saved", "own", "suggest"]);
    await press(box.querySelector("[data-space='suggest']"));
    expect(onSuggest).toHaveBeenCalledOnce();
  });
});

describe("a suggestion", () => {
  it("is kept by /api/suggestions, at an address that is never the needs board's", async () => {
    const onDone = vi.fn();
    await show(React.createElement(w.QuietCorner.Suggest, { app: { toast }, onDone }));
    await type("More benches\nin the park, please");
    await send();
    expect(calls.map((c) => [c.url, c.init!.method])).toEqual([["/api/suggestions", "POST"]]);
    const body = JSON.parse(String(calls[0].init!.body));
    expect(body).toMatchObject({ title: "More benches", body: "More benches\nin the park, please" });
    expect(body.page_url).toMatch(/^http.*#suggestion$/);
    expect(onDone).toHaveBeenCalledOnce();
  });

  it("asks for more when it is too short, and says so when it did not go through", async () => {
    const onDone = vi.fn();
    await show(React.createElement(w.QuietCorner.Suggest, { app: { toast }, onDone }));
    await type("Hi");
    await send();
    expect(calls).toEqual([]);
    expect(box.querySelector("[role='alert']")!.textContent).toBe(w.MapV2Strings.quietCorner.more);
    answer = { status: 429, json: {} };
    await type("More benches in the park");
    await send();
    expect(box.querySelector("[role='alert']")!.textContent).toBe(w.MapV2Strings.quietCorner.enough);
    expect(onDone).not.toHaveBeenCalled();
    expect(box.querySelector("textarea")!.value).toBe("More benches in the park");
  });
});

describe("the admin's list", () => {
  it("is not there while nothing waits, leaves out the needs board, and answers one", async () => {
    answer = { status: 200, json: { suggestions: [] } };
    await show(React.createElement(w.QuietCorner.Inbox, { app: { toast } }));
    expect(box.innerHTML).toBe("");
    answer = { status: 200, json: { suggestions: [{ id: "a", title: "x", body: "Benches", page_url: "https://x.test/me#suggestion" }, { id: "b", title: "y", body: "A need", tier: "need", page_url: "https://x.test/community" }] } };
    await show(React.createElement(w.QuietCorner.Inbox, { app: { toast }, key: "again" }));
    expect([...box.querySelectorAll("[data-suggestion]")].map((e) => (e as HTMLElement).dataset.suggestion)).toEqual(["a"]);
    await press(box.querySelector("[data-suggestion='a'] button"));
    expect(calls.find((c) => c.init?.method === "PATCH")).toMatchObject({ url: "/api/suggestions/a", init: { body: JSON.stringify({ status: "actioned" }) } });
  });
});
