/**
 * A phone's photo is made small enough to send (`src/frontend/app/photo-lib.tsx`; founder, 2026-12-26: "Posting pictures doesn't yet
 * work"). The drawing itself needs a real browser: e2e/photo-size.spec.ts.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserJs } from "./support/browserJs";

type Api = { LONGEST: number; LEAVE_BYTES: number; fit: (w: number, h: number) => { width: number; height: number }; shrink: (f: File) => Promise<File> };
const win: { CCPhoto?: Api } = {};
new Function("window", browserJs(readFileSync(join(process.cwd(), "src/frontend/app/photo-lib.tsx"), "utf8")))(win);
const P = win.CCPhoto!;
const MB = 1024 * 1024;
const file = (bytes: number, type = "image/jpeg", name = "IMG 1.JPG") => { const f = new File(["x"], name, { type }); Object.defineProperty(f, "size", { value: bytes }); return f; };

let small: Blob | null;
const close = vi.fn();
const drawImage = vi.fn();
const open = vi.fn(async () => ({ width: 8000, height: 6000, close }));
beforeEach(() => {
  small = new Blob(["small"], { type: "image/jpeg" });
  [close, drawImage, open].forEach((f) => f.mockClear());
  vi.stubGlobal("createImageBitmap", open);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ fillRect: vi.fn(), drawImage } as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((give) => give(small));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("the size it is drawn at", () => {
  it("brings the longer side down to the most, and never makes one larger", () => {
    expect(P.fit(8000, 6000)).toEqual({ width: P.LONGEST, height: 1536 });
    expect(P.fit(3000, 4000)).toEqual({ width: 1536, height: P.LONGEST });
    expect(P.fit(800, 600)).toEqual({ width: 800, height: 600 });
    expect(P.fit(100000, 10)).toEqual({ width: P.LONGEST, height: 1 });
  });
});

describe("shrink", () => {
  it("gives a camera photo back as a small JPEG of the same name, the right way up", async () => {
    const out = await P.shrink(file(14 * MB));
    expect(out).toMatchObject({ name: "IMG 1.jpg", type: "image/jpeg", size: 5 });
    expect(open).toHaveBeenCalledWith(expect.any(File), { imageOrientation: "from-image" });
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 2048, 1536);
    expect(close).toHaveBeenCalled();
  });
  it("leaves a small photo, an animation and a video alone", async () => {
    for (const f of [file(P.LEAVE_BYTES), file(3 * MB, "image/gif", "a.gif"), file(30 * MB, "video/mp4", "a.mp4")]) expect(await P.shrink(f)).toBe(f);
    expect(open).not.toHaveBeenCalled();
  });
  it("gives the photo itself back when the browser cannot open it, cannot write it, or makes it no smaller", async () => {
    const f = file(6 * MB);
    open.mockRejectedValueOnce(new Error("no"));
    expect(await P.shrink(f)).toBe(f);
    small = null;
    expect(await P.shrink(f)).toBe(f);
    small = new Blob(["x"], { type: "image/png" });
    expect(await P.shrink(f)).toBe(f);
    small = new Blob(["x"], { type: "image/jpeg" });
    Object.defineProperty(small, "size", { value: 7 * MB });
    expect(await P.shrink(f)).toBe(f);
    vi.stubGlobal("createImageBitmap", undefined);
    expect(await P.shrink(f)).toBe(f);
  });
});
