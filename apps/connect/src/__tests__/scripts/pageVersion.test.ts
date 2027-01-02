/** The version of the built page (scripts/page-version.js), which src/frontend/fresh.js compares with the server's. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { versionOf, withVersion, writeVersion } from "../../../scripts/page-version";

const index = readFileSync(join(process.cwd(), "src/frontend/index.html"), "utf8");
let dest = "";
const put = (name: string, text: string) => writeFileSync(join(dest, name), text);
const read = (name: string) => readFileSync(join(dest, name), "utf8");
const tagged = (html: string) => new DOMParser().parseFromString(html, "text/html").querySelector('meta[name="cc-version"]')?.getAttribute("content");

beforeEach(() => {
  dest = mkdtempSync(join(tmpdir(), "cc-version-"));
  mkdirSync(join(dest, "screens"));
  put("index.html", index);
  put("screens/explore.html", index);
  put("config.js", "window.__CC_ENV = {};");
});
afterEach(() => rmSync(dest, { recursive: true, force: true }));

describe("the version of the page", () => {
  it("is the same in every copy of the page and in version.json", () => {
    const version = writeVersion(dest);
    expect(version).toMatch(/^[0-9a-f]{10}$/);
    expect(tagged(read("index.html"))).toBe(version);
    expect(tagged(read("screens/explore.html"))).toBe(version);
    expect(JSON.parse(read("version.json"))).toEqual({ version });
  });

  it("stays the same while nothing changed, and is another one as soon as any file does", () => {
    const before = versionOf(dest);
    expect(versionOf(dest)).toBe(before);
    put("version.json", "{}");
    expect(versionOf(dest), "its own file never counts").toBe(before);
    put("config.js", "window.__CC_ENV = { A: 1 };");
    const after = versionOf(dest);
    expect(after).not.toBe(before);
    put("new.js", "");
    expect(versionOf(dest)).not.toBe(after);
  });

  it("stops the build when the page lost its tag, so old pages never stay without a word", () => {
    expect(() => withVersion("<html></html>", "aaaaaaaaaa")).toThrow("cc-version");
  });

  it("a page run from source has no version, and viewport.js fetches fresh.js only once the page has loaded", () => {
    expect(tagged(index)).toBe("");
    const waiting: (() => void)[] = [];
    const added: { src?: string }[] = [];
    const win = { addEventListener: (name: string, then: () => void) => { if (name === "load") waiting.push(then); } };
    const doc = { createElement: () => ({}), head: { appendChild: (el: { src?: string }) => added.push(el) } };
    new Function("window", "document", "location", readFileSync(join(process.cwd(), "src/frontend/viewport.js"), "utf8"))(win, doc, { protocol: "https:" });
    expect(added).toEqual([]);
    waiting.forEach((then) => then());
    expect(added.map((el) => el.src)).toEqual(["fresh.js"]);
  });
});
