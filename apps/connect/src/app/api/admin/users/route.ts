/**
 * GET   /api/admin/users?q=&page=&status=&role= — paginated user list (admin-only)
 * PATCH /api/admin/users                     — update a person's role
 *
 * Guards:
 *   - admin-only (server role check)
 *   - block self-demotion from admin (avoid org lockout)
 *   - validates role against the canonical enum
 *   - role=admin elevations go through dual-admin approval (Batch F) —
 *     the PATCH returns `{ pending: true, request_id }` rather than
 *     applying the change directly.
 *
 * Every mutation writes an `admin_actions` row for audit.
 */

import { NextResponse, type NextRequest } from "next/server";
import { getRouteAuth } from "@/lib/supabase/route";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin, logAdminAction } from "@/lib/adminGuard";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { isValidUUID } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** What a person can be. Running an organisation is a team membership, not a role (migration 229). */
const ALLOWED_ROLES = ["citizen", "admin"] as const;
const PAGE_SIZE = 20;

export async function GET(request: NextRequest) {
  const { supabase } = await getRouteAuth(request);
  const guard = await requireAdmin(supabase);
  if (!guard.ok) return guard.deny;

  // Light read cap — defence-in-depth for admin session compromise
  // (Architect audit L3).
  const rl = await checkRateLimit(`admin-users-get:${guard.user.id}`, RATE_LIMITS.read);
  if (!rl.success) {
    return NextResponse.json(
      { error: "Too many requests" },
      {
        status: 429,
        headers: { "Retry-After": Math.ceil(rl.resetMs / 1000).toString() },
      },
    );
  }

  const url = new URL(request.url);
  const rawQ = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
  const allowlisted = rawQ.replace(/[^a-zA-Z0-9 \-'@._]/g, " ").trim();
  // Escape PostgREST/SQL LIKE special characters that survive the
  // allowlist (`_` is allowed in the allowlist so users can search
  // by handle/email containing it, but it must not act as a wildcard).
  // `%` is excluded by the allowlist but escape defensively too.
  const q = allowlisted.replace(/[\\%_]/g, "\\$&");
  const pageRaw = parseInt(url.searchParams.get("page") ?? "1", 10);
  const page = Number.isFinite(pageRaw) ? Math.max(1, Math.min(pageRaw, 500)) : 1;
  const status = url.searchParams.get("status");
  const role = url.searchParams.get("role");

  const offset = (page - 1) * PAGE_SIZE;

  // Citizens tab. The list runs on the admin's own session (migration 194).
  // Search may match an email inside the function; the response never has one.
  // Contributors and the unfiltered admin list keep the service-role read below.
  if (role === "citizen") {
    const signedIn = url.searchParams.get("signedIn") ?? "any";
    const joined = url.searchParams.get("joined") ?? "any";
    const application = url.searchParams.get("application") ?? "any";
    if (
      !["any", "once", "never"].includes(signedIn) ||
      !["any", "7d", "30d", "older"].includes(joined) ||
      !["any", "pending", "rejected", "none"].includes(application)
    ) {
      return NextResponse.json({ error: "bad_filter" }, { status: 400 });
    }

    const { data, error } = await supabase.rpc("admin_list_citizens", {
      // The function escapes LIKE wildcards itself. `q` is already escaped for PostgREST.
      _q: allowlisted || null,
      _signed_in: signedIn,
      _joined: joined,
      _application: application,
      _page: page,
    });
    const rpcError = error as { message?: string; code?: string } | null;
    if (rpcError && (rpcError.code === "42501" || rpcError.message === "not_admin")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (error) {
      console.error("[admin/users GET citizens]", error);
      return NextResponse.json({ error: "Query failed" }, { status: 500 });
    }
    const result = (data ?? {}) as {
      success?: boolean;
      reason?: string;
      data?: unknown[];
      total?: number;
    };
    if (!result.success) {
      if (result.reason === "not_admin") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      return NextResponse.json({ error: result.reason ?? "Query failed" }, { status: 400 });
    }
    const rows = (Array.isArray(result.data) ? result.data : []).map((row) => {
      const r = row as {
        id?: string;
        full_name?: string | null;
        avatar_url?: string | null;
        contributor_status?: string | null;
        created_at?: string;
        last_sign_in_at?: string | null;
      };
      return {
        id: r.id,
        full_name: r.full_name ?? null,
        avatar_url: r.avatar_url ?? null,
        role: "citizen" as const,
        contributor_status: r.contributor_status ?? null,
        created_at: r.created_at ?? null,
        last_sign_in_at: r.last_sign_in_at ?? null,
      };
    });
    return NextResponse.json({
      data: rows,
      meta: { page, pageSize: PAGE_SIZE, total: result.total ?? 0 },
    });
  }

  // `email` and the claim columns are private profiles columns (mig 176) —
  // not readable by the caller's own client. requireAdmin() above is the
  // authorisation; the service-role client only performs this admin-gated
  // read. The hidden/claim columns feed the admin Listings tab (hide a
  // listing, see whether its owner has signed in yet).
  const admin = createAdminClient();
  const listings = role === "contributor";
  let query = admin
    .from(listings ? "contributors" : "profiles")
    .select(
      listings
        ? "id, full_name, avatar_url, logo_url, contributor_kind, contributor_status, contributor_slug, contributor_hidden, contributor_claim_email, contributor_claimed_at, created_at"
        : "id, email, full_name, avatar_url, role, contributor_status, created_at",
      { count: "exact" },
    )
    .order("created_at", { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1);

  if (q) {
    // Use explicit ilike with the escaped-or() pattern. PostgREST's or()
    // parser requires commas only as operator separators — our allowlist
    // already removed them from q.
    query = query.or(listings ? `full_name.ilike.%${q}%,contributor_claim_email.ilike.%${q}%` : `full_name.ilike.%${q}%,email.ilike.%${q}%`);
  }
  if (status === "pending" || status === "approved" || status === "rejected") {
    query = query.eq("contributor_status", status);
  }
  if (listings) {
    query = query.is("deleted_at", null);
    if (!status) query = query.eq("contributor_status", "approved");
  } else if (ALLOWED_ROLES.includes(role as (typeof ALLOWED_ROLES)[number])) {
    query = query.eq("role", role as (typeof ALLOWED_ROLES)[number]);
  }

  const { data, error, count } = await query;
  if (error) {
    console.error("[admin/users GET]", error);
    return NextResponse.json({ error: "Query failed" }, { status: 500 });
  }
  type Row = { id: string; role?: string | null; email?: string | null };
  const rows: Row[] = ((data ?? []) as unknown as Row[]).map((r) => (listings ? { ...r, role: "contributor" } : r));

  // Who runs each organisation. Best-effort, like the lookups below: without it the list only shows no address.
  if (listings && rows.length > 0) {
    const { data: owners } = await admin
      .from("team_memberships")
      .select("contributor_id, member:profiles!team_memberships_member_id_fkey(email)")
      .eq("role", "owner")
      .eq("status", "active")
      .in("contributor_id", rows.map((r) => r.id));
    for (const o of (owners ?? []) as unknown as { contributor_id: string; member: { email: string | null } | null }[]) {
      const row = rows.find((r) => r.id === o.contributor_id);
      if (row && !row.email) row.email = o.member?.email ?? null;
    }
  }

  // Listing automation (mig 181), for the Listings tab: each Contributor's level and how many
  // suggestions wait for them. BEST-EFFORT and separate from the list above on purpose: if the
  // migration is not applied (or the read fails) the list is unchanged and the tab simply shows
  // no automation column. `auto_update_level` is private, hence the admin-gated service-role read.
  const automation = new Map<string, { level: string; pending: number }>();
  const contributorIds = rows.filter((r) => r.role === "contributor").map((r) => r.id);
  if (contributorIds.length > 0) {
    try {
      const [levels, pending] = await Promise.all([
        admin.from("contributors").select("id, auto_update_level").in("id", contributorIds),
        admin
          .from("listing_suggestions")
          .select("contributor_id")
          .eq("status", "pending")
          .in("contributor_id", contributorIds)
          .limit(5000),
      ]);
      if (!levels.error) {
        for (const l of (levels.data ?? []) as { id: string; auto_update_level: string }[]) {
          automation.set(l.id, { level: l.auto_update_level, pending: 0 });
        }
        if (!pending.error) {
          for (const s of (pending.data ?? []) as { contributor_id: string }[]) {
            const a = automation.get(s.contributor_id);
            if (a) a.pending += 1;
          }
        }
      }
    } catch (e) {
      console.warn("[admin/users GET] automation lookup skipped", e);
    }
  }

  // Verify-first claim state (mig 196), for the Listings tab: is the owner still to answer, did they confirm,
  // or did they say "Not me"? Best-effort and separate for the same reason as the automation lookup above:
  // without the table the list is unchanged and the tab falls back to what it showed before.
  const claims = new Map<string, { status: string; created_at: string }>();
  if (contributorIds.length > 0) {
    try {
      const { data: ledger, error: ledgerErr } = await admin
        .from("listing_claims")
        .select("placeholder_id, status, created_at")
        .in("placeholder_id", contributorIds);
      if (!ledgerErr) {
        for (const c of (ledger ?? []) as { placeholder_id: string; status: string; created_at: string }[]) {
          claims.set(c.placeholder_id, { status: c.status, created_at: c.created_at });
        }
      }
    } catch (e) {
      console.warn("[admin/users GET] claim lookup skipped", e);
    }
  }

  return NextResponse.json({
    data: rows.map((r) => {
      const a = automation.get(r.id);
      const c = claims.get(r.id);
      return {
        ...r,
        ...(a ? { auto_update_level: a.level, pending_suggestions: a.pending } : {}),
        ...(c ? { claim_status: c.status, claim_created_at: c.created_at } : {}),
      };
    }),
    meta: { page, pageSize: PAGE_SIZE, total: count ?? 0 },
  });
}

export async function PATCH(request: NextRequest) {
  const { supabase } = await getRouteAuth(request);
  const guard = await requireAdmin(supabase);
  if (!guard.ok) return guard.deny;

  const rl = await checkRateLimit(`admin-users-patch:${guard.user.id}`, RATE_LIMITS.mutation);
  if (!rl.success) {
    return NextResponse.json(
      { error: "Too many requests" },
      {
        status: 429,
        headers: { "Retry-After": Math.ceil(rl.resetMs / 1000).toString() },
      },
    );
  }

  let body: {
    user_id?: string;
    role?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!isValidUUID(body.user_id)) {
    return NextResponse.json({ error: "Valid user_id required" }, { status: 400 });
  }

  const patch: Record<string, unknown> = {};

  if (body.role !== undefined) {
    if (!ALLOWED_ROLES.includes(body.role as (typeof ALLOWED_ROLES)[number])) {
      return NextResponse.json({ error: "Invalid role" }, { status: 400 });
    }
    // Lockout guard: cannot demote yourself out of admin.
    if (body.user_id === guard.user.id && body.role !== "admin") {
      return NextResponse.json(
        { error: "You cannot demote your own admin account." },
        { status: 400 },
      );
    }
    // Last-admin lockout guard: refuse to demote the final admin.
    // (Architect audit L1.)
    //
    // NOTE: The count + target-role fetches below are non-transactional
    // so two admins demoting each other concurrently could both pass
    // this preflight. The authoritative guard is the
    // `enforce_at_least_one_admin` BEFORE trigger which raises P0001
    // (handled by the 400 branch lower in this route). This preflight
    // is UX-only — it gives the caller a clear, fast 400 in the common
    // single-admin-clicks-demote case before we hit the DB constraint.
    if (body.role !== "admin") {
      const { count: adminCount } = await supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("role", "admin");
      const { data: target } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", body.user_id)
        .maybeSingle();
      if (
        target?.role === "admin" &&
        typeof adminCount === "number" &&
        adminCount <= 1
      ) {
        return NextResponse.json(
          { error: "Cannot demote the last remaining admin." },
          { status: 400 },
        );
      }
    }

    // Dual-admin approval gate (Batch F). Only role=admin goes through
    // the queue; every other role is applied inline. If the target is
    // already an admin, this is a no-op (skip the queue).
    if (body.role === "admin") {
      const { data: target } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", body.user_id)
        .maybeSingle();
      if (target?.role === "admin") {
        return NextResponse.json({
          success: true,
          noop: true,
        });
      }

      const { data: inserted, error: insErr } = await supabase
        .from("pending_admin_elevations")
        .insert({
          target_user_id: body.user_id,
          requested_by: guard.user.id,
          reason: null,
        })
        .select("id")
        .maybeSingle();

      if (insErr) {
        // 23505 → pending row already exists for this target.
        if (insErr.code === "23505") {
          return NextResponse.json(
            { error: "An admin elevation is already pending for this user." },
            { status: 409 },
          );
        }
        console.error("[admin/users PATCH insert pending]", insErr);
        return NextResponse.json(
          { error: "Failed to queue admin elevation" },
          { status: 500 },
        );
      }

      // Notify every OTHER admin (not the requester) in-app.
      try {
        const { data: otherAdmins } = await supabase
          .from("profiles")
          .select("id")
          .eq("role", "admin")
          .neq("id", guard.user.id);
        if (otherAdmins && otherAdmins.length > 0 && inserted?.id) {
          await supabase.from("notifications").insert(
            otherAdmins.map((a) => ({
              user_id: a.id,
              type: "admin_elevation_request",
              title: "Admin elevation awaiting approval",
              body: "A new admin elevation request needs a second admin's approval.",
              data: {
                url: "/admin/users#admin-elevations",
                request_id: inserted.id,
              },
            })),
          );
        }
      } catch (err) {
        console.warn("[admin/users PATCH notify]", err);
      }

      await logAdminAction(supabase, {
        actorId: guard.user.id,
        action: "user.admin_elevation.requested",
        targetType: "profile",
        targetId: body.user_id,
        metadata: { request_id: inserted?.id },
      });

      return NextResponse.json({
        success: true,
        pending: true,
        request_id: inserted?.id,
      });
    }

    patch.role = body.role;
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "No changes supplied" }, { status: 400 });
  }

  // Role column is protected by a DB trigger so self-escalation is
  // blocked at the database level. Admin updates use the RPC-
  // equivalent `is_admin()` check in the policy (migration 063);
  // service_role is not needed here because admins can bypass the
  // protect_role_column trigger via is_admin().
  //
  // `.select()` forces PostgREST to echo the affected rows, which we
  // use below to detect the silent-zero-row case — if RLS ever stops
  // admins from updating profiles again (e.g. someone drops the
  // policy), the API surfaces a clear 500 instead of pretending the
  // change landed.
  const { data: updatedRows, error: updErr } = await supabase
    .from("profiles")
    .update(patch)
    .eq("id", body.user_id)
    .select("id");

  if (updErr) {
    // Trigger `enforce_at_least_one_admin` raises P0001 with a
    // friendly message if the update would leave zero admins. Surface
    // it as 400 so concurrent demotions are rejected cleanly even
    // when the JS preflight missed the race.
    if (updErr.code === "P0001") {
      return NextResponse.json(
        { error: updErr.message ?? "Cannot remove the last admin." },
        { status: 400 },
      );
    }
    console.error("[admin/users PATCH]", updErr);
    return NextResponse.json(
      { error: "Failed to update user" },
      { status: 500 },
    );
  }

  if (!updatedRows || updatedRows.length === 0) {
    // RLS filtered out every row — either the target user vanished
    // between preflight + update, or the admin update policy was
    // revoked. Surface it loudly in server logs; return a generic
    // message to the client to avoid leaking internal scaffolding.
    console.error(
      "[admin/users PATCH] zero rows updated — RLS or missing target",
      { target: body.user_id },
    );
    return NextResponse.json(
      { error: "Failed to update user" },
      { status: 500 },
    );
  }

  await logAdminAction(supabase, {
    actorId: guard.user.id,
    action: "user.update",
    targetType: "profile",
    targetId: body.user_id,
    metadata: patch,
  });

  return NextResponse.json({ success: true });
}
