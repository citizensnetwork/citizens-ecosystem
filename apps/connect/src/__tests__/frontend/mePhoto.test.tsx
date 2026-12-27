/**
 * A profile picture and an @name (src/frontend/app/me-photo.tsx, me-edit.tsx): what a press on the picture opens, where a new one
 * stands in its frame and which part of it is kept, and the names offered to somebody.
 */
import React from "react";
import ReactDOM from "react-dom";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { browserJs } from "./support/browserJs";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const w = window as Any;
const load = (file: string) => new Function("window", "React", "ReactDOM", "document", browserJs(readFileSync(join(process.cwd(), "src/frontend/app", file), "utf8")))(window, React, ReactDOM, document);
const q = (s: string) => document.querySelector(s) as HTMLElement | null;
beforeAll(() => {
  w.WORLD = { term: () => "Citizen", t: (k: string) => k };
  w.Icon = function Icon() { return null; };
  w.UI = { safeUrl: (u: string) => (/^https:/.test(u || "") ? u : "") };
  w.useBackGuard = () => {};
  ["routes.tsx", "map-v2-strings.tsx", "map-v2-time.tsx", "later.tsx", "me-identity.tsx", "me-person.tsx", "me-photo.tsx", "me-edit.tsx"].forEach(load);
  w.MapV2Sheet = { Moments: function Moments({ moments }: Any) { return React.createElement("ul", null, moments.map((m: Any) => React.createElement("li", { key: m.id }, m.body))); } };
});
afterEach(cleanup);

const E = () => w.MeEdit;
const FRAME = { w: 390, h: 260 };
const WIDE = { w: 1560, h: 520 };       // fills the frame's height, with 195 px spare on either side
const TALL = { w: 780, h: 1560 };       // fills its width, with 260 px spare above and below
const MIDDLE = { x: 0, y: 0, zoom: 1 };

describe("a picture in its frame", () => {
  it("moves only as far as it still fills it", () => {
    expect(E().held(WIDE, FRAME, { x: 900, y: 50, zoom: 1 }, "cover", 0)).toMatchObject({ x: 195, y: 0 });
    expect(E().held(TALL, FRAME, { x: -40, y: -999, zoom: 1 }, "cover", 0)).toMatchObject({ x: 0, y: -260 });
    // closer in, it moves both ways
    expect(E().held(TALL, FRAME, { x: -40, y: 30, zoom: 2 }, "cover", 0)).toMatchObject({ x: -40, y: 30, zoom: 2 });
  });

  it("settles on each centre line when it comes near, and not from further away", () => {
    expect(E().held(WIDE, FRAME, { x: E().SNAP, y: 0, zoom: 2 }, "cover", E().SNAP).x).toBe(0);
    expect(E().held(WIDE, FRAME, { x: E().SNAP + 1, y: 0, zoom: 2 }, "cover", E().SNAP).x).toBe(E().SNAP + 1);
    expect(E().held(WIDE, FRAME, { x: 60, y: -4, zoom: 2 }, "cover", E().SNAP)).toMatchObject({ x: 60, y: 0 });
  });

  it("is never smaller than its frame, except a logo, which can be seen whole", () => {
    expect(E().held(WIDE, FRAME, { x: 0, y: 0, zoom: 0.1 }, "cover", 0).zoom).toBe(1);
    expect(E().held(WIDE, { w: 260, h: 260 }, { x: 0, y: 0, zoom: 0.1 }, "logo", 0).zoom).toBeCloseTo(520 / 1560);
  });
});

describe("the part that is kept", () => {
  /** What a page shows of it: every page fills its own frame from the middle (object-fit: cover). */
  const shown = (part: Any, frame: Any) => { const by = Math.max(frame.w / part.w, frame.h / part.h); return { x: part.x + part.w / 2 - frame.w / by / 2, y: part.y + part.h / 2 - frame.h / by / 2, w: frame.w / by, h: frame.h / by }; };

  it.each([["a tall one", TALL, { x: 0, y: 120, zoom: 1 }], ["a wide one", WIDE, { x: -90, y: 0, zoom: 1 }], ["closer in", TALL, { x: 60, y: -150, zoom: 2 }], ["at its edge", TALL, { x: 0, y: 260, zoom: 1 }]])("shows on Me exactly what stood in the frame: %s", (_n, pic, at) => {
    const by = E().fills(pic, FRAME) * at.zoom;
    const want = { x: pic.w / 2 - at.x / by - FRAME.w / by / 2, y: pic.h / 2 - at.y / by - FRAME.h / by / 2, w: FRAME.w / by, h: FRAME.h / by };
    const part = E().cut(pic, FRAME, at, "cover");
    const got = shown(part, FRAME) as Record<string, number>;
    for (const k of ["x", "y", "w", "h"] as const) expect(got[k], k).toBeCloseTo(want[k], 4);
    // and nothing is asked of the picture that it does not have
    expect(part.x).toBeGreaterThanOrEqual(-0.001);
    expect(part.y).toBeGreaterThanOrEqual(-0.001);
    expect(part.x + part.w).toBeLessThanOrEqual(pic.w + 0.001);
    expect(part.y + part.h).toBeLessThanOrEqual(pic.h + 0.001);
  });

  it("keeps what lies above and below a cover for the pages that show it taller, with the same middle", () => {
    const part = E().cut(TALL, FRAME, { x: 0, y: 120, zoom: 1 }, "cover");
    expect(part.h).toBeGreaterThan(520);
    const taller = shown(part, { w: 390, h: 390 });
    expect(taller.y + taller.h / 2).toBeCloseTo(TALL.h / 2 - 240);
  });

  it("is just the frame for a face", () => {
    expect(E().cut(WIDE, { w: 260, h: 260 }, MIDDLE, "face")).toEqual({ x: 520, y: 0, w: 520, h: 520 });
  });
});

describe("the names somebody is offered", () => {
  it("come from their own name, what they typed and where they live, and all of them can be kept", () => {
    const ideas = E().ideasFor("Thandi van Wyk", "thandi", "Hatfield, Pretoria");
    expect(ideas).toContain("thandiwyk");
    expect(ideas).toContain("thandi_hatfield");
    for (const x of ideas) expect(w.CC_ROUTES.isHandle(x), x).toBe(true);
    expect(new Set(ideas).size).toBe(ideas.length);
    expect(ideas).not.toContain("thandi");
  });

  it("read letters with accents, and are none when nothing fits", () => {
    expect(E().ideasFor("Zoë Müller", "", "")[0]).toBe("zoemuller");
    expect(E().ideasFor("", "", "")).toEqual([]);
  });
});

describe("the box for an @name", () => {
  let taken: string[];
  let app: Any;
  beforeEach(() => {
    taken = ["grace"];
    w.CC_SUPABASE = { from: () => ({ select: () => ({ in: async (_c: string, names: string[]) => ({ data: names.filter((n) => taken.includes(n)).map((handle) => ({ handle })), error: null }) }) }) };
    app = { realUser: { id: "u1" }, user: { name: "Grace Walker" }, myProfileMeta: { handle: "gracie", discoverable: true }, myDetails: { homeArea: "" }, saveProfile: vi.fn((_f: Any, done: Any) => done(true)) };
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());
  const open = async () => { const back = vi.fn(); await act(async () => { render(React.createElement(w.MeUsername, { app, onBack: back })); }); return back; };
  const type = async (value: string) => { fireEvent.change(q(".me-at input")!, { target: { value } }); await act(async () => { await vi.advanceTimersByTimeAsync(500); }); };
  const save = () => screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;

  it("says when a name is taken, offers free ones, and keeps the one that is free", async () => {
    const back = await open();
    expect(save().disabled).toBe(true);                       // nothing has changed yet
    await type("grace");
    expect(q("[data-says]")!.textContent).toBe("Somebody has that one");
    expect(save().disabled).toBe(true);
    fireEvent.click(q("[data-ideas] button")!);
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect((q(".me-at input") as HTMLInputElement).value).toBe("gracewalker");
    expect(q("[data-says]")!.textContent).toBe("It\u2019s free");
    expect(q("[data-old]")!.textContent).toContain("@gracie");
    fireEvent.click(save());
    expect(app.saveProfile).toHaveBeenCalledWith({ handle: "gracewalker" }, expect.any(Function));
    expect(back).toHaveBeenCalled();
  });

  it("never asks about a name that could not be kept", async () => {
    await open();
    await type("ab");
    expect(q("[data-says]")!.textContent).toBe("At least 3 characters");
    await type("gr!ce");
    expect(q("[data-says]")!.textContent).toBe("Only letters a to z, numbers and _");
    expect(save().disabled).toBe(true);
  });

  it("stays open when it could not be kept", async () => {
    app.saveProfile = vi.fn((_f: Any, done: Any) => done(false));
    const back = await open();
    await type("gracewalker");
    fireEvent.click(save());
    expect(back).not.toHaveBeenCalled();
  });
});

describe("a press on somebody's picture", () => {
  const moment = { id: "m1", body: "First rain", created_at: new Date().toISOString() };
  const base = { name: "Grace Walker", photo: "https://example.org/g.jpg", ownerId: "u9", onBack: () => {} };
  const show = (more: Any) => render(React.createElement(w.MePhoto.FaceSheet, { ...base, ...more }));

  it("asks for the Moment or the picture while one is up, and each can be gone back from", () => {
    const seen = vi.fn();
    show({ moments: [moment], onSeen: seen });
    expect(seen).not.toHaveBeenCalled();
    fireEvent.click(q("[data-face-do='moment']")!);
    expect(q("[data-face='moment']")!.textContent).toContain("First rain");
    expect(seen).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.click(q("[data-face-do='photo']")!);
    expect(q("[data-face='photo'] img")!.getAttribute("src")).toBe(base.photo);
    expect(q("[data-face-do='change']")).toBeNull();          // it is not theirs to change
  });

  it("shows the picture at once when nothing is up, and the Moment when there is no picture", () => {
    show({ moments: [] });
    expect(q("[data-face='photo']")).not.toBeNull();
    cleanup();
    show({ moments: [moment], photo: "" });
    expect(q("[data-face='moment']")).not.toBeNull();
  });

  it("opens their own with its options, and lets them change the picture", () => {
    const onMoment = vi.fn();
    const onChange = vi.fn();
    show({ moments: [moment], onMoment, onChange });
    fireEvent.click(q("[data-face-do='moment']")!);
    expect(onMoment).toHaveBeenCalledWith(moment);
    fireEvent.click(q("[data-face-do='photo']")!);
    fireEvent.click(screen.getByRole("button", { name: "Change picture" }));
    expect(onChange).toHaveBeenCalled();
  });
});

describe("a new picture on its way in", () => {
  const file = (type: string) => new File(["x"], "pic", { type });
  const setup = (save: Any) => {
    const toast = vi.fn();
    URL.createObjectURL = () => "blob:pic";
    URL.revokeObjectURL = () => {};
    function Host() { const p = w.MePhoto.usePhoto({ shape: "face", toast, save }); return React.createElement("div", null, p.picker, p.sheet ? React.createElement(w.MePhoto.Over, null, p.sheet) : null); }
    render(React.createElement(Host));
    return { toast, pick: (type: string) => act(async () => { fireEvent.change(q("[data-photo-pick]")!, { target: { files: [file(type)] } }); }) };
  };

  it("is not sent until it is saved, and Cancel leaves everything as it was", async () => {
    const save = vi.fn(async () => true);
    const { pick } = setup(save);
    await pick("image/jpeg");
    expect(q("[data-overlay] .me-place")).not.toBeNull();        // over whatever is open, the portal's own dialogs too
    fireEvent.click(q("[data-place='cancel']")!);
    expect(q(".me-place")).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });

  it("goes as it is when this browser cannot draw it, or when cutting it would stop it moving", async () => {
    const save = vi.fn<(f: File) => Promise<boolean>>(async () => true);
    const { pick } = setup(save);
    await pick("image/heic");
    await act(async () => { fireEvent.error(q(".me-place-pic img")!); });
    expect(save).toHaveBeenCalledTimes(1);
    await pick("image/gif");
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls.map(([f]) => f.type)).toEqual(["image/heic", "image/gif"]);
    expect(q(".me-place")).toBeNull();
  });

  it("says why when it could not be kept", async () => {
    const { pick, toast } = setup(vi.fn(async () => { throw new Error("Image must be smaller than 15 MB."); }));
    await pick("image/gif");
    expect(toast).toHaveBeenCalledWith("Image must be smaller than 15 MB.", "red");
  });
});
