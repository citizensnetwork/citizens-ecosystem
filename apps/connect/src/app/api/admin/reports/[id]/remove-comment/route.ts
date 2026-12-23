/**
 * POST /api/admin/reports/[id]/remove-comment — delete the comment, or the visitor post on a Place, that a report is about,
 * and resolve the report.
 *
 * Admin-only (requireAdmin, then Row Level Security again: only an admin may delete someone else's comment, migration 214, or post on a Place, migration 223).
 * It uses the admin's own session, never the service role. One decision, three effects, in this order:
 *   1. the comment or post is deleted (one that is already gone counts as removed, so a retry after a half-failure finishes),
 *   2. the report moves open -> actioned with the admin as resolver,
 *   3. an append-only `admin_actions` entry records it (comment.removed or place_post.removed), with a short excerpt kept as moderation evidence.
 *
 * Only a report whose target_type is "comment" or "place_post" is accepted. The page asks the admin to confirm before it calls this.
 */

import { NextRequest, NextResponse } from "next/server";
import { getRouteAuth } from "@/lib/supabase/route";
import { requireAdmin, logAdminAction } from "@/lib/adminGuard";
import { isValidUUID } from "@/lib/validation";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// What a report of each kind deletes. A visitor post is about its Place, so that is logged as its target.
const KINDS: Record<string, { table: string; columns: string; word: string; note: string }> = {
  comment: {
    table: "content_comments",
    columns: "id, user_id, target_type, target_id, body",
    word: "comment",
    note: "Comment deleted for violating guidelines.",
  },
  place_post: {
    table: "place_posts",
    columns: "id, user_id:author_id, target_id:place_id, body",
    word: "post",
    note: "Post deleted for violating guidelines.",
  },
};
type Row = { id: string; user_id: string | null; target_type?: string; target_id: string | null; body: string | null };
const EXCERPT_LEN = 200;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { supabase } = await getRouteAuth(request);
  const guard = await requireAdmin(supabase);
  if (!guard.ok) return guard.deny;

  const rl = await checkRateLimit(
    `admin-reports-remove-comment:${guard.user.id}`,
    RATE_LIMITS.mutation,
  );
  if (!rl.success) {
    return NextResponse.json(
      { error: "Too many requests" },
      {
        status: 429,
        headers: { "Retry-After": Math.ceil(rl.resetMs / 1000).toString() },
      },
    );
  }

  const { id } = await params;
  if (!isValidUUID(id)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  const { data: report, error: reportErr } = await supabase
    .from("reports")
    .select("id, target_type, target_id, status")
    .eq("id", id)
    .maybeSingle();
  if (reportErr) {
    console.error("[admin/reports remove-comment] report read", reportErr);
    return NextResponse.json({ error: "Failed to load report" }, { status: 500 });
  }
  if (!report) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const kind = Object.keys(KINDS).includes(report.target_type) ? KINDS[report.target_type] : null;
  if (!kind) {
    return NextResponse.json(
      { error: "This report is not about a comment or a post" },
      { status: 400 },
    );
  }
  if (report.status !== "open") {
    return NextResponse.json(
      { error: "Report is already resolved" },
      { status: 409 },
    );
  }

  const { data, error: readErr } = await supabase
    .from(kind.table)
    .select(kind.columns)
    .eq("id", report.target_id)
    .maybeSingle();
  if (readErr) {
    console.error("[admin/reports remove-comment] comment read", readErr);
    return NextResponse.json({ error: `Failed to load ${kind.word}` }, { status: 500 });
  }

  const comment = data as unknown as Row | null;
  if (comment) {
    const { error: delErr } = await supabase
      .from(kind.table)
      .delete()
      .eq("id", comment.id);
    if (delErr) {
      console.error("[admin/reports remove-comment] delete", delErr);
      return NextResponse.json({ error: `Failed to delete ${kind.word}` }, { status: 500 });
    }
  }

  const { data: resolved, error: updErr } = await supabase
    .from("reports")
    .update({
      status: "actioned",
      resolved_by: guard.user.id,
      resolved_at: new Date().toISOString(),
      resolution_notes: kind.note,
    })
    .eq("id", id)
    .eq("status", "open")
    .select("id, target_type, target_id, status")
    .maybeSingle();
  if (updErr) {
    console.error("[admin/reports remove-comment] resolve", updErr);
    return NextResponse.json({ error: "Failed to update report" }, { status: 500 });
  }
  if (!resolved) {
    return NextResponse.json(
      { error: "Report is already resolved" },
      { status: 409 },
    );
  }

  await logAdminAction(supabase, {
    actorId: guard.user.id,
    action: `${report.target_type}.removed`,
    targetType: report.target_type,
    targetId: report.target_id,
    metadata: {
      report_id: id,
      already_gone: !comment,
      comment_author_id: comment?.user_id ?? null,
      comment_target_type: comment ? (comment.target_type ?? "place") : null,
      comment_target_id: comment?.target_id ?? null,
      excerpt: comment ? String(comment.body ?? "").slice(0, EXCERPT_LEN) : null,
    },
  });

  return NextResponse.json({ report: resolved, removed: !!comment });
}
