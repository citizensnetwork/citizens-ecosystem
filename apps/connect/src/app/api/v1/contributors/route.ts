/**
 * GET /api/v1/contributors
 * ----------------------------------------------------------------
 * Public, read-only directory of approved Contributors — the
 * "centralized contributor registry" surface for the Citizens
 * ecosystem. Citizens Central and other Citizens channels can poll
 * this endpoint to populate their own directories.
 *
 * Query params (all optional):
 *   kind     - filter by contributor_kind (ministry|organization|business|individual)
 *   q        - case-insensitive substring match on full_name / bio
 *   limit    - 1..100, default 50
 *   offset   - default 0
 *
 * Response envelope:
 *   { data: Contributor[], meta: { count, limit, offset } }
 *   Each row carries `followers`: the public bucket (0 below 100, otherwise rounded down to 100, 250, 500, 1000, ...).
 *
 * RLS on `profiles` already permits public SELECT; this endpoint is
 * intentionally unauthenticated. Rate-limited by IP to prevent abuse.
 */

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { gateV1 } from "@/lib/v1Gate";
import { isContributorKind } from "@/types/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 50;

function clampInt(raw: string | null, def: number, min: number, max: number) {
  if (!raw) return def;
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

export async function GET(request: Request) {
  const gate = await gateV1(request, { bucket: "v1-contributors" });
  if (gate.deny) return gate.deny;

  const url = new URL(request.url);
  const kindParam = url.searchParams.get("kind");
  const kind = isContributorKind(kindParam) ? kindParam : null;
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  const limit = clampInt(url.searchParams.get("limit"), DEFAULT_LIMIT, 1, MAX_LIMIT);
  const offset = clampInt(url.searchParams.get("offset"), 0, 0, 10_000);

  const supabase = await createClient();

  let query = supabase
    .from("profiles")
    .select(
      [
        "id",
        "full_name",
        "role",
        "contributor_kind",
        "category:contributor_category",
        "contributor_slug",
        "bio",
        "avatar_url",
        "logo_url",
        "website_url",
        "instagram_handle",
        "facebook_url",
        "tiktok_handle",
        "youtube_url",
        "x_handle",
        "linkedin_url",
        "whatsapp_number",
        "physical_address",
        "physical_latitude",
        "physical_longitude",
        "no_fixed_location:contributor_no_fixed_location",
        "open_to_collaborate",
        "cover_photo_urls",
        "contact_email:contributor_contact_email",
        "created_at",
      ].join(","),
      { count: "exact" },
    )
    .eq("role", "contributor")
    .eq("contributor_status", "approved")
    .eq("contributor_hidden", false);

  if (kind) query = query.eq("contributor_kind", kind);
  if (q) {
    // escape % and , for Postgres ilike + supabase or()
    // Allowlist: letters, digits, spaces, hyphens, apostrophes. Strips
    // PostgREST operator metacharacters (`%`, `,`, `(`, `)`, `*`, `?`,
    // `.`) so `or()` can't be steered into unintended match behaviour.
    // (Architect audit L6.)
    const safe = q.replace(/[^a-zA-Z0-9 \-']/g, " ").trim();
    query = query.or(`full_name.ilike.%${safe}%,bio.ilike.%${safe}%`);
  }

  const { data, error, count } = await query
    .order("full_name", { ascending: true })
    .range(offset, offset + limit - 1);

  if (error) {
    return NextResponse.json(
      { error: "Failed to list contributors" },
      { status: 500 },
    );
  }

  // The public follower number is a bucket (0 under 100, then 100, 250, 500, ...): the `follows` table is readable only by
  // the person who follows, so each row asks the same function the detail route uses. A failed read leaves that row at 0,
  // which the app shows as nothing, never as a low number.
  const rows = (data ?? []) as unknown as { id: string }[];
  const followers = await Promise.all(
    rows.map(async (r) => {
      const res = await supabase.rpc("follower_count_public", { p_followee: r.id });
      return res.error ? 0 : Number(res.data ?? 0) || 0;
    }),
  );

  return NextResponse.json(
    {
      data: rows.map((r, i) => ({ ...r, followers: followers[i] })),
      meta: {
        count: count ?? 0,
        limit,
        offset,
      },
    },
    {
      headers: {
        // short cache so the central directory stays fresh but we don't
        // hammer the DB on every poll.
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
      },
    },
  );
}
