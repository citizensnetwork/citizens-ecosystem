/**
 * GET /api/v1/contributors/[slug]
 * ----------------------------------------------------------------
 * Full public view of a single approved Contributor by vanity slug.
 * Returns profile + upcoming events (created or co-hosted) + owned places + the services their places list + live notes + connected
 * social accounts (migrations 209/210: a YouTube channel, a Facebook Page, an Instagram account, each with its latest
 * items) + counts, shaped
 * for ecosystem consumers (Citizens Central) without forcing a
 * second round-trip.
 *
 * Response envelope:
 *   { data: { profile, upcoming_events, past_events, places, services (names), moments, posts, social: { youtube, instagram, facebook },
 *             display (migration 225: { surface: { part: { show, most, chosen } } } or null: what the listing chose to show),
 *             counts: { followers, events_total, places_total } },
 *   `counts.followers` is the public number from follower_count_public: 0 below 1,000 (migration 211; until it is applied,
 *   the older bucket 0 / 100 / 250 ...). The app abbreviates it and never prints the digits.
 *   `posts` (migration 219): up to 20 news_posts with media[], newest by post_date; moment_live when a linked Moment is live.
 *     meta: { generated_at } }
 *   404 when slug does not resolve to an approved contributor.
 */

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { gateV1 } from "@/lib/v1Gate";
import { readWithLook } from "@/lib/contributors/look";
import { acceptedCohostEventIds, ownedByOrIn } from "@/lib/events/cohosts";
import { ACCOUNT_COLUMNS, SHOWN_PLATFORMS, publicSocial, readPosts, type AccountRow } from "@/lib/social/accounts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Cap the event/place fan-out so one malicious contributor with 10k
 *  rows can't cause a single call to return a huge payload. */
const EVENTS_CAP = 100;
const PLACES_CAP = 100;
/** The database allows at most 5 live notes per Contributor (trigger moments_cap). */
const MOMENTS_CAP = 5;
/** Permanent profile posts (news_posts + news_post_media, migration 219). */
const POSTS_CAP = 20;
/** Rows read, and distinct services returned, from specialised_services. */
const SERVICES_READ_CAP = 200;
const SERVICES_CAP = 24;
/** At most a dozen cached items per connected account (lib/social), for the three platforms a listing shows. */
const SOCIAL_POSTS_CAP = 12 * SHOWN_PLATFORMS.length;

/** What a page is made of; its look is asked for beside it (lib/contributors/look). */
const PROFILE_COLUMNS = [
  "id",
  "full_name",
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
  "gallery_urls",
  "cover_photo_urls",
  "contact_email:contributor_contact_email",
  "created_at",
];

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug: rawSlug } = await context.params;
  const slug = (rawSlug ?? "").trim().slice(0, 120);
  if (!slug) {
    return NextResponse.json({ error: "Missing slug" }, { status: 400 });
  }

  const gate = await gateV1(request, {
    bucket: "v1-contributor",
    resourceId: slug,
  });
  if (gate.deny) return gate.deny;

  const supabase = await createClient();

  const { data: profile } = await readWithLook(PROFILE_COLUMNS, (columns) => supabase
    .from("contributors")
    .select(columns)
    .eq("contributor_slug", slug)
    .eq("contributor_status", "approved")
    .eq("contributor_hidden", false)
    .is("deleted_at", null)
    .maybeSingle());

  if (!profile) {
    return NextResponse.json(
      { error: "Contributor not found" },
      { status: 404 },
    );
  }

  // Narrow the supabase union return to the expected shape. We only
  // read `.id` immediately after; downstream fields are already
  // typed via the `select(...)` shape.
  const profileRow = profile as unknown as { id: string };

  const now = new Date().toISOString();

  // P2-09: the events they created PLUS the ones they co-host (an accepted invitation), in the same lists.
  const hostFilter = ownedByOrIn(profileRow.id, await acceptedCohostEventIds(supabase, profileRow.id));

  const [upcomingRes, pastRes, placesRes, followersRes, momentsRes, postsRes, servicesRes, socialRes, socialPostsRes, displayRes] = await Promise.all([
    supabase
      .from("events")
      .select("id,title,date,end_time,location,category,image_url,visibility,status")
      .or(hostFilter)
      .eq("status", "published")
      .eq("visibility", "public")
      .gte("date", now)
      .order("date", { ascending: true })
      .limit(EVENTS_CAP),
    supabase
      .from("events")
      .select("id,title,date,end_time,location,category,image_url,visibility,status")
      .or(hostFilter)
      .eq("status", "published")
      .eq("visibility", "public")
      .lt("date", now)
      .order("date", { ascending: false })
      .limit(EVENTS_CAP),
    supabase
      .from("places")
      .select(
        "id,name,description,address,latitude,longitude,category_id,image_url,website,phone",
      )
      .eq("contributor_id", profileRow.id)
      .order("name", { ascending: true })
      .limit(PLACES_CAP),
    // S13: the public number comes from a function (0 under 1,000, see migration 211):
    // the `follows` table itself is readable only by the person who follows, never by the public key.
    supabase.rpc("follower_count_public", { p_followee: profileRow.id }),
    // P2-05 (migration 188): the notes (Moments) that are still live, newest first. The database refuses anyone else's
    // ended notes to the public key; the filter is also here so a signed-in author never sees their own ended one.
    supabase
      .from("moments")
      .select("id,body,image_url,created_at,expires_at,news_post_id")
      .eq("contributor_id", profileRow.id)
      .gt("expires_at", now)
      .order("created_at", { ascending: false })
      .limit(MOMENTS_CAP),
    // Migration 219: permanent posts on the profile (media loaded below).
    supabase
      .from("news_posts")
      .select("id,title,body,image_url,post_date,created_at")
      .eq("contributor_id", profileRow.id)
      .order("post_date", { ascending: false })
      .limit(POSTS_CAP),
    // The services their places list (specialised_services is public to read, one row per place and service).
    supabase.from("specialised_services").select("service").eq("contributor_id", profileRow.id).order("service", { ascending: true }).limit(SERVICES_READ_CAP),
    // Migrations 209/210: public while the listing is public (RLS). One account per platform.
    supabase
      .from("contributor_social_accounts")
      .select(ACCOUNT_COLUMNS)
      .eq("contributor_id", profileRow.id)
      .in("platform", [...SHOWN_PLATFORMS]),
    readPosts(supabase, profileRow.id, SOCIAL_POSTS_CAP),
    // Migration 225: which sections, buttons and social rows this listing shows. An error (not applied yet) = everything shows.
    supabase.rpc("display_for", { _contributor: profileRow.id }),
  ]);

  const posts = postsRes.error ? [] : await attachPostMedia(supabase, postsRes.data ?? [], momentsRes.error ? [] : (momentsRes.data ?? []), now);

  return NextResponse.json(
    {
      data: {
        profile: { ...profileRow, role: "contributor" },
        upcoming_events: upcomingRes.data ?? [],
        past_events: pastRes.data ?? [],
        places: placesRes.data ?? [],
        // A failed read of the services shows none; the same service listed by two places is one chip.
        services: servicesRes.error ? [] : distinctServices(servicesRes.data),
        // A failed read of the notes never fails the profile: it just has none to show.
        moments: momentsRes.error ? [] : (momentsRes.data ?? []),
        // Likewise for posts (migration 219).
        posts,
        // Likewise: a failed read of the connected accounts shows none.
        social: publicSocial(
          socialRes.error || socialPostsRes.error ? [] : ((socialRes.data ?? []) as AccountRow[]),
          socialPostsRes.error ? [] : ((socialPostsRes.data ?? [])),
        ),
        display: displayRes?.error ? null : (displayRes?.data ?? null),
        counts: {
          followers: Number(followersRes.data ?? 0) || 0,
          events_total:
            (upcomingRes.data?.length ?? 0) + (pastRes.data?.length ?? 0),
          places_total: placesRes.data?.length ?? 0,
        },
      },
      meta: { generated_at: new Date().toISOString() },
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
      },
    },
  );
}

type NewsPostRow = {
  id: string;
  title: string;
  body: string;
  image_url: string | null;
  post_date: string;
  created_at: string;
};
type MediaRow = { post_id: string; url: string; alt: string | null; sort_order: number };
type MomentRow = { id: string; news_post_id?: string | null; expires_at: string };

/** Load news_post_media for the posts and flag which have a live linked Moment. Never throws. */
async function attachPostMedia(
  supabase: Awaited<ReturnType<typeof createClient>>,
  posts: NewsPostRow[],
  moments: MomentRow[],
  nowIso: string,
): Promise<
  {
    id: string;
    title: string;
    body: string;
    post_date: string;
    media: { url: string; alt: string }[];
    moment_live: boolean;
  }[]
> {
  if (!posts.length) return [];
  const livePostIds = new Set(
    moments
      .filter((m) => m.news_post_id && Date.parse(m.expires_at) > Date.parse(nowIso))
      .map((m) => m.news_post_id as string),
  );
  const ids = posts.map((p) => p.id);
  const mediaRes = await supabase
    .from("news_post_media")
    .select("post_id,url,alt,sort_order")
    .in("post_id", ids)
    .order("sort_order", { ascending: true });
  const byPost = new Map<string, { url: string; alt: string }[]>();
  if (!mediaRes.error) {
    for (const row of (mediaRes.data ?? []) as MediaRow[]) {
      const list = byPost.get(row.post_id) ?? [];
      list.push({ url: row.url, alt: typeof row.alt === "string" ? row.alt : "" });
      byPost.set(row.post_id, list);
    }
  }
  return posts.map((p) => {
    let media = byPost.get(p.id) ?? [];
    // Legacy single image_url on the post when no media rows yet.
    if (!media.length && typeof p.image_url === "string" && p.image_url) {
      media = [{ url: p.image_url, alt: "" }];
    }
    return {
      id: p.id,
      title: p.title,
      body: p.body,
      post_date: p.post_date,
      media,
      moment_live: livePostIds.has(p.id),
    };
  });
}

/** The service names, each once (ignoring case), A to Z, at most SERVICES_CAP. */
function distinctServices(rows: { service: string | null }[] | null): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of rows ?? []) {
    const name = typeof r.service === "string" ? r.service.trim() : "";
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= SERVICES_CAP) break;
  }
  return out;
}
