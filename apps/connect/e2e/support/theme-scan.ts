import type { Page } from "@playwright/test";

// ════════════════════════════════════════════════════════════════════
//  Does a screen follow the light and dark look? (founder, 2026-12-23)
//  Reads every element on screen: in the dark look, no large light
//  surface; in either look, no words too faint for what is behind them.
//  A photo or a gradient behind words is skipped: its colour is not
//  something a stylesheet can say.
// ════════════════════════════════════════════════════════════════════

export type Finding = { why: "light surface" | "faint words"; what: string; detail: string };

/** Things that keep their own colours in both looks, on purpose. */
const FIXED = ["canvas", "img", "video", "iframe", ".maplibregl-map", "[data-mv2='qr']", "[data-mv2='pin']", "[data-mv2='logo']", "[data-mv2='cp-logo']"].join(",");

export async function setLook(page: Page, look: "light" | "dark") {
  await page.addInitScript((v) => {
    try {
      localStorage.setItem("citizens-theme", v);
    } catch {
      /* private mode */
    }
  }, look);
}

export async function scanTheme(page: Page, within = "body"): Promise<Finding[]> {
  return page.evaluate(
    ({ within, fixed }) => {
      type C = [number, number, number, number];
      const read = (v: string): C | null => {
        let m = /^rgba?\(([^)]+)\)$/.exec(v);
        if (m) {
          const p = m[1].split(/[\s,/]+/).map(Number);
          return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
        }
        m = /^color\(srgb ([^)]+)\)$/.exec(v);
        if (m) {
          const p = m[1].split(/[\s/]+/).map(Number);
          return [p[0] * 255, p[1] * 255, p[2] * 255, p.length > 3 ? p[3] : 1];
        }
        return null;
      };
      const over = (a: C, b: C): C => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1) as C;
      const lum = (c: C) => {
        const v = c
          .slice(0, 3)
          .map((x) => x / 255)
          .map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
        return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
      };
      const name = (e: Element) => {
        const mark = [...e.attributes]
          .filter((a) => /^data-(mv2|me|portal|cc|testid|screen|screen-label|lp)$/.test(a.name))
          .map((a) => `[${a.name}='${a.value}']`)
          .join("");
        return e.tagName.toLowerCase() + mark + (typeof e.className === "string" && e.className ? "." + e.className.split(/\s+/).slice(0, 14).join(".") : "");
      };
      /** What is painted behind an element, or null when a picture or a gradient is. */
      const behind = (start: Element | null): C | null => {
        const layers: C[] = [];
        for (let e = start; e; e = e.parentElement) {
          const s = getComputedStyle(e);
          if (s.backgroundImage !== "none") return null;
          const c = read(s.backgroundColor);
          if (c && c[3] > 0) {
            layers.push(c);
            if (c[3] >= 0.99) break;
          }
          if (s.position === "fixed" && !layers.some((l) => l[3] >= 0.99) && e.parentElement)
            return layers.length && layers.reduce((t, l) => t + l[3], 0) > 0.8 ? layers.reduceRight((b, l) => over(l, b), [127, 127, 127, 1] as C) : null;
        }
        if (!layers.some((l) => l[3] >= 0.99)) return null;
        return layers.reduceRight((b, l) => over(l, b), [255, 255, 255, 1] as C);
      };
      const dark = document.documentElement.getAttribute("data-theme") === "dark";
      const out: { why: "light surface" | "faint words"; what: string; detail: string }[] = [];
      const seen = new Set<string>();
      const add = (why: "light surface" | "faint words", e: Element, detail: string) => {
        const k = why + name(e) + detail;
        if (seen.has(k)) return;
        seen.add(k);
        out.push({ why, what: name(e), detail });
      };
      for (const e of document.querySelectorAll(within + " *")) {
        if (e.closest(fixed)) continue;
        const s = getComputedStyle(e);
        const r = e.getBoundingClientRect();
        if (!r.width || !r.height || s.visibility === "hidden" || Number(s.opacity) === 0) continue;
        const bg = read(s.backgroundColor);
        if (dark && bg && bg[3] > 0.35 && r.width * r.height > 900) {
          const [mx, mn] = [Math.max(bg[0], bg[1], bg[2]), Math.min(bg[0], bg[1], bg[2])];
          if (lum(bg) > 0.55 && mx - mn < 70) add("light surface", e, s.backgroundColor); // the gold (a strong colour) is meant
        }
        if (dark && s.backgroundImage.includes("gradient") && r.width * r.height > 900) {
          const stops = [...s.backgroundImage.matchAll(/rgba?\([^)]+\)|color\(srgb [^)]+\)/g)].map((m) => read(m[0])).filter((c): c is C => !!c && c[3] > 0.6);
          if (stops.length && stops.every((c) => lum(c) > 0.55 && Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) < 90)) add("light surface", e, s.backgroundImage.slice(0, 90));
        }
        const words = [...e.childNodes]
          .filter((n) => n.nodeType === 3 && (n.textContent || "").trim().length > 1)
          .map((n) => (n.textContent || "").trim())
          .join(" ");
        const field = (e as HTMLInputElement).placeholder && !(e as HTMLInputElement).value ? "" : (e as HTMLInputElement).value && /INPUT|TEXTAREA|SELECT/.test(e.tagName) ? "field" : "";
        if (!words && !field) continue;
        if (e.closest(":disabled,[aria-disabled='true']")) continue;
        let shown = 1;
        for (let p: Element | null = e; p; p = p.parentElement) shown *= Number(getComputedStyle(p).opacity);
        if (shown < 0.5) continue;
        const ink = read(s.color);
        const base = behind(e);
        if (!ink || !base) continue;
        const fg = over([ink[0], ink[1], ink[2], ink[3] * shown], base);
        const [a, b] = [lum(fg), lum(base)];
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        const size = parseFloat(s.fontSize);
        const need = size >= 24 || (size >= 18.6 && Number(s.fontWeight) >= 700) ? 3 : 4.5;
        if (ratio < need - 0.05) add("faint words", e, `${ratio.toFixed(2)} for "${words.slice(0, 30)}"`);
      }
      return out;
    },
    { within, fixed: FIXED },
  );
}
