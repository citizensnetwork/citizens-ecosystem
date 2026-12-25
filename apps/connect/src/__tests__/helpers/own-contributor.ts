import { vi } from "vitest";
import type { OwnContributor } from "@/lib/contributors/own";

/**
 * Stand-in for lib/contributors/own.ts: which organisation the caller owns (migration 229). Use it as
 *
 *   const own = mockOwn();
 *   vi.mock("@/lib/contributors/own", () => own.module);
 *   own.owns(ORG_ID)            // the caller owns this approved organisation
 *   own.owns(null)              // the caller owns none
 */
export const organisation = (id: string, over: Partial<OwnContributor> = {}): OwnContributor => ({
  id,
  contributor_slug: "grace",
  contributor_status: "approved",
  contributor_hidden: false,
  ...over,
});

export function mockOwn() {
  const ownContributors = vi.fn(async (): Promise<OwnContributor[]> => []);
  const ownContributor = vi.fn(async (): Promise<OwnContributor | null> => null);
  const contributorOwnerIds = vi.fn(async (): Promise<string[]> => []);
  return {
    module: { ownContributors, ownContributor, contributorOwnerIds, CONTRIBUTOR_HEADER: "x-contributor-id" },
    ownContributor,
    contributorOwnerIds,
    owns(id: string | null, over: Partial<OwnContributor> = {}) {
      const org = id ? organisation(id, over) : null;
      ownContributor.mockResolvedValue(org);
      ownContributors.mockResolvedValue(org ? [org] : []);
    },
  };
}
