import { describe, it, expect, vi } from "vitest";
import { isPlaceholderEmail, placeholderAliasEmail, PLACEHOLDER_EMAIL_DOMAIN } from "@/lib/placeholderEmail";
import { ageInDays, findListingOwner, pendingListingMessage, registerListingClaim } from "@/lib/listingClaim";
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

describe("placeholder alias addresses (C10)", () => {
  it("makes a unique, unguessable address on the reserved .invalid domain", () => {
    const a = placeholderAliasEmail();
    const b = placeholderAliasEmail();
    expect(a).toMatch(/^listing-[0-9a-f-]{36}@listing-placeholder\.invalid$/);
    expect(a).not.toBe(b);
    expect(PLACEHOLDER_EMAIL_DOMAIN.endsWith(".invalid")).toBe(true);
    expect(placeholderAliasEmail("abc")).toBe("listing-abc@listing-placeholder.invalid");
  });

  it("recognises an alias whatever its case or surrounding space, and nothing else", () => {
    expect(isPlaceholderEmail(placeholderAliasEmail())).toBe(true);
    expect(isPlaceholderEmail("  LISTING-X@Listing-Placeholder.INVALID ")).toBe(true);
    for (const v of ["owner@example.com", "x@listing-placeholder.invalid.example.com", "x@notlisting-placeholder.invalid", "", null, undefined, 42]) {
      expect(isPlaceholderEmail(v), String(v)).toBe(false);
    }
  });
});

describe("ageInDays", () => {
  const now = Date.parse("2026-10-21T12:00:00Z");
  it("counts whole days, never negative, and survives a bad date", () => {
    expect(ageInDays("2026-10-21T08:00:00Z", now)).toBe(0);
    expect(ageInDays("2026-10-20T11:59:00Z", now)).toBe(1);
    expect(ageInDays("2026-10-14T12:00:00Z", now)).toBe(7);
    expect(ageInDays("2026-10-30T12:00:00Z", now)).toBe(0);
    expect(ageInDays("not a date", now)).toBe(0);
  });
});

describe("pendingListingMessage", () => {
  it("names the waiting listing and tells the admin what to do", () => {
    const m = pendingListingMessage("o@example.com", "grace-first", "https://x.test");
    expect(m).toContain("o@example.com");
    expect(m).toContain("https://x.test/c/grace-first");
    expect(m).toMatch(/needs to answer that one first/);
    expect(pendingListingMessage("o@example.com", null, "https://x.test")).not.toContain("/c/");
  });
});

// A tiny admin client: from() is one chain with scripted results.
function fakeAdmin(opts: { profile?: unknown; readError?: { message: string } | null; insertError?: { code?: string } | null }) {
  const table = {
    select: vi.fn(() => table),
    eq: vi.fn(() => table),
    maybeSingle: vi.fn(async () => ({ data: opts.profile ?? null, error: opts.readError ?? null })),
    insert: vi.fn(async () => ({ error: opts.insertError ?? null })),
  };
  return { admin: { from: vi.fn(() => table) } as unknown as Admin, table };
}

describe("findListingOwner: a listing no longer needs a login of its own (migration 229)", () => {
  it("a free address: nobody yet, and nothing is created for it", async () => {
    const { admin, table } = fakeAdmin({});
    expect(await findListingOwner(admin, "owner@example.com")).toEqual({ ok: true, profile: null });
    expect(table.eq).toHaveBeenCalledWith("email", "owner@example.com");
    expect(table.insert).not.toHaveBeenCalled();
  });

  it.each(["citizen", "admin"])("a taken address hands back the %s behind it, whatever they already run", async (role) => {
    const profile = { id: "p1", role, email: "owner@example.com", deleted_at: null };
    expect(await findListingOwner(fakeAdmin({ profile }).admin, "owner@example.com")).toEqual({ ok: true, profile });
  });

  it("a removed account is refused", async () => {
    const { admin } = fakeAdmin({ profile: { id: "p1", role: "citizen", deleted_at: "2026-01-01T00:00:00.000Z" } });
    expect(await findListingOwner(admin, "owner@example.com")).toMatchObject({ ok: false, status: 409, error: "account_not_eligible" });
  });

  it("a failed read is a 500, not a guess about the account", async () => {
    const { admin } = fakeAdmin({ readError: { message: "database is down" } });
    expect(await findListingOwner(admin, "owner@example.com")).toMatchObject({ ok: false, status: 500, error: "create_failed" });
  });
});

describe("registerListingClaim", () => {
  const row = { contributorId: "c1", slug: "grace", claimEmail: "owner@example.com", source: "google_form" as const };

  it("writes the ledger row with exactly the fields the table takes", async () => {
    const { admin, table } = fakeAdmin({});
    expect(await registerListingClaim(admin, row)).toEqual({ ok: true });
    expect(table.insert).toHaveBeenCalledWith({ placeholder_id: "c1", slug: "grace", claim_email: "owner@example.com", source: "google_form" });
  });

  it("any failure is an error the caller acts on", async () => {
    const { admin } = fakeAdmin({ insertError: { code: "42501" } });
    expect(await registerListingClaim(admin, row)).toEqual({ ok: false, reason: "error" });
  });
});
