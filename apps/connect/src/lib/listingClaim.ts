/**
 * Server helpers for the verify-first listing claim (C10, migration 196).
 *
 * A listing made for an owner by the Google Form or by an admin goes live at once, but it is never attached to
 * anybody's account until that person has proved the address and said yes:
 *
 * The listing is a `contributors` row of its own (migration 229). It has no login: whoever confirms becomes its owner, with the
 * account they already have or the one they make when they first sign in. One person can confirm several.
 *
 * Every such listing has a `listing_claims` ledger row (state: awaiting → confirmed | declined). Everything the browser
 * does afterwards goes through the SECURITY DEFINER functions of migrations 196 and 229; this module only covers the
 * service-role side (looking the address up, writing the ledger row, the reminder sweep's queries).
 */

import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

export type ClaimSource = "google_form" | "admin_create";

/** One reminder, this long after the listing went live. Nothing ever expires or attaches by itself. */
export const REMINDER_AFTER_DAYS = 7;

/** The person behind an address that already has an account. */
export type ListingOwnerProfile = { id: string; role?: string | null; email?: string | null; deleted_at?: string | null };

export type ListingOwnerResult = { ok: true; profile: ListingOwnerProfile | null } | { ok: false; status: number; error: string; message: string };

/**
 * Who does this address belong to? Null when nobody has signed up with it yet; they confirm the listing when they do. A removed
 * account is never given a listing. The lookup is service-role: `profiles.email` is private, and this is only reachable past the
 * HMAC check or the admin check.
 */
export async function findListingOwner(admin: Admin, claimEmail: string): Promise<ListingOwnerResult> {
  const { data, error } = await admin.from("profiles").select("id, role, email, deleted_at").eq("email", claimEmail).maybeSingle();
  if (error) {
    console.error("[listingClaim] owner lookup", error);
    return { ok: false, status: 500, error: "create_failed", message: "The owner's address could not be looked up. Nothing was created; try again." };
  }
  const profile = (data as ListingOwnerProfile | null) ?? null;
  if (profile?.deleted_at) {
    return { ok: false, status: 409, error: "account_not_eligible", message: "That email can't take a Contributor listing this way, so nothing was changed." };
  }
  return { ok: true, profile };
}

export type RegisterClaimResult = { ok: true } | { ok: false; reason: "error" };

/** Record the ledger row for a listing that was just created. When it fails the caller takes the listing back. */
export async function registerListingClaim(
  admin: Admin,
  input: { contributorId: string; slug: string; claimEmail: string; source: ClaimSource },
): Promise<RegisterClaimResult> {
  const { error } = await admin.from("listing_claims").insert({
    placeholder_id: input.contributorId,
    slug: input.slug,
    claim_email: input.claimEmail,
    source: input.source,
  });
  if (!error) return { ok: true };
  console.error("[listingClaim] ledger insert", error);
  return { ok: false, reason: "error" };
}

/** Message for the Sheet's Notes / admin screen when this address already has a listing of the same name waiting. */
export function pendingListingMessage(claimEmail: string, existingSlug: string | null, origin: string): string {
  const where = existingSlug ? `: ${origin}/c/${existingSlug}` : "";
  return `${claimEmail} already has this listing waiting for the owner to confirm${where}. Nothing was created; the owner needs to answer that one first.`;
}

/** Age in whole days of a ledger row, for the Sheet's "Awaiting owner" label. Never negative. */
export function ageInDays(createdAt: string, now: number = Date.now()): number {
  const t = Date.parse(createdAt);
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.floor((now - t) / 86_400_000));
}
