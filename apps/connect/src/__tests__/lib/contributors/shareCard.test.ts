import { describe, expect, it } from "vitest";
import { oneLine, shareHtml, shareImage } from "@/lib/contributors/shareCard";

describe("the card of a shared link", () => {
  it("cannot be broken out of by a name or by words", () => {
    const html = shareHtml({ title: `"><script>x</script>`, words: `Tea & 'cake' <b>`, image: "https://a.example/x.jpg?a=1&b=2", wide: true, url: "https://a.example/c/x" });
    const page = new DOMParser().parseFromString(html, "text/html");
    expect(page.querySelectorAll("script, b, [content='']")).toHaveLength(0);
    expect(page.body.children).toHaveLength(2);
    const meta = (k: string) => page.querySelector(`meta[property='${k}'],meta[name='${k}']`)?.getAttribute("content");
    expect(meta("og:title")).toBe(`"><script>x</script>`);
    expect(meta("og:description")).toBe(`Tea & 'cake' <b>`);
    expect(meta("og:image")).toBe("https://a.example/x.jpg?a=1&b=2");
    expect(meta("twitter:card")).toBe("summary_large_image");
  });
  it("says nothing about a picture or words that are not there", () => {
    const html = shareHtml({ title: "Hope", words: "", image: "", wide: false, url: "https://a.example" });
    expect(html).not.toMatch(/og:image|og:description|<p>/);
  });
  it("cuts long words at a word", () => {
    expect(oneLine("  one\n two ")).toBe("one two");
    expect(oneLine("alpha beta gamma", 12)).toBe("alpha beta\u2026");
    expect(oneLine(null)).toBe("");
  });
  it("sends our own uploads at the size a link needs, and no picture that is not https", () => {
    const own = "https://db.example/storage/v1/object/public/event-images/a.jpg";
    expect(shareImage(own, "https://site.example/x", "https://db.example/")).toBe(`https://site.example/x/_next/image?url=${encodeURIComponent(own)}&w=1200&q=75`);
    expect(shareImage("https://else.example/a.jpg", "https://site.example", "https://db.example")).toBe("https://else.example/a.jpg");
    for (const bad of ["http://a.example/x.jpg", "javascript:alert(1)", "data:x", "", null]) expect(shareImage(bad, "https://s.example", undefined)).toBe("");
  });
});
