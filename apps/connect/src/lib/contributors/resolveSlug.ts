// Shared server helper — resolves a contributor vanity slug to a
// lightweight row of the organisation. Extracted out of the /c/[slug] page so it
// can be imported by the page and its generateMetadata without tripping
// Next.js 15's "no arbitrary exports from page files" rule.
//
// Wrapped in React `cache()` so if Next renders both the page shell
// and the drawer in the same request they share one DB round-trip.
// Only resolves approved contributors — pending / rejected profiles
// are hidden from the public registry.

import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type ContributorSlugLookup = {
  id: string;
  full_name: string | null;
  contributor_status: string | null;
  bio: string | null;
};

export const resolveContributorSlug = cache(
  async (slug: string): Promise<ContributorSlugLookup | null> => {
    const supabase = await createClient();
    const { data } = await supabase
      .from("contributors")
      .select("id, full_name, contributor_status, bio")
      .eq("contributor_slug", slug)
      .eq("contributor_status", "approved")
      .eq("contributor_hidden", false)
      .is("deleted_at", null)
      .maybeSingle<ContributorSlugLookup>();
    return data;
  },
);
