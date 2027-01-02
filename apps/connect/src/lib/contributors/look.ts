import type { CoverFocus } from "@/types/db";

/**
 * How an organisation's page looks: its own colour and whether it opens without a photo (migration 235), and the two colours that go with
 * that one (migration 241).
 *
 * Until a migration is applied its columns are not there, and asking for them fails the whole read. `readWithLook` asks for all of them,
 * and each time the database says that one does not exist asks again without the newest: a page without a look is a page, no page is a fault.
 */
export const LOOK_COLUMNS = ["page_colour", "page_plain", "page_accent", "page_ground"] as const;
const SINCE_235 = LOOK_COLUMNS.slice(0, 2);
const UNDEFINED_COLUMN = "42703";

type Answer = { error: { code?: string } | null };

export async function readWithLook<A extends Answer>(columns: readonly string[], ask: (columns: string) => PromiseLike<A>): Promise<A> {
  let answer = await ask([...columns, ...LOOK_COLUMNS].join(","));
  for (const look of [SINCE_235, []]) {
    if (answer.error?.code !== UNDEFINED_COLUMN) break;
    answer = await ask([...columns, ...look].join(","));
  }
  return answer;
}

/** The same for places, whose looks are a table of their own (place_looks): PostgREST answers that it knows no such relation until it is there. */
const PLACE_LOOK = "place_looks(*)";
const UNKNOWN_RELATION = "PGRST200";
export async function readWithPlaceLook<A extends Answer>(columns: readonly string[], ask: (columns: string) => PromiseLike<A>): Promise<A> {
  const answer = await ask([...columns, PLACE_LOOK].join(","));
  return answer.error?.code === UNKNOWN_RELATION ? ask(columns.join(",")) : answer;
}

const COLOUR = /^#[0-9a-f]{6}$/;
/** A colour as the database keeps it, null for none, undefined for something that is no colour. */
export function cleanColour(value: unknown): string | null | undefined {
  if (value === null || value === "") return null;
  const colour = typeof value === "string" ? value.trim().toLowerCase() : "";
  return COLOUR.test(colour) ? colour : undefined;
}

const part = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? Math.round(v * 1000) / 1000 : null);
/** The spot in a photo that has to stay in sight, or null for none. Anything else in it is dropped. */
export function cleanFocus(value: unknown): CoverFocus | null {
  if (!value || typeof value !== "object") return null;
  const { x, y, r } = value as Record<string, unknown>;
  const at = { x: part(x, 0, 1), y: part(y, 0, 1), r: part(r, 0.1, 10) };
  return at.x === null || at.y === null || at.r === null ? null : (at as CoverFocus);
}

/**
 * May this address become a cover of that organisation? Only a picture this very person uploaded to Connect (the path of an upload is made by the
 * server and starts with their own id: api/media/upload), so no address of somebody else's making reaches a page.
 */
export function ownUpload(url: string, userId: string): boolean {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  if (!base) return false;
  const folder = `${base}/storage/v1/object/public/event-images/${userId}/`;
  return url.startsWith(folder) && /^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(url.slice(folder.length)) && !url.includes("..");
}
