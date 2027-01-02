import type { Locator } from "@playwright/test";

// Founder, 2027-01-01: the page editor and Details "more zoomed out". Smaller to look at, never smaller to press: what an owner's tool may not do
// while it is made roomier. The preview in it is their page, made small; it is left out, because all of it is on the list beside it too.

/** Buttons under 44 px tall, and fields an iPhone would zoom in on (under 16 px), with what each is called. */
export const tooSmall = (tool: Locator) => tool.evaluate((root) => {
  const wrong: string[] = [];
  const seen = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest("[data-preview], [inert], [hidden]"); };
  const name = (e: Element) => e.getAttribute("aria-label") || (e.textContent || "").trim().slice(0, 40) || e.getAttribute("placeholder") || e.tagName;
  for (const b of root.querySelectorAll("button, [role='switch'], a[href]")) {
    // a small picture's button is its name, and reaches over the picture
    if (!seen(b) || b.closest("[data-mv2='pl-look'], [data-mv2='pl-mini'], [data-mv2='wz-grab']") || b.matches("[data-mv2='wz-grab']")) continue;
    const tall = b.getBoundingClientRect().height;
    if (tall < 43.5) wrong.push(`${name(b)}: ${Math.round(tall)} px to press`);
  }
  for (const f of root.querySelectorAll("textarea, input:not([type='checkbox'], [type='color'], [type='file'])")) if (seen(f) && parseFloat(getComputedStyle(f).fontSize) < 16) wrong.push(`${name(f)}: ${getComputedStyle(f).fontSize} letters`);
  return wrong;
});

/** How wide their page is drawn, as a share of the phone: 1 is as large as people get it. */
export const drawnAt = (stage: Locator) => stage.evaluate((room) => Math.round((room.firstElementChild!.getBoundingClientRect().width / window.innerWidth) * 100) / 100);
