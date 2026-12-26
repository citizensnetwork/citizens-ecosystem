import { isValidUUID } from "@/lib/validation";
import type { createClient } from "@/lib/supabase/server";

/**
 * Which organisation is this person acting for?
 *
 * An organisation is a `contributors` row with an id of its own (migrations 228 and 229). It is never the signed-in person's id: a
 * person owns it through `team_memberships`, and may own several. The app names the one on screen in the `x-contributor-id` header
 * (store.jsx, authedFetch). Without it, or when only one is owned, that one is meant.
 *
 * Writes to `contributors` go through the service-role client, because the table has no write grant for anyone else. This helper is
 * the authorisation: call it first, and write only to the id it returns.
 */
export const CONTRIBUTOR_HEADER = "x-contributor-id";

export type OwnContributor = {
  id: string;
  contributor_slug: string | null;
  contributor_status: string;
  contributor_hidden: boolean;
};

type Client = Awaited<ReturnType<typeof createClient>>;

/** The caller's organisations, oldest first. Never a deleted one. */
export async function ownContributors(supabase: Client, userId: string): Promise<OwnContributor[]> {
  const { data, error } = await supabase
    .from("team_memberships")
    .select("created_at, contributor:contributors!team_memberships_contributor_id_fkey(id, contributor_slug, contributor_status, contributor_hidden, deleted_at)")
    .eq("member_id", userId)
    .eq("role", "owner")
    .eq("status", "active")
    .order("created_at", { ascending: true });
  if (error) {
    console.error("[contributors/own]", error);
    return [];
  }
  return ((data ?? []) as unknown as { contributor: (OwnContributor & { deleted_at: string | null }) | null }[])
    .map((row) => row.contributor)
    .filter((c): c is OwnContributor & { deleted_at: string | null } => !!c && !c.deleted_at);
}

/**
 * The organisation this request is about, or null when the caller owns none (or not the one they named).
 * Only an approved one, unless `anyStatus`: a pending applicant finishes their page before it opens.
 */
export async function ownContributor(request: Request, supabase: Client, userId: string, options: { anyStatus?: boolean } = {}): Promise<OwnContributor | null> {
  const asked = request.headers.get(CONTRIBUTOR_HEADER);
  if (asked && !isValidUUID(asked)) return null;
  const own = (await ownContributors(supabase, userId)).filter((c) => options.anyStatus || c.contributor_status === "approved");
  if (asked) return own.find((c) => c.id === asked.toLowerCase()) ?? null;
  return own[0] ?? null;
}

/** The people who own an organisation: who is told when something happens to it. Service-role, because a stranger may be the cause. */
export async function contributorOwnerIds(admin: { from: (table: string) => unknown }, contributorId: string): Promise<string[]> {
  const query = admin.from("team_memberships") as {
    select: (c: string) => { eq: (c: string, v: string) => { eq: (c: string, v: string) => { eq: (c: string, v: string) => PromiseLike<{ data: { member_id: string }[] | null }> } } };
  };
  const { data } = await query.select("member_id").eq("contributor_id", contributorId).eq("role", "owner").eq("status", "active");
  return (data ?? []).map((r) => r.member_id);
}
