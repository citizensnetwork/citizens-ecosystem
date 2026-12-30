/** Types for scripts/search-head.js (plain CommonJS, shared by the build and the server). */
export interface SearchHead {
  title: string;
  description: string;
  /** What a shared link says before it is opened, when that is not the title and the description. */
  shared?: { title: string; description: string };
  /** The page's one public address; "" for a page that has none. */
  url: string;
  /** An https picture, "" for none. `wide`: a photo, so a shared link may draw it large. */
  image: string;
  wide: boolean;
  noindex?: boolean;
  siteName: string;
  jsonLd?: object[];
}
export declare function escapeHtml(s: string): string;
export declare function headHtml(head: SearchHead): string;
export declare function jsonLdTag(data: object): string;
export declare function readingHtml(reading: { heading: string; lines?: string[]; links?: { name: string; href: string }[] }): string;
export declare function screenPages(
  html: string,
  words: typeof import("../config/search-words.json"),
  at: { site: string; prefix: string; siteName: string; image: string },
): Record<string, string>;
export declare function withHead(html: string, head: SearchHead): string;
export declare function withReading(html: string, reading: string): string;
