/** What only some kinds of listing say, as visitors get it (`src/frontend/app/listing-lines.tsx`, migration 236; founder, 2026-12-29). */
import React from "react";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { render, cleanup, act } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserJs } from "./support/browserJs";
import { LINES } from "./support/lineBook";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const w = window as unknown as Any;
const load = (file: string) => new Function("window", "React", "document", browserJs(readFileSync(join(process.cwd(), "src/frontend/app", file), "utf8")))(window, React, document);
const el = React.createElement;
const ID = "22222222-2222-4222-8222-222222222222";
const kind = (key: string) => LINES.listing_line_kinds.find((k) => k.key === key)!;
const row = (key: string, more: Any) => ({ line: key, words: "", picks: [], times: [], kind: kind(key), ...more });

let rows: Any[];
let error: Any | null;
let asked: string[];
beforeEach(() => {
  rows = []; error = null; asked = [];
  w.Icon = ({ name }: { name: string }) => el("svg", { "data-icon": name });
  ["map-v2-strings.tsx", "map-v2-time.tsx", "listing-details.tsx", "listing-lines.tsx"].forEach(load);
  w.CC_SUPABASE = { from: (table: string) => {
    asked.push(table);
    const chain: Any = new Proxy({}, { get: (_t, key) => (key === "then" ? (ok: (x: unknown) => unknown) => Promise.resolve(table === "listing_lines" || table === "place_closed_days" ? { data: error ? null : rows, error } : { data: [], error: null }).then(ok) : () => chain) });
    return chain;
  } };
});
afterEach(cleanup);

const Page = ({ item }: { item: Any }) => { const x = w.ListingLines.useExtras("place", item); return el("div", null, el(w.ListingLines.First, { x }), el(w.ListingLines.Rest, { x })); };
const show = async (item: Any) => { let r!: ReturnType<typeof render>; await act(async () => { r = render(el(Page, { item })); }); await act(async () => { await new Promise((ok) => setTimeout(ok, 5)); }); return r.container; };

describe("the lines on a page", () => {
  it("are drawn the way each is answered, and a link opens outside, safely", async () => {
    rows = [row("services", { times: [{ n: "Early", d: 6, t: "09:00" }] }), row("languages", { picks: ["English", "Afrikaans"] })];
    const box = await show({ id: ID, category: "churches-ministries" });
    expect(box.textContent).toContain("Early");
    expect([...box.querySelectorAll("[data-line-of='languages'] li")].map((x) => x.textContent)).toEqual(["English", "Afrikaans"]);
    cleanup(); w.ListingLines.forget();
    rows = [row("menu", { words: "https://cafe.example.org/menu" })];
    const a = (await show({ id: ID, category: "hospitality-cafes" })).querySelector("a")!;
    expect([a.getAttribute("href"), a.target, a.rel]).toEqual(["https://cafe.example.org/menu", "_blank", "noopener noreferrer"]);
  });
  it("an address that is none is never a link, and words are words", async () => {
    rows = [row("menu", { words: "javascript:alert(1)" }), row("seating", { picks: ["<img src=x onerror=alert(1)>"] })];
    const box = await show({ id: ID, category: "hospitality-cafes" });
    expect(box.querySelector("a")).toBeNull();
    expect(box.querySelector("img")).toBeNull();
  });
  it("a listing that became another kind shows only what belongs to the kind it is now", async () => {
    rows = [row("menu", { words: "https://cafe.example.org/menu" })];
    expect((await show({ id: ID, category: "churches-ministries" })).textContent).toBe("");
  });
  it("before migration 236 nothing is drawn, and it is asked for once", async () => {
    error = { code: "PGRST205" };
    expect((await show({ id: ID, category: "hospitality-cafes" })).textContent).toBe("");
    cleanup();
    await show({ id: "33333333-3333-4333-8333-333333333333", category: "hospitality-cafes" });
    expect(asked.filter((t) => t === "listing_lines")).toHaveLength(1);
    expect(await w.ListingLines.readClosed(Date.now())).toEqual({});
    expect(asked).not.toContain("place_closed_days");
  });
  it("closed days are kept by place", async () => {
    rows = [{ place_id: "a", day: "2027-01-01" }, { place_id: "a", day: "2027-03-26" }, { place_id: "b", day: "2027-01-01" }];
    expect(await w.ListingLines.readClosed(Date.now())).toEqual({ a: ["2027-01-01", "2027-03-26"], b: ["2027-01-01"] });
  });
  it("weekly times begin with what comes next", () => {
    expect(w.ListingLines.inOrder([{ n: "a", d: 0, t: "09:00" }, { n: "b", d: 5, t: "09:00" }, { n: "c", d: 5, t: "07:00" }], 4).map((t: Any) => t.n)).toEqual(["c", "b", "a"]);
  });
});
