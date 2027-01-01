/**
 * The strict Content-Security-Policy (QA fix plan PR F3, 2026-11-25; QA finding CCQA-0007: the CSP allowed inline
 * scripts broadly). The frontend is static HTML, so per-request nonces are impossible: the page carries no inline
 * script and no inline <style> element at all, and the policy allows scripts and stylesheets from this origin only.
 *
 * It shipped as `Content-Security-Policy-Report-Only` for a week (founder, 2026-11-25) and is the enforced
 * `Content-Security-Policy` since 2026-12-02; what it blocks goes to /api/csp-report. This file fails if
 * 'unsafe-inline', eval or a host comes back into script-src, or if a second, looser policy reappears beside it.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

type Header = { key: string; value: string };
type Config = { headers?: () => Promise<{ source: string; headers: Header[] }[]> };

const ENV = "NEXT_PUBLIC_BASE_PATH";
const saved = process.env[ENV];
afterEach(() => {
  if (saved === undefined) delete process.env[ENV];
  else process.env[ENV] = saved;
  vi.resetModules();
});

async function headers(basePath: string | undefined): Promise<Header[]> {
  if (basePath === undefined) delete process.env[ENV];
  else process.env[ENV] = basePath;
  vi.resetModules();
  const config = (await import("../../../next.config")).default as Config;
  return (await config.headers!())[0].headers;
}

/** A policy as { directive: [sources] }. */
function directives(policy: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const part of policy.split(";")) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name) out[name] = sources;
  }
  return out;
}

const valueOf = (list: Header[], key: string) => list.find((h) => h.key === key)?.value ?? "";

describe("the strict policy", () => {
  for (const basePath of [undefined, "/citizens/connect"]) {
    const prefix = basePath ?? "";
    it(`allows scripts and stylesheets from this origin only, with no 'unsafe-inline' or eval (base path ${JSON.stringify(basePath)})`, async () => {
      const list = await headers(basePath);
      const strict = directives(valueOf(list, "Content-Security-Policy"));
      expect(strict["script-src"]).toEqual(["'self'"]);
      expect(strict["style-src-elem"]).toEqual(["'self'"]);
      // React and MapLibre set element styles: only the style ATTRIBUTE may be inline
      expect(strict["style-src-attr"]).toEqual(["'unsafe-inline'"]);
      expect(strict["object-src"]).toEqual(["'none'"]);
      expect(strict["base-uri"]).toEqual(["'self'"]);
      expect(strict["frame-ancestors"]).toEqual(["'none'"]);
      for (const name of ["script-src", "script-src-elem", "script-src-attr", "style-src-elem", "font-src"]) {
        for (const source of strict[name] ?? []) {
          expect(source, `${name} ${source}`).not.toMatch(/unsafe-inline|unsafe-eval|unsafe-hashes|https?:|\*/);
        }
      }
      // violations are reported to our own endpoint, under the base path
      expect(strict["report-uri"]).toEqual([`${prefix}/api/csp-report`]);
      expect(strict["report-to"]).toEqual(["csp"]);
      expect(valueOf(list, "Reporting-Endpoints")).toBe(`csp="${prefix}/api/csp-report"`);
    });
  }

  it("is the one policy the page gets: enforced, with no Report-Only copy beside it", async () => {
    for (const basePath of [undefined, "/citizens/connect"]) {
      const list = await headers(basePath);
      expect(list.filter((h) => h.key === "Content-Security-Policy")).toHaveLength(1);
      expect(valueOf(list, "Content-Security-Policy-Report-Only")).toBe("");
    }
  });

  it("keeps the hosts images, media and connections need", async () => {
    const policy = directives(valueOf(await headers(undefined), "Content-Security-Policy"));
    expect(policy["img-src"]).toEqual(expect.arrayContaining(["'self'", "https://xyiajtrvhlxaeplsiajj.supabase.co", "https://api.maptiler.com"]));
    expect(policy["connect-src"]).toEqual(expect.arrayContaining(["'self'", "wss://xyiajtrvhlxaeplsiajj.supabase.co"]));
    expect(policy["worker-src"]).toEqual(["'self'", "blob:"]);
    expect(policy["form-action"]).toEqual(["'self'"]);
  });

  it("lets YouTube thumbnails in as images only (connected accounts, migration 209)", async () => {
    const policy = directives(valueOf(await headers(undefined), "Content-Security-Policy"));
    expect(policy["img-src"]).toContain("https://i.ytimg.com");
    for (const d of ["script-src", "connect-src", "media-src", "worker-src"]) {
      expect((policy[d] ?? []).some((v) => /ytimg|youtube|googleapis/.test(v))).toBe(false);
    }
  });

  it("frames the four players of connected accounts and nothing else (founder, 2027-01-01: videos play inside Connect)", async () => {
    const policy = directives(valueOf(await headers(undefined), "Content-Security-Policy"));
    expect(policy["frame-src"]).toEqual(["https://www.youtube-nocookie.com", "https://www.facebook.com", "https://www.instagram.com", "https://www.tiktok.com"]);
  });

  it("lets Instagram and Facebook pictures and videos in, from their media hosts only, and never a script or a connection (migrations 210, 239)", async () => {
    const policy = directives(valueOf(await headers(undefined), "Content-Security-Policy"));
    expect(policy["img-src"]).toEqual(expect.arrayContaining(["https://*.cdninstagram.com", "https://*.fbcdn.net"]));
    expect(policy["media-src"]).toEqual(expect.arrayContaining(["https://*.cdninstagram.com", "https://*.fbcdn.net"]));
    // Never the bare (or any wider) Meta domains.
    expect(policy["img-src"].concat(policy["media-src"]).some((v) => /^https:\/\/\*\.(facebook|instagram)\.com$|^\*$/.test(v))).toBe(false);
    for (const d of ["script-src", "connect-src", "worker-src", "default-src"]) {
      expect((policy[d] ?? []).some((v) => /cdninstagram|fbcdn|facebook|instagram/.test(v))).toBe(false);
    }
  });

  it("allows no eval in development either", async () => {
    vi.stubEnv("NODE_ENV", "development");
    try {
      const policy = directives(valueOf(await headers(undefined), "Content-Security-Policy"));
      expect(policy["script-src"]).toEqual(["'self'"]);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("the page itself needs no inline code", () => {
  const FRONTEND = join(process.cwd(), "src/frontend");
  const index = readFileSync(join(FRONTEND, "index.html"), "utf8");
  const page = new DOMParser().parseFromString(index, "text/html");

  it("index.html has no inline script, no <style> element and no inline event handler", () => {
    for (const script of Array.from(page.scripts)) {
      // a text/babel tag is the build's input, replaced by the hashed bundle; every other script names a file
      if (script.getAttribute("type") === "text/babel") continue;
      expect(script.getAttribute("src"), script.outerHTML.slice(0, 80)).toBeTruthy();
      expect(script.textContent?.trim()).toBe("");
    }
    expect(page.querySelectorAll("style")).toHaveLength(0);
    const handlers = Array.from(page.querySelectorAll("*")).flatMap((el) =>
      Array.from(el.attributes).filter((a) => /^on/i.test(a.name)).map((a) => `${el.tagName} ${a.name}`),
    );
    expect(handlers).toEqual([]);
    expect(index).not.toMatch(/javascript:/i);
  });

  it("no screen renders a <style> element or sets an on* attribute from a string", () => {
    const app = join(FRONTEND, "app");
    for (const file of readdirSync(app).filter((f) => f.endsWith(".tsx"))) {
      const code = readFileSync(join(app, file), "utf8");
      expect(code, file).not.toMatch(/<style[\s>]|createElement\(\s*['"]style['"]/);
      expect(code, file).not.toMatch(/setAttribute\(\s*['"]on[a-z]+['"]/);
      expect(code, file).not.toMatch(/\beval\(|new Function\(/);
    }
  });
});
