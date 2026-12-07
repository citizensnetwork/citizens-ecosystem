/**
 * Public gallery URLs for Events / Places (child tables event_photos / place_media).
 * Additive on /api/v1 reads: each row gains gallery_urls: string[] (ordered).
 * A failed read leaves []. Never invents URLs.
 */
import { isValidUUID } from "@/lib/validation";

type Chain = {
  select: (cols: string) => Chain;
  in: (col: string, vals: string[]) => PromiseLike<{ data: unknown; error: unknown }> & Chain;
  eq: (col: string, val: string) => Chain;
  order: (col: string, opts?: { ascending?: boolean }) => PromiseLike<{ data: unknown; error: unknown }> & Chain;
};
export type GalleryClient = { from: (table: string) => unknown };

const HTTP_RE = /^https?:\/\//i;
const GALLERY_CAP = 8;

function isHttpUrl(u: unknown): u is string {
  return typeof u === "string" && HTTP_RE.test(u.trim());
}

/** Ordered unique https URLs for one listing's gallery rows (sort_order, then id). */
export function urlsFromMediaRows(
  rows: { url?: unknown; sort_order?: unknown; id?: unknown }[],
): string[] {
  const sorted = rows.slice().sort((a, b) => {
    const sa = typeof a.sort_order === "number" ? a.sort_order : 0;
    const sb = typeof b.sort_order === "number" ? b.sort_order : 0;
    if (sa !== sb) return sa - sb;
    const ia = typeof a.id === "string" ? a.id : "";
    const ib = typeof b.id === "string" ? b.id : "";
    return ia < ib ? -1 : ia > ib ? 1 : 0;
  });
  const out: string[] = [];
  const seen = new Set<string>();
  for (const r of sorted) {
    if (!isHttpUrl(r.url)) continue;
    const u = r.url.trim();
    if (seen.has(u)) continue;
    seen.add(u);
    out.push(u);
    if (out.length >= GALLERY_CAP) break;
  }
  return out;
}

/**
 * Adds gallery_urls to each event or place row from event_photos / place_media.
 * Empty list on failure or when ids are missing — never throws.
 */
export async function attachGalleryUrls<T extends object>(
  client: GalleryClient,
  rows: T[],
  kind: "event" | "place",
): Promise<(T & { gallery_urls: string[] })[]> {
  const idOf = (r: T) => (r as { id?: unknown }).id;
  const ids = rows.map(idOf).filter((id): id is string => isValidUUID(id));
  const by = new Map<string, string[]>();
  if (ids.length) {
    const table = kind === "event" ? "event_photos" : "place_media";
    const fk = kind === "event" ? "event_id" : "place_id";
    const chain = client.from(table) as Chain;
    const res = (await chain
      .select(`${fk},url,sort_order,id`)
      .in(fk, ids)
      .order("sort_order", { ascending: true })) as { data: unknown; error: unknown };
    if (!res.error && Array.isArray(res.data)) {
      const grouped = new Map<string, { url?: unknown; sort_order?: unknown; id?: unknown }[]>();
      for (const r of res.data as Record<string, unknown>[]) {
        const eid = r[fk];
        if (!isValidUUID(eid)) continue;
        const list = grouped.get(eid) ?? [];
        list.push(r);
        grouped.set(eid, list);
      }
      for (const [eid, list] of grouped) by.set(eid, urlsFromMediaRows(list));
    }
  }
  return rows.map((r) => {
    const id = idOf(r);
    return {
      ...r,
      gallery_urls: (typeof id === "string" ? by.get(id) : undefined) ?? [],
    };
  });
}

export const LISTING_GALLERY_CAP = GALLERY_CAP;
