/**
 * GET /api/sitemap (seen as /sitemap.xml; next.config.ts). The addresses of Connect that search should know: the screens, the lists with
 * enough in them, and every real listing. The front door's robots.txt names it (apps/hub/config/hub-config.js).
 */
import { escapeHtml } from "../../../../scripts/search-head";
import { inTime, mayRead, respond } from "@/lib/search/answer";
import { readOpen } from "@/lib/search/listings";
import { sitemapPaths } from "@/lib/search/pages";
import { PUBLIC_SITE } from "@/lib/search/words";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NONE = '<?xml version="1.0" encoding="UTF-8"?>\n';

export async function GET(request: Request) {
  if (!(await mayRead(request))) return respond(NONE, { status: 503, type: "application/xml", keep: false });
  try {
    const urls = sitemapPaths(await inTime(readOpen(Date.now()), 8000)).map((path) => `  <url><loc>${escapeHtml(PUBLIC_SITE + path)}</loc></url>`);
    return respond(`${NONE}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`, { type: "application/xml" });
  } catch (error) {
    console.error("[sitemap]", error instanceof Error ? error.message : "failed");
    return respond(NONE, { status: 503, type: "application/xml", keep: false }); // a crawler keeps the last one and comes back
  }
}
