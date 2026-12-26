/** Nothing goes up without its photo (founder, 2026-12-26): a Moment waits for it, and a post whose photo did not upload is taken out again. */
import React from "react";
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent, act, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserJs } from "./support/browserJs";

const read = (f: string) => browserJs(readFileSync(join(process.cwd(), "src/frontend/app", f), "utf8"));
const w = window as unknown as Record<string, unknown>;
afterEach(cleanup);

describe("a Moment", () => {
  beforeAll(() => {
    w.UI = { MediaPicker: ({ onBusy, onChange }: { onBusy: (on: boolean) => void; onChange: (url: string) => void }) => (
      <><button type="button" onClick={() => onBusy(true)}>pick</button><button type="button" onClick={() => { onChange("https://img.example.org/a.jpg"); onBusy(false); }}>land</button></>) };
    ["kept-lib.tsx", "moments-lib.tsx", "moments.tsx"].forEach((f) => new Function("window", "React", read(f))(window, React));
  });
  it("cannot be posted while its photo is on its way, and goes up with it", async () => {
    const post = vi.fn(async () => ({ status: "posted" }));
    (w.CCMoments as { post: unknown }).post = post;
    const Box = w.MomentsBox as React.FC<Record<string, unknown>>;
    render(<Box sb={{}} me="u1" own={{ list: [], status: "ok", reload: async () => {} }} toast={vi.fn()} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Soup at six" } });
    fireEvent.click(screen.getByText("pick"));
    const button = screen.getByText<HTMLButtonElement>("Adding your photo…");
    expect(button.disabled).toBe(true);
    fireEvent.click(screen.getByText("land"));
    await act(async () => { fireEvent.click(screen.getByText("Post")); });
    expect(post).toHaveBeenCalledWith({}, "u1", "Soup at six", "https://img.example.org/a.jpg");
  });
});

describe("a post", () => {
  const src = readFileSync(join(process.cwd(), "src/frontend/app/store.tsx"), "utf8");
  const part = src.slice(src.indexOf("const createNewsPost = useCallback("), src.indexOf("const updateNewsPost = useCallback("));
  const world = (upload: () => Promise<string>) => {
    const calls: string[] = [];
    const ok = async () => ({ error: null });
    const from = (table: string) => ({
      insert: () => { calls.push("insert " + table); return Object.assign(ok(), { select: () => ({ single: async () => ({ data: { id: "n1" }, error: null }) }) }); },
      update: () => ({ eq: () => { calls.push("update " + table); return ok(); } }),
      delete: () => ({ eq: (_: string, id: string) => { calls.push("delete " + table + " " + id); return ok(); } }),
    });
    const deps = { window: { CC_SUPABASE: { from } }, console: { warn: vi.fn() }, useCallback: (f: unknown) => f, toast: vi.fn(), setNewsPosts: vi.fn(), adaptNewsPost: (r: unknown) => r, today: () => "2026-12-26", uid: () => "x",
      activeContributorId: "c1", realUser: { id: "u1" }, listingRole: "owner", uploadImage: upload };
    const create = new Function(...Object.keys(deps), `${browserJs(part)}\nreturn createNewsPost;`)(...Object.values(deps)) as (form: unknown, done: (ok: boolean) => void) => void;
    return { calls, run: () => new Promise<boolean>((done) => create({ title: "Van", body: "Here", photos: [{ file: new File(["x"], "a.jpg"), alt: "A van" }] }, done)) };
  };
  it("whose photo did not upload is taken out again, so trying again makes no second one", async () => {
    const { calls, run } = world(async () => { throw new Error("no"); });
    expect(await run()).toBe(false);
    expect(calls).toEqual(["insert news_posts", "delete news_posts n1"]);
  });
  it("stays when its photo is in", async () => {
    const { calls, run } = world(async () => "https://img.example.org/a.jpg");
    expect(await run()).toBe(true);
    expect(calls).toEqual(["insert news_posts", "insert news_post_media", "update news_posts"]);
  });
});
