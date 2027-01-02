/**
 * The plain legal pages (src/frontend/legal/, served at /privacy, /terms and /data-deletion; Connected accounts, Phase 2).
 * Meta's and TikTok's reviews read them, so they are static HTML that needs no JavaScript. What this pins down: they are
 * final (founder approved them and gave the contact address, 2026-12-20: no draft line, no noindex), carry no inline
 * script (the CSP allows none), name no email address but the one public contact address, link only to their siblings
 * with relative links (so the base path works) or to that address, and the data-deletion page shows a confirmation code
 * only as text, only when it has the expected shape.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { copyrightLine, withCopyright } from "../../../scripts/copyright";
import words from "../../../config/search-words.json";

const dir = join(process.cwd(), "src/frontend/legal");
const read = (f: string) => readFileSync(join(dir, f), "utf8");
const PAGES = ["privacy.html", "terms.html", "data-deletion.html"];
/** The one contact address the founder chose for the legal pages (2026-12-20). It is public on the site anyway. */
const CONTACT = "citizensecosystem@gmail.com";

describe("the legal pages", () => {
  it.each(PAGES)("%s is final and indexable, names the contact address, with no inline script or style and no other email address", (file) => {
    const html = read(file);
    expect(html).toMatch(/^<!DOCTYPE html>/);
    expect(html).not.toContain('class="draft"');
    expect(html).not.toMatch(/noindex|contact address:|draft of/i);
    expect(html).toMatch(/last updated \d{1,2} [A-Z][a-z]+ 20\d\d/);
    expect(html).toContain(`<a href="mailto:${CONTACT}">${CONTACT}</a>`);
    if (file !== "data-deletion.html") expect(html).toContain("Kingdom Expression"); // who runs Connect, as Meta verifies it
    expect(html).toContain('<link rel="stylesheet" href="legal/legal.css">');
    expect(html).not.toMatch(/<script(?![^>]*\ssrc="legal\/legal\.js")/);
    expect(html).not.toMatch(/\sstyle=|<style|\son[a-z]+=/i);
    for (const [email] of html.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/g)) expect(email).toBe(CONTACT);
    for (const [, href] of html.matchAll(/href="([^"]+)"/g)) expect(href === `mailto:${CONTACT}` || /^(\.\/|privacy|terms|data-deletion|legal\/legal\.css|legal\/credits\.html|icons\/icon-192\.png)$/.test(href), href).toBe(true);
  });

  it("the privacy policy says what is read from connected accounts, that it is encrypted, and how to delete it", () => {
    const html = read("privacy.html");
    expect(html).toMatch(/encrypted/);
    expect(html).toMatch(/never post for you/);
    expect(html).toContain('href="data-deletion"');
    expect(html).toMatch(/Information Regulator/);
  });

  it("the privacy policy covers what Meta asks every policy to disclose: data collected automatically, cookies, who handles it and how long", () => {
    const html = read("privacy.html");
    expect(html).toMatch(/<strong>Technical information:<\/strong>/);
    expect(html).toContain("<h2>Cookies</h2>");
    expect(html).toContain("<h2>How long we keep it</h2>");
    for (const provider of ["Supabase", "Vercel", "Upstash", "Resend", "MapTiler"]) expect(html, provider).toContain(`<strong>${provider}:</strong>`);
  });

  it("the sign-in screen shows Privacy and Terms without opening a menu (TikTok's review looks for them)", () => {
    const auth = readFileSync(join(process.cwd(), "src/frontend/app/auth.tsx"), "utf8");
    expect(auth).toContain("legalLink('/privacy', 'Privacy')");
    expect(auth).toContain("legalLink('/terms', 'Terms')");
  });

  it("the app opens them at their own address: under /legal/ their styles and links point nowhere", () => {
    const app = join(process.cwd(), "src/frontend/app");
    for (const file of readdirSync(app)) expect(readFileSync(join(app, file), "utf8"), file).not.toMatch(/\/legal\/(privacy|terms|data-deletion)\.html/);
  });

  it("TikTok is covered too: the privacy policy, the deletion page (with TikTok's own way to remove us) and the terms", () => {
    expect(read("privacy.html")).toMatch(/<strong>TikTok:<\/strong> you log in at TikTok/);
    expect(read("privacy.html")).toMatch(/We do not keep pictures from TikTok/);
    expect(read("data-deletion.html")).toContain("<h2>TikTok</h2>");
    expect(read("data-deletion.html")).toMatch(/Apps and services permissions/);
    expect(read("terms.html")).toMatch(/Instagram and TikTok have their own terms/);
  });
});

describe("the copyright line", () => {
  const at = (iso: string) => new Date(iso);

  it("names the owner and today's year, where the business is: South Africa turns the year two hours before UTC", () => {
    expect(copyrightLine(words, at("2026-12-31T21:59:00Z"))).toBe(`\u00a9 2026 ${words.owner}`);
    expect(copyrightLine(words, at("2026-12-31T22:00:00Z"))).toBe(`\u00a9 2027 ${words.owner}`);
    expect(words.copyright.line).not.toMatch(/\d/); // the year is never typed in
  });

  it.each([...PAGES, "credits.html"])("%s gets it at the foot, and the page that outlives its year moves on by itself", (file) => {
    const built = withCopyright(read(file), words, at("2001-06-01T00:00:00Z"));
    document.body.innerHTML = built.replace(/^[\s\S]*<body>|<\/body>[\s\S]*$/g, "");
    const line = document.querySelector("main > .copyright:last-child")!;
    expect(line.textContent).toBe(copyrightLine(words, at("2001-06-01T00:00:00Z")));
    expect(read(file)).toMatch(/<script src="(legal\/)?legal\.js"><\/script>/);
    vi.useFakeTimers({ now: at("2031-06-01T00:00:00Z") });
    new Function(read("legal.js"))();
    vi.useRealTimers();
    expect(line.textContent).toBe(`\u00a9 2031 ${words.owner}`);
  });

  it("a year ahead of the visitor's clock stays, and a page that lost its foot fails the build", () => {
    document.body.innerHTML = "<span data-year>9999</span>";
    new Function(read("legal.js"))();
    expect(document.body.textContent).toBe("9999");
    expect(() => withCopyright("<main></main>", words)).toThrow(/must hold/);
  });

  it("the terms say what stays a Contributor's, what is ours, and how to report copied work", () => {
    const html = read("terms.html");
    expect(html).toContain("<h2>Who owns what</h2>");
    expect(html).toMatch(/What you add stays yours/);
    expect(html).toContain(`belong to ${words.owner}`);
    expect(html).toContain("<h2>If someone copied your work</h2>");
  });
});

describe("the confirmation code on /data-deletion", () => {
  const run = (search: string) => {
    document.body.innerHTML = read("data-deletion.html").replace(/^[\s\S]*<body>|<\/body>[\s\S]*$/g, "");
    window.history.replaceState(null, "", `/data-deletion${search}`);
    new Function(read("legal.js"))();
    return { box: document.getElementById("received")!, code: document.getElementById("code")! };
  };
  beforeEach(() => window.history.replaceState(null, "", "/"));

  it("shows a well-formed code, as text", () => {
    const { box, code } = run("?code=AbC_12-x");
    expect(box.hidden).toBe(false);
    expect(code.textContent).toBe("AbC_12-x");
  });

  it("shows nothing for a missing or odd code (never markup)", () => {
    for (const q of ["", "?code=", "?code=%3Cimg%20src%3Dx%3E", `?code=${"a".repeat(40)}`]) {
      const { box, code } = run(q);
      expect(box.hidden, q).toBe(true);
      expect(code.textContent, q).toBe("");
      expect(document.querySelector("#received img")).toBeNull();
    }
  });
});
