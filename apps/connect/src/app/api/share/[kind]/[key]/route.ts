/**
 * GET /api/share/[kind]/[key]
 * ----------------------------------------------------------------
 * The name, the words and the picture of a public page, for the apps that draw a link before anybody opens it (lib/contributors/shareCard).
 * next.config.ts sends /c/<name>, /p/<id> and /e/<id> here for those readers only.
 *
 * It says nothing the page itself does not say to a visitor who is signed out: the same rows, read as a guest, under the same rules
 * (approved and not hidden, published, public). Anything else answers 404 with the app's own name and no detail.
 */

import { NextResponse } from "next/server";
import { oneLine, shareHtml, shareImage, type ShareCard } from "@/lib/contributors/shareCard";
import { readWithLook, readWithPlaceLook } from "@/lib/contributors/look";
import { siteBase } from "@/lib/siteUrl";
import { createClient } from "@/lib/supabase/server";
import { gateV1 } from "@/lib/v1Gate";
import { isValidUUID } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Client = Awaited<ReturnType<typeof createClient>>;
interface Org { id: string; full_name: string | null; contributor_slug: string | null; bio: string | null; logo_url: string | null; avatar_url: string | null; cover_photo_urls: { url?: string }[] | null; page_plain?: boolean | null }
interface Look { logo_url: string | null; plain: boolean | null }
interface Place { id: string; name: string; description: string | null; image_url: string | null; contributor_id: string | null; place_looks?: Look | Look[] | null }
interface Found { title: string; words: string; path: string; photo: string; logo: string }

const ORG_COLUMNS = ["id", "full_name", "contributor_slug", "bio", "logo_url", "avatar_url", "cover_photo_urls"];
const PLACE_COLUMNS = ["id", "name", "description", "image_url", "contributor_id"];

async function readOrg(db: Client, column: "id" | "contributor_slug", value: string): Promise<Org | null> {
  const { data } = await readWithLook(ORG_COLUMNS, (columns) => db.from("contributors").select(columns)
    .eq(column, value).eq("contributor_status", "approved").eq("contributor_hidden", false).is("deleted_at", null).maybeSingle());
  return data as unknown as Org | null;
}
const coverOf = (org: Org | null) => (org && !org.page_plain ? org.cover_photo_urls?.[0]?.url ?? "" : "");
const logoOf = (org: Org | null) => org?.logo_url || org?.avatar_url || "";

async function readPlace(db: Client, id: string): Promise<(Omit<Found, "path"> & { org: Org | null }) | null> {
  const { data } = await readWithPlaceLook(PLACE_COLUMNS, (columns) => db.from("places").select(columns).eq("id", id).eq("status", "published").maybeSingle());
  const place = data as unknown as Place | null;
  if (!place) return null;
  const look = Array.isArray(place.place_looks) ? place.place_looks[0] : place.place_looks;
  const org = place.contributor_id ? await readOrg(db, "id", place.contributor_id) : null;
  return { title: place.name, words: place.description ?? "", photo: look?.plain ? "" : place.image_url || coverOf(org), logo: look?.logo_url || logoOf(org), org };
}

const READ: Record<string, (db: Client, key: string) => Promise<Found | null>> = {
  async c(db, key) {
    const org = await readOrg(db, isValidUUID(key) ? "id" : "contributor_slug", key);
    return org && { title: org.full_name ?? "", words: org.bio ?? "", path: `/c/${org.contributor_slug || org.id}`, photo: coverOf(org), logo: logoOf(org) };
  },
  async p(db, key) {
    const place = isValidUUID(key) ? await readPlace(db, key) : null;
    return place && { title: place.title, words: place.words, path: `/p/${key}`, photo: place.photo, logo: place.logo };
  },
  async e(db, key) {
    if (!isValidUUID(key)) return null;
    const { data: event } = await db.from("events").select("title,description,image_url,contributor_id").eq("id", key).eq("status", "published").eq("visibility", "public").maybeSingle();
    if (!event) return null;
    const org = event.contributor_id ? await readOrg(db, "id", event.contributor_id) : null;
    return { title: event.title, words: event.description ?? "", path: `/e/${key}`, photo: event.image_url || coverOf(org), logo: logoOf(org) };
  },
};

const answer = (card: ShareCard, status: number) => new NextResponse(shareHtml(card), {
  status,
  headers: {
    "Content-Type": "text/html; charset=utf-8",
    // the same address answers a person with the page: what is kept is kept for these readers alone
    "Cache-Control": status === 200 ? "public, max-age=300" : "no-store",
    Vary: "User-Agent",
    "X-Robots-Tag": "noindex",
  },
});

export async function GET(request: Request, context: { params: Promise<{ kind: string; key: string }> }) {
  const { kind, key: raw } = await context.params;
  const key = (raw ?? "").trim().slice(0, 120);
  const site = siteBase(request);
  const nothing = () => answer({ title: "Citizens Connect", words: "", image: "", wide: false, url: site }, 404);
  const read = Object.hasOwn(READ, kind) ? READ[kind] : undefined;
  if (!read || !key) return nothing();

  const gate = await gateV1(request, { bucket: "share-card", resourceId: `${kind}:${key}` });
  if (gate.deny) return gate.deny;

  const found = await read(await createClient(), key);
  if (!found) return nothing();
  return answer({
    title: oneLine(found.title), words: oneLine(found.words), url: site + found.path, wide: !!found.photo,
    image: shareImage(found.photo || found.logo, site, process.env.NEXT_PUBLIC_SUPABASE_URL),
  }, 200);
}
