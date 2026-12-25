// GET  /api/contributor/[handle]/volunteers  – list applications
// POST /api/contributor/[handle]/volunteers  – apply or change status

import { contributorOwnerIds } from "@/lib/contributors/own";
import { NextRequest, NextResponse } from "next/server";
import { getRouteAuth } from "@/lib/supabase/route";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkDashboardAccess } from "@/lib/dashboard/access";
import { canAdministerListing } from "@/lib/dashboard/permissions";
import { recordContributorMutation } from "@/lib/dashboard/activity";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { isValidUUID } from "@/lib/validation";

const ALLOWED_STATUSES = ["pending", "approved", "declined", "withdrawn"] as const;
type VolunteerStatus = (typeof ALLOWED_STATUSES)[number];

function sanitize(str: string): string {
  return str.replace(/[\x00-\x1F\x7F]/g, " ").replace(/[\u202A-\u202E\u2066-\u2069]/g, "").trim().slice(0, 500);
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ handle: string }> }
) {
  const { handle } = await params;
  const { supabase, user } = await getRouteAuth(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const access = await checkDashboardAccess(handle, req);
  if (!access.hasAccess || !canAdministerListing(access)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const url = new URL(req.url);
  const entityType = url.searchParams.get("entity_type");
  const entityId = url.searchParams.get("entity_id");
  const statusFilter = url.searchParams.get("status");

  let query = supabase
    .from("volunteer_applications")
    .select(
      "id, applicant_id, entity_type, entity_id, message, status, created_at, applicant:profiles!volunteer_applications_applicant_id_fkey(full_name, avatar_url)"
    )
    .eq("contributor_id", access.contributorId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (entityType && ["event", "place", "team"].includes(entityType)) {
    query = query.eq("entity_type", entityType);
  }
  if (entityId && isValidUUID(entityId)) {
    query = query.eq("entity_id", entityId);
  }
  if (statusFilter && ALLOWED_STATUSES.includes(statusFilter as VolunteerStatus)) {
    query = query.eq("status", statusFilter);
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: "Failed to fetch volunteers" }, { status: 500 });
  return NextResponse.json({ volunteers: data });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ handle: string }> }
) {
  const { handle } = await params;
  const { supabase, user } = await getRouteAuth(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const rl = await checkRateLimit(user.id, RATE_LIMITS.mutation);
  if (!rl.success) return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { action } = body as Record<string, unknown>;

  if (action === "apply") {
    // Citizens apply to volunteer at an event/place, or to join a Contributor's team (entity_id is then the Contributor).
    const { entity_type, entity_id, message } = body as Record<string, unknown>;
    if (!entity_type || !["event", "place", "team"].includes(String(entity_type))) {
      return NextResponse.json({ error: "entity_type must be event, place or team" }, { status: 400 });
    }
    if (!entity_id || !isValidUUID(String(entity_id))) {
      return NextResponse.json({ error: "Invalid entity_id" }, { status: 400 });
    }
    const type = String(entity_type);

    // Resolve the Contributor this application is for. Row-level security re-checks all of it on insert.
    let contributorId: string | null = null;
    if (type === "team") {
      const { data: profile } = await supabase
        .from("contributors")
        .select("id")
        .eq("id", String(entity_id))
        .eq("contributor_status", "approved")
        .maybeSingle<{ id: string }>();
      contributorId = profile?.id ?? null;
      if (contributorId) {
        const { data: member } = await supabase
          .from("team_memberships")
          .select("id")
          .eq("contributor_id", contributorId)
          .eq("member_id", user.id)
          .in("status", ["active", "pending"])
          .maybeSingle<{ id: string }>();
        if (member) {
          return NextResponse.json({ error: "You are already part of this team" }, { status: 409 });
        }
      }
    } else {
      const { data: entity } = await supabase
        .from(type === "event" ? "events" : "places")
        .select("contributor_id")
        .eq("id", String(entity_id))
        .maybeSingle<{ contributor_id: string | null }>();
      contributorId = entity?.contributor_id ?? null;
    }
    if (!contributorId) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const sanitizedMsg = message ? sanitize(String(message)) : null;

    const { data: inserted, error: insertErr } = await supabase
      .from("volunteer_applications")
      .insert({
        applicant_id: user.id,
        contributor_id: contributorId,
        entity_type: type,
        entity_id: String(entity_id),
        message: sanitizedMsg,
        status: "pending",
      })
      .select("id")
      .single();

    if (insertErr) {
      if (insertErr.code === "23505") {
        return NextResponse.json({ error: "You have already applied for this opportunity" }, { status: 409 });
      }
      if (insertErr.code === "42501") {
        return NextResponse.json({ error: "This is not open for applications" }, { status: 403 });
      }
      return NextResponse.json({ error: "Failed to submit application" }, { status: 500 });
    }

    // Notify contributor (service role — notifications insert RLS is admin-only).
    try {
      const admin = createAdminClient();
      const owners = await contributorOwnerIds(admin, contributorId);
      const notice = {
        type: "volunteer_application",
        title: type === "team" ? "New request to join your team" : "New volunteer application",
        body:
          type === "team"
            ? "Someone has asked to be part of your team."
            : `Someone has applied to volunteer at one of your ${type === "event" ? "events" : "places"}.`,
        data: {
          application_id: inserted.id,
          entity_type: type,
          entity_id: String(entity_id),
          url: `/c/${handle}/dashboard/team`,
        },
      };
      if (owners.length) await admin.from("notifications").insert(owners.map((user_id) => ({ user_id, ...notice })));
    } catch (notifErr) {
      console.error("[volunteers] notify-contributor insert failed", notifErr);
    }

    return NextResponse.json({ id: inserted.id }, { status: 201 });
  }

  if (action === "update_status") {
    // Contributor updates application status
    const access = await checkDashboardAccess(handle, req);
    if (!access.hasAccess || !canAdministerListing(access)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { application_id, status: newStatus } = body as Record<string, unknown>;
    if (!application_id || !isValidUUID(String(application_id))) {
      return NextResponse.json({ error: "Invalid application_id" }, { status: 400 });
    }
    if (!newStatus || !ALLOWED_STATUSES.includes(newStatus as VolunteerStatus)) {
      return NextResponse.json({ error: "status must be pending, approved, or declined" }, { status: 400 });
    }

    // Verify application belongs to this contributor
    const { data: existing } = await supabase
      .from("volunteer_applications")
      .select("id, applicant_id, entity_type")
      .eq("id", String(application_id))
      .eq("contributor_id", access.contributorId)
      .maybeSingle();
    if (!existing) return NextResponse.json({ error: "Application not found" }, { status: 404 });

    const rawResponseMsg = (body as Record<string, unknown>).response_message;
    const responseMessage = rawResponseMsg
      ? sanitize(String(rawResponseMsg)).slice(0, 500) || null
      : null;

    const { error: updateErr } = await supabase
      .from("volunteer_applications")
      .update({
        status: newStatus,
        ...(responseMessage !== null ? { response_message: responseMessage } : {}),
      })
      .eq("id", String(application_id));
    if (updateErr) {
      if (updateErr.code === "42501") {
        return NextResponse.json({ error: "This application can no longer be changed" }, { status: 409 });
      }
      return NextResponse.json({ error: "Failed to update status" }, { status: 500 });
    }

    // Approving a request to join the team sends the person a (pending) team invite, which they accept or decline.
    // Only the Contributor themselves can create team rows (team_memberships policy); for anyone else it stays a plain approval.
    let invited = false;
    if (newStatus === "approved" && existing.entity_type === "team" && access.teamRole === "owner") {
      const { data: row } = await supabase
        .from("team_memberships")
        .select("id, status")
        .eq("contributor_id", access.contributorId)
        .eq("member_id", existing.applicant_id)
        .maybeSingle<{ id: string; status: string }>();
      if (!row || row.status === "declined" || row.status === "removed") {
        const { error: inviteErr } = await supabase.from("team_memberships").upsert(
          {
            contributor_id: access.contributorId,
            member_id: existing.applicant_id,
            role: "viewer",
            status: "pending",
            invited_by: user.id,
            responded_at: null,
          },
          { onConflict: "contributor_id,member_id" },
        );
        invited = !inviteErr;
      }
    }

    await recordContributorMutation(supabase, {
      handle,
      access,
      actorId: user.id,
      action: `volunteer_${newStatus}`,
      entityType: "volunteer_application",
      entityId: String(application_id),
      metadata: { applicant_id: existing.applicant_id, entity_type: existing.entity_type, invited },
    });

    // Notify applicant (service role — notifications insert RLS is admin-only).
    const isTeam = existing.entity_type === "team";
    const notifBody =
      newStatus === "approved"
        ? isTeam
          ? invited
            ? "Your request to join the team was approved. Accept the invitation to join."
            : "Your request to join the team was approved."
          : "Your volunteer application has been approved!"
        : newStatus === "declined"
        ? isTeam
          ? "Your request to join the team was not accepted this time."
          : "Your volunteer application was not accepted this time."
        : null;
    if (notifBody) {
      try {
        const admin = createAdminClient();
        await admin.from("notifications").insert({
          user_id: existing.applicant_id,
          type: "volunteer_application_response",
          title: newStatus === "approved" ? "Application approved" : "Application update",
          body: notifBody,
          data: {
            application_id: String(application_id),
            status: newStatus,
            url: invited ? "/account/team-invites" : `/c/${handle}`,
          },
        });
      } catch (notifErr) {
        console.error("[volunteers] notify-applicant insert failed", notifErr);
      }
    }

    return NextResponse.json({ ok: true, invited });
  }

  if (action === "withdraw") {
    // Citizen withdraws their own pending or approved application.
    // No dashboard access check needed — gated by applicant_id = user.id.
    const { application_id } = body as Record<string, unknown>;
    if (!application_id || !isValidUUID(String(application_id))) {
      return NextResponse.json({ error: "Invalid application_id" }, { status: 400 });
    }

    const { data: existing } = await supabase
      .from("volunteer_applications")
      .select("id")
      .eq("id", String(application_id))
      .eq("applicant_id", user.id)
      .in("status", ["pending", "approved"])
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: "Application not found" }, { status: 404 });
    }

    const { error: updateErr } = await supabase
      .from("volunteer_applications")
      .update({ status: "withdrawn" })
      .eq("id", String(application_id))
      .eq("applicant_id", user.id);

    if (updateErr) {
      return NextResponse.json({ error: "Failed to withdraw application" }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
