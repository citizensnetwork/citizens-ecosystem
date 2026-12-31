/**
 * The town a listing is in, from the list of towns the app already keeps (service_areas), never from a list of our own. The words of the
 * address win over the pin; the last town named wins ("George Street, Pretoria"); with no town named, the pin decides.
 */
export interface Town {
  name: string;
  centroid_lat: number | null;
  centroid_lng: number | null;
  bbox_south: number | null;
  bbox_west: number | null;
  bbox_north: number | null;
  bbox_east: number | null;
}

const wordChar = /[\p{L}\p{N}]/u;
/** Where `name` last stands in `text` as a word of its own, or -1. */
function lastWord(text: string, name: string): number {
  for (let at = text.lastIndexOf(name); at !== -1; at = at === 0 ? -1 : text.lastIndexOf(name, at - 1)) {
    const before = text[at - 1];
    const after = text[at + name.length];
    if (!(before && wordChar.test(before)) && !(after && wordChar.test(after))) return at;
  }
  return -1;
}

export function townOf(address: string | null | undefined, lat: number | null | undefined, lng: number | null | undefined, towns: readonly Town[]): string {
  const text = (address ?? "").toLowerCase();
  let best = { at: -1, name: "" };
  for (const t of towns) {
    const at = text ? lastWord(text, t.name.toLowerCase()) : -1;
    if (at > best.at) best = { at, name: t.name };
  }
  if (best.name || typeof lat !== "number" || typeof lng !== "number") return best.name;

  let near = { off: Infinity, name: "" };
  for (const t of towns) {
    if (t.bbox_south === null || t.bbox_north === null || t.bbox_west === null || t.bbox_east === null) continue;
    if (lat < t.bbox_south || lat > t.bbox_north || lng < t.bbox_west || lng > t.bbox_east) continue;
    const off = Math.hypot(lat - (t.centroid_lat ?? lat), lng - (t.centroid_lng ?? lng));
    if (off < near.off) near = { off, name: t.name };
  }
  return near.name;
}

/** " in Pretoria", " in Pretoria and Durban", or "" when there is no town or too many to say. */
export function where(towns: readonly string[], locale: string): string {
  const named = [...new Set(towns.filter(Boolean))].sort((a, b) => a.localeCompare(b, locale));
  if (!named.length || named.length > 3) return "";
  return ` in ${new Intl.ListFormat(locale, { type: "conjunction" }).format(named)}`;
}
