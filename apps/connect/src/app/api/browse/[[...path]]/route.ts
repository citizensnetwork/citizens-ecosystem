/**
 * GET /api/browse/… (seen as /browse, /browse/<kind>, /browse/<kind>/<category> and /about; next.config.ts)
 * ----------------------------------------------------------------
 * Plain lists of the real listings, for people and for search. A list always opens; it asks to be listed by search only once enough real
 * listings stand in it (config/search-words.json, openToSearch), so nothing empty or invented is offered.
 */
import { inTime, mayRead, respond } from "@/lib/search/answer";
import { readOpen } from "@/lib/search/listings";
import { aboutPage, browsePage } from "@/lib/search/pages";
import { bareShell, plainPage } from "@/lib/search/render";
import { readShell } from "@/lib/search/shell";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ABOUT = "about";

export async function GET(request: Request, context: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await context.params;
  const about = path.length === 1 && path[0] === ABOUT;
  const busy = async () => respond(bareShell(await readShell(), false), { status: 503, keep: false });
  if (!(await mayRead(request))) return busy();
  try {
    const open = await inTime(readOpen(Date.now()));
    const page = about ? aboutPage(open) : browsePage(open, path);
    return page ? respond(plainPage(page)) : respond(bareShell(await readShell(), true), { status: 404, keep: false });
  } catch (error) {
    console.error("[browse]", error instanceof Error ? error.message : "failed");
    // About is mostly words of our own: it opens without the lists it would have linked
    return about ? respond(plainPage(aboutPage({ listings: [], offers: [] })), { keep: false }) : busy();
  }
}
