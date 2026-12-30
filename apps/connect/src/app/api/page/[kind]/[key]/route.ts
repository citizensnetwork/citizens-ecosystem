/**
 * GET /api/page/[kind]/[key] (seen as /c/<name>, /p/<id> and /e/<id>; next.config.ts)
 * ----------------------------------------------------------------
 * The app's own page, with the listing's name, words and links already in it. Everybody gets the same answer, a person and a search engine
 * alike: the app runs on top of it as before, and whoever cannot run it can still read the listing.
 *
 * It says only what a guest sees on the page. A demo listing, an event that is over or a listing with hardly a word of its own carries
 * "noindex"; an address with nothing behind it answers 404 (the app still opens, and an owner still sees their own hidden listing). When the
 * database cannot be read, the page opens as it always did and is not kept.
 */
import { inTime, mayRead, respond } from "@/lib/search/answer";
import { hasDatabase, readListing } from "@/lib/search/listings";
import { listingPage } from "@/lib/search/pages";
import { bareShell, inShell } from "@/lib/search/render";
import { readShell } from "@/lib/search/shell";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ kind: string; key: string }> }) {
  const { kind, key } = await context.params;
  const shell = await readShell();
  if (!hasDatabase()) return respond(bareShell(shell, false), { keep: false });
  if (!(await mayRead(request))) return respond(bareShell(shell, false), { status: 503, keep: false });
  try {
    const found = await inTime(readListing(kind, key, Date.now()));
    return found ? respond(inShell(shell, listingPage(found))) : respond(bareShell(shell, true), { status: 404, keep: false });
  } catch (error) {
    console.error("[search-page]", kind, error instanceof Error ? error.message : "failed");
    return respond(bareShell(shell, false), { status: 503, keep: false });
  }
}
