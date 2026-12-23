// Tailwind for Connect's standalone frontend (src/frontend), compiled at build time by scripts/build-frontend.js into
// one hashed stylesheet (QA fix plan PR F1, item S3). It replaces the Tailwind Play CDN and the inline
// `tailwind.config = {...}` that index.html carried until 2026-11-25. The Play CDN was Tailwind 3.4.17, so this is too
// (pinned exactly in package.json): the same utilities, the same preflight.
//
// Every colour is a THEME TOKEN (founder, 2026-12-23: no section may ignore the light and dark look). Until then these
// were fixed light values, so every screen written with them stayed white and cream in the dark look. The tokens live in
// src/frontend/assets/map-v2.css, light and dark; the second value here is the light token again, for the moment before
// that stylesheet has loaded (themeResponsive.test.ts keeps the two in step). Never add a raw colour here or in a class.
//
// Tailwind only generates a class it can SEE in these files. Write class names whole ('bg-gold', never
// 'bg-' + tone): a name assembled at runtime would get no CSS. The Play CDN watched the live page and hid that mistake.

/** A colour class that follows the theme; `bg-card/60` mixes the token with transparent. */
const token = (name, light) => {
  const value = `var(${name}, ${light})`;
  return ({ opacityValue }) => (opacityValue === undefined || String(opacityValue).startsWith("var(") ? value : `color-mix(in srgb, ${value} calc(${opacityValue} * 100%), transparent)`);
};

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/frontend/index.html", "./src/frontend/app/**/*.jsx", "./src/frontend/*.js"],
  theme: {
    extend: {
      colors: {
        background: token("--surface-0", "#f7f4ee"),
        foreground: token("--text-1", "#0a0908"),
        card: token("--surface-1", "#ffffff"),
        "card-foreground": token("--text-1", "#0a0908"),
        popover: token("--surface-1", "#ffffff"),
        panel: token("--theme-base", "#f7f6f1"),
        primary: token("--text-1", "#0a0908"),
        "primary-foreground": token("--surface-0", "#f7f4ee"),
        secondary: token("--accent", "#f2bd22"),
        "secondary-foreground": token("--accent-contrast", "#0a0908"),
        muted: token("--surface-2", "#f5f1e8"),
        "muted-foreground": token("--text-2", "#5c5444"),
        accent: token("--accent-soft", "rgba(242, 189, 34, 0.26)"),
        "accent-foreground": token("--text-1", "#0a0908"),
        border: token("--divider", "rgba(10, 9, 8, 0.12)"),
        destructive: token("--error", "#a32d22"),
        ok: token("--ok", "#1e6b3c"),
        warn: token("--warn", "#8a4b00"),
        info: token("--info", "#1f56b0"),
        plum: token("--plum", "#6f3f8f"),
        gold: token("--accent", "#f2bd22"),
        "gold-dark": token("--accent-ink", "#836100"),
      },
      fontFamily: {
        sans: ["Plus Jakarta Sans", "ui-sans-serif", "sans-serif"],
        // Manrope: the landing/auth screen (crown mark, wordmark, slogan) and, since 2026-11-26, the headings base.css styles.
        brand: ["Manrope", "ui-sans-serif", "sans-serif"],
      },
    },
  },
};
