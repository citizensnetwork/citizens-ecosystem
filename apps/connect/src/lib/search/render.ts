/** The HTML of a page that search reads: the listing's words inside the app's own page, or a plain page of its own (the lists, About). */
import { escapeHtml as esc, headHtml, withHead, withReading } from "../../../scripts/search-head";
import { copyrightLine } from "../../../scripts/copyright";
import { sitePrefix } from "@/lib/siteUrl";
import { type Fact, type Link, onSite, type ReadPage } from "./pages";
import { COVER, type Part, SITE_NAME, words } from "./words";

const L = words.listing.labels;
const p = (text: string) => `<p>${esc(text)}</p>`;
const anchor = (href: string, inside: string) => `<a href="${esc(onSite(href))}">${inside}</a>`;
const fact = (f: Fact) => `<div><dt>${esc(f.label)}</dt><dd>${f.href ? anchor(f.href, esc(f.text)) : esc(f.text)}</dd></div>`;
const facts = (list: Fact[]) => (list.length ? `<dl>${list.map(fact).join("")}</dl>` : "");

/** Inside the app's page: plain, because the screen itself takes its place as soon as it runs. No pictures, so a phone fetches nothing twice. */
function reading(page: ReadPage): string {
  const link = (l: Link) => `<li>${anchor(l.path, esc(l.name))}${l.line ? ` ${esc(l.line)}` : ""}</li>`;
  return `<div class="cc-read"><h1>${esc(page.heading)}</h1>${page.lines.map(p).join("")}${facts(page.facts)}${page.groups
    .map((g) => `<h2>${esc(g.heading)}</h2><ul>${g.links.map(link).join("")}</ul>`).join("")}</div>`;
}
export const inShell = (shell: string, page: ReadPage) => withReading(withHead(shell, page.head), reading(page));
/** The app's page with nothing said about the address: the listing could not be read, or there is none. */
export const bareShell = (shell: string, noindex: boolean) =>
  withReading(withHead(shell, { title: SITE_NAME, description: "", url: "", image: "", wide: false, siteName: SITE_NAME, noindex }), "");

function card(l: Link): string {
  const picture = l.image ? `<img src="${esc(l.image)}" alt="${esc(l.name)}" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : "";
  return `<li>${anchor(l.path, `${picture}<span><b>${esc(l.name)}</b>${l.line ? `<small>${esc(l.line)}</small>` : ""}</span>`)}</li>`;
}

const part = (x: Part) =>
  `<section><h2>${esc(x.heading)}</h2>${(x.lines ?? []).map(p).join("")}${x.list?.length ? `<ul class="said">${x.list.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}${doors(x.links)}</section>`;
const doors = (links: Link[] | undefined) => (links?.length ? `<p class="doors">${links.map((l) => anchor(l.path, esc(l.name))).join("")}</p>` : "");

/** A page that needs no script: /browse, its lists and /about. Styles: src/frontend/read/read.css. */
export function plainPage(page: ReadPage): string {
  const base = `${sitePrefix()}/`;
  const parts = (page.parts ?? []).map(part).join("");
  const after = (page.after ?? []).map(part).join("");
  const groups = page.groups.map((g) => `<section>${g.heading ? `<h2>${esc(g.heading)}</h2>` : ""}<ul class="list">${g.links.map(card).join("")}</ul>${doors(g.more)}</section>`).join("");
  return [
    "<!DOCTYPE html>", `<html lang="${esc(words.locale)}">`, "<head>", '<meta charset="utf-8">', '<meta name="viewport" content="width=device-width, initial-scale=1">', `<base href="${esc(base)}">`,
    headHtml(page.head), '<link rel="icon" href="icons/icon.svg" type="image/svg+xml">', '<link rel="stylesheet" href="read/read.css">', "</head>", "<body>",
    `<header><a href="${esc(onSite("/") || "/")}"><img src="assets/citizens-crown.png" alt="" width="40" height="22"><span>${esc(SITE_NAME)}</span></a></header>`,
    `<main><img class="cover" src="${COVER}" alt="" width="1280" height="720"><h1>${esc(page.heading)}</h1>${page.lines.map(p).join("")}${parts}${groups}${after}</main>`,
    `<footer><p class="tag">${esc(words.tagline)}</p><nav>${[["/", L.map], ["/browse", words.browse.heading], ["/about", L.about], ["/privacy", L.privacy], ["/terms", L.terms]].map(([to, name]) => anchor(to, esc(name))).join("")}</nav><p class="copyright">${esc(copyrightLine(words))}</p></footer>`,
    "</body>", "</html>",
  ].join("\n");
}
