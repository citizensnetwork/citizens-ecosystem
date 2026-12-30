/**
 * What a shared link shows before anybody opens it: a name, a few words and a picture.
 * ----------------------------------------------------------------
 * The apps that draw that (WhatsApp, Facebook, X, Slack, Telegram ...) read a page without running its scripts, and Connect's page is the
 * same file for every address, so a link to an organisation used to look like a link to the app. next.config.ts sends those readers, by
 * the name they give themselves, to /api/share; everybody else gets the page.
 */

/** The names the readers give themselves. A search engine is not one of them: it gets the page like a person does. */
export const LINK_READERS = [
  "WhatsApp", "facebookexternalhit", "Facebot", "meta-externalagent", "Twitterbot", "LinkedInBot", "TelegramBot", "Slackbot", "Slack-ImgProxy",
  "Discordbot", "SkypeUriPreview", "Pinterestbot", "redditbot", "Iframely", "vkShare", "Viber",
];
/** The same as a pattern for the whole user-agent header, as next.config.ts asks for it. */
export const LINK_READER_PATTERN = `.*(?:${LINK_READERS.join("|")}).*`;

export interface ShareCard {
  title: string;
  words: string;
  /** Absolute https address of a photo or a logo; "" for none. `wide`: it is a photo, so the reader may draw it large. */
  image: string;
  wide: boolean;
  url: string;
}

const WORDS_MAX = 200;
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** One line of plain words, cut at a word. */
export function oneLine(text: string | null | undefined, max = WORDS_MAX): string {
  const flat = (text ?? "").replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1).replace(/\s+\S*$/, "")}\u2026`;
}

const IMAGE_WIDTH = 1200;
/** Our own uploads go out at the size a link needs; any other picture as it is. "" when it is no https picture. */
export function shareImage(url: string | null | undefined, site: string, storage: string | undefined): string {
  if (!url || !/^https:\/\//i.test(url)) return "";
  const ours = !!storage && url.startsWith(`${storage.replace(/\/+$/, "")}/storage/v1/object/public/`);
  return ours ? `${site}/_next/image?url=${encodeURIComponent(url)}&w=${IMAGE_WIDTH}&q=75` : url;
}

/** A whole page with nothing in it but what a link reader looks for. */
export function shareHtml(card: ShareCard): string {
  const meta = (key: "property" | "name", name: string, content: string) => (content ? `<meta ${key}="${name}" content="${escape(content)}">` : "");
  return [
    "<!doctype html>", '<html lang="en">', "<head>", '<meta charset="utf-8">', `<title>${escape(card.title)}</title>`,
    meta("name", "description", card.words), meta("property", "og:type", "website"), meta("property", "og:site_name", "Citizens Connect"), meta("property", "og:title", card.title),
    meta("property", "og:description", card.words), meta("property", "og:url", card.url), meta("property", "og:image", card.image),
    meta("name", "twitter:card", card.wide ? "summary_large_image" : "summary"),
    `<link rel="canonical" href="${escape(card.url)}">`, "</head>", `<body><h1>${escape(card.title)}</h1>${card.words ? `<p>${escape(card.words)}</p>` : ""}</body>`, "</html>",
  ].filter(Boolean).join("\n");
}
