import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanColour, cleanFocus, ownUpload, readWithLook, readWithPlaceLook } from "@/lib/contributors/look";

describe("reading a look (migrations 235 and 241)", () => {
  const answer = (code?: string) => ({ data: code ? null : [1], error: code ? { code } : null });
  it("asks once when the database has it", async () => {
    const ask = vi.fn(async (columns: string) => (columns ? answer() : answer("42601")));
    expect((await readWithLook(["id"], ask)).data).toEqual([1]);
    expect(ask.mock.calls).toEqual([["id,page_colour,page_plain,page_accent,page_ground"]]);
  });
  it("asks again without it before the migration, so a page is never lost over its look", async () => {
    const org = vi.fn(async (columns: string) => answer(columns.includes("page_colour") ? "42703" : undefined));
    expect((await readWithLook(["id", "bio"], org)).data).toEqual([1]);
    expect(org).toHaveBeenLastCalledWith("id,bio");
    const place = vi.fn(async (columns: string) => answer(columns.includes("place_looks") ? "PGRST200" : undefined));
    expect((await readWithPlaceLook(["id"], place)).data).toEqual([1]);
    expect(place).toHaveBeenLastCalledWith("id");
  });
  it("keeps the one colour while there is no room for the two that go with it", async () => {
    const ask = vi.fn(async (columns: string) => answer(columns.includes("page_accent") ? "42703" : undefined));
    expect((await readWithLook(["id"], ask)).data).toEqual([1]);
    expect(ask).toHaveBeenLastCalledWith("id,page_colour,page_plain");
  });
  it("hides no other fault", async () => {
    const ask = vi.fn(async () => answer("57014"));
    expect((await readWithLook(["id"], ask)).error).toEqual({ code: "57014" });
    expect((await readWithPlaceLook(["id"], ask)).error).toEqual({ code: "57014" });
    expect(ask).toHaveBeenCalledTimes(2);
  });
});

describe("what may be kept", () => {
  it("a colour is six hex digits, and nothing else is one", () => {
    expect(cleanColour(" #1F5F66 ")).toBe("#1f5f66");
    expect(cleanColour("")).toBeNull();
    expect(cleanColour(null)).toBeNull();
    for (const bad of ["red", "#fff", "#1f5f66;}", "url(x)", 7, {}]) expect(cleanColour(bad), String(bad)).toBeUndefined();
  });
  it("a spot is inside its photo", () => {
    expect(cleanFocus({ x: 0.12345, y: 1, r: 1.5, z: "<b>" })).toEqual({ x: 0.123, y: 1, r: 1.5 });
    for (const bad of [null, "x", { x: 2, y: 0, r: 1 }, { x: 0, y: 0 }, { x: 0, y: 0, r: 0 }, { x: NaN, y: 0, r: 1 }]) expect(cleanFocus(bad)).toBeNull();
  });
});

describe("a new cover", () => {
  const was = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const me = "11111111-2222-4333-8444-555555555555";
  beforeEach(() => { process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.example"; });
  afterEach(() => { process.env.NEXT_PUBLIC_SUPABASE_URL = was; });
  it("is only ever a picture this person put on Connect", () => {
    const folder = "https://db.example/storage/v1/object/public/event-images/";
    expect(ownUpload(`${folder}${me}/covers/a.jpg`, me)).toBe(true);
    for (const bad of [`${folder}66666666-2222-4333-8444-555555555555/a.jpg`, `${folder}${me}/../x/a.jpg`, `https://elsewhere.example/${me}/a.jpg`, `${folder}${me}/a.jpg?x=<script>`, `${folder}${me}/`]) expect(ownUpload(bad, me), bad).toBe(false);
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    expect(ownUpload(`${folder}${me}/a.jpg`, me)).toBe(false);
  });
});
