/** How the pages that search reads are answered and kept. The answer is the same for everybody, so the CDN may keep it. */
import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/v1Gate";

/** Fresh for five minutes; after that the kept page still answers at once while a new one is made. A browser asks each time. */
const KEEP = "public, max-age=0, s-maxage=300, stale-while-revalidate=86400";
/** Pages one address may ask the database for in a minute. The CDN answers the rest, so only a flood of new addresses reaches it. */
const READS_A_MINUTE = 240;

export function respond(body: string, { status = 200, type = "text/html", keep = true }: { status?: number; type?: "text/html" | "application/xml"; keep?: boolean } = {}) {
  return new NextResponse(body, {
    status,
    headers: { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": keep ? KEEP : "no-store", ...(status === 503 ? { "Retry-After": "60" } : {}) },
  });
}

export async function mayRead(request: Request): Promise<boolean> {
  return (await checkRateLimit(`search-page:ip:${getClientIp(request)}`, { limit: READS_A_MINUTE, windowMs: 60_000 })).success;
}

/** Search pages never keep a person waiting for the database. */
const PATIENCE_MS = 2500;
export function inTime<T>(work: Promise<T>, ms = PATIENCE_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("too slow")), ms); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}
