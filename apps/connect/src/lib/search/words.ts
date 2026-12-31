/**
 * What search engines, AI search and shared links read about Connect: config/search-words.json, typed, and the small rules for filling it.
 * No wording lives anywhere else in this folder.
 */
import { appPath, PATH_ROOT, SITE_ORIGIN } from "@citizens/ecosystem";
import words from "../../../config/search-words.json";
import { world } from "@/lib/world";

export { words };
export const SITE_NAME = world.term("world");
/** The one public address of the app: what every canonical link, sitemap entry and data block says, whichever host answered. */
export const PUBLIC_SITE = SITE_ORIGIN + appPath("connect");
export const DEFAULT_IMAGE = `${PUBLIC_SITE}/icons/icon-512.png`;
/** The picture over our own pages, and on a shared link to one. */
export const COVER = "assets/citizens-builder-cover.jpg";
export const COVER_IMAGE = `${PUBLIC_SITE}/${COVER}`;

/** The pages the front door serves for all of Citizens (apps/hub), not this app. */
const FRONT_DOOR = SITE_ORIGIN + PATH_ROOT;

/** Our own number, as data (+27…) and as a chat. */
export const OUR_NUMBER = words.contact.whatsapp.replace(/[^\d+]/g, "");
const OUR_CHAT = `https://wa.me/${OUR_NUMBER.slice(1)}`;

/** A door in the config: `path` is a page of this app, `front` one of the front door's, `chat` our own WhatsApp. */
interface Door { name: string; path?: string; front?: string; chat?: boolean }
/** A part of a page in our own words: sentences, a list, and where to go next. */
export interface Part { heading: string; lines?: string[]; list?: string[]; links?: { name: string; path: string }[] }
export const partsOf = (said: readonly (Omit<Part, "links"> & { links?: Door[] })[]): Part[] =>
  said.map((x) => ({
    ...x, ...(x.lines && { lines: x.lines.map((l) => fill(l, { whatsapp: words.contact.whatsapp })) }),
    links: (x.links ?? []).map((d) => ({ name: d.name, path: d.chat ? OUR_CHAT : d.path ?? FRONT_DOOR + (d.front ?? "") })),
  }));

export type Kind = keyof typeof words.kinds;
export const KINDS = Object.keys(words.kinds) as Kind[];
export const isKind = (v: string): v is Kind => Object.hasOwn(words.kinds, v);

export const fill = (template: string, values: Record<string, string>) => template.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? "");

export interface CategoryWords { many: string; one?: string; intro?: string }
/** The words of a category: `many` heads its list, `one` says what a single listing is, `intro` stands under the heading (its kind's line when it has none). Null when it has none, and then it has no page either. */
export function categoryWords(kind: Kind, slug: string | null | undefined): CategoryWords | null {
  const of = words.categories[kind] as Record<string, CategoryWords>;
  return slug && Object.hasOwn(of, slug) ? of[slug] : null;
}

/** One line of plain words, cut at a word. */
export function oneLine(text: string | null | undefined, max: number): string {
  const flat = (text ?? "").replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

const DESCRIPTION_MAX = 158;
/** Their own words, with a line of ours after them while there is room for it. */
export function describe(own: string, more: string): string {
  const said = oneLine(own, DESCRIPTION_MAX);
  if (!said) return more;
  const both = /[.!?…]$/.test(said) ? `${said} ${more}` : `${said}. ${more}`;
  return more && both.length <= DESCRIPTION_MAX ? both : said;
}
