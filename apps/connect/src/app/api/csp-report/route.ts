/**
 * POST /api/csp-report — where browsers send Content-Security-Policy violations (QA fix plan PR F3, 2026-11-25).
 *
 * The page's strict Content-Security-Policy (next.config.ts; a week as Report-Only from 2026-11-25, enforced since
 * 2026-12-02) reports here what it blocks, so a screen it breaks shows up in the logs. Vercel's Hobby plan keeps
 * runtime logs for one hour only: read them soon after a change, or they are gone.
 *
 * Public by nature (any visitor's browser posts here, with no session), so it is defensive: rate-limited per IP,
 * the body capped at 16 KB and read no further, the report reduced by @citizens/utils to directive, blocked URL and
 * page (origin and path, never a query string, which can carry a sign-in code), and nothing stored. Each violation
 * is one log line, `[csp-report] {...}`, readable in Vercel's runtime logs. Always 204 (or 413 / 429): a browser
 * does nothing with the answer.
 */
import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { clientIp, CSP_REPORT_LIMIT, CSP_REPORT_MAX_BYTES, parseCspReports, readBodyCapped } from "@citizens/utils";

const done = (status = 204) => new NextResponse(null, { status });

export async function POST(request: NextRequest) {
  const rl = await checkRateLimit(`csp-report:${clientIp(request)}`, CSP_REPORT_LIMIT);
  if (!rl.success) return done(429);

  const body = await readBodyCapped(request, CSP_REPORT_MAX_BYTES);
  if (body === null) return done(413);

  for (const violation of parseCspReports(body, request.headers.get("content-type"))) {
    console.warn(`[csp-report] ${JSON.stringify(violation)}`);
  }
  return done();
}
