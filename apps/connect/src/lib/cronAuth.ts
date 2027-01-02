/**
 * Who may call a /api/cron/* route: Vercel Cron, which sends `Authorization: Bearer <CRON_SECRET>`. The social sync
 * may also be called by the database's own timer, with a ticket that works once (timerMayEnter, migration 242).
 *
 * Fails closed: without a CRON_SECRET of at least 32 characters every call is refused with 503,
 * and any other caller gets a bare 401. The comparison is constant-time.
 */

import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

export const MIN_CRON_SECRET_LENGTH = 32;

export function bearerMatches(header: string | null, secret: string): boolean {
  const given = Buffer.from((header ?? "").replace(/^Bearer\s+/i, ""));
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** A refusal to return as is, or null when the caller is Vercel Cron. `route` names the route in the log. */
export function denyUnlessCron(request: Request, route: string): NextResponse | null {
  const secret = process.env.CRON_SECRET ?? "";
  if (secret.length < MIN_CRON_SECRET_LENGTH) {
    console.error(`[${route}] CRON_SECRET missing or too short`);
    return NextResponse.json({ error: "cron_not_configured" }, { status: 503 });
  }
  if (!bearerMatches(request.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return null;
}

/** What the database's timer sends: 32 random bytes as hex. CRON_SECRET may look the same, so the secret is tried first. */
const TICKET = /^Bearer ([0-9a-f]{64})$/;

/**
 * Whether this call carries the ticket the database's timer just made (migration 242). The database keeps only the ticket's hash,
 * answers yes to it once, and only for two minutes, so no lasting secret is shared with it and a copied request is worth nothing.
 */
export async function timerMayEnter(request: Request, admin: { rpc: (fn: string, args: { p_ticket: string }) => PromiseLike<{ data: unknown; error: unknown }> }): Promise<boolean> {
  const ticket = TICKET.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!ticket) return false;
  const { data, error } = await admin.rpc("take_social_sync_ticket", { p_ticket: ticket });
  return !error && data === true;
}
