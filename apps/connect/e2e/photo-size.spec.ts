import { test, expect } from "@playwright/test";
import { mockMapNetwork, openMap } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  A phone's photo is made small enough to send (src/frontend/app/photo-lib.tsx; founder, 2026-12-26: "Posting pictures doesn't yet
//  work"). The unit tests hold the rules; only a real browser can open and draw a real photo, so that is all this checks.
// ════════════════════════════════════════════════════════════════════
type Photo = { shrink: (f: File) => Promise<File>; LONGEST: number };

test("a camera photo of many megabytes comes out sharp enough for a full screen and under the smallest limit", async ({ page }) => {
  await mockMapNetwork(page);
  await openMap(page, "/?map=v2", 1);
  const out = await page.evaluate(async () => {
    // noise is the hardest picture there is to make small
    const c = document.createElement("canvas");
    c.width = 3000;
    c.height = 4000;
    const pen = c.getContext("2d")!;
    const tile = pen.createImageData(500, 500);
    for (let i = 0; i < tile.data.length; i++) tile.data[i] = i % 4 === 3 ? 255 : Math.floor(Math.random() * 256);
    for (let x = 0; x < 3000; x += 500) for (let y = 0; y < 4000; y += 500) pen.putImageData(tile, x, y);
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.95));
    const P = (window as unknown as { CCPhoto: Photo }).CCPhoto;
    const small = await P.shrink(new File([blob], "IMG_1.jpeg", { type: "image/jpeg" }));
    const seen = await createImageBitmap(small);
    return { before: blob.size, after: small.size, name: small.name, type: small.type, width: seen.width, height: seen.height, longest: P.LONGEST };
  });
  expect(out.before).toBeGreaterThan(5 * 1024 * 1024);
  expect(out.after).toBeLessThan(5 * 1024 * 1024);
  expect(out).toMatchObject({ name: "IMG_1.jpg", type: "image/jpeg", width: 1536, height: out.longest });
});
