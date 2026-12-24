/**
 * An event's Updates: posts of the organiser on the event (migration 226, public.broadcast_messages with entity_type 'event').
 * The database checks the same limits; these give a plain answer before it has to. The app's own copy of the two lengths is in
 * src/frontend/app/event-updates.jsx; updates.test.ts keeps them the same.
 */
export const UPDATE_MAX = 1000;
export const UPDATE_ALT_MAX = 300;
export const UPDATE_COLUMNS = "id, body, image_url, image_alt, comments_open, created_at";

// Everything but tab and line breaks among the control characters, and the characters that turn text around.
const BAD = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u202A-\u202E\u2066-\u2069]/g;
const UUID_FOLDER = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PHOTO = new RegExp(`^https://[a-z0-9-]+\\.supabase\\.co/storage/v1/object/public/profile-media/(${UUID_FOLDER})/[A-Za-z0-9/._-]+$`);

export function cleanUpdateBody(value: unknown): string {
  return typeof value === "string" ? value.replace(/\r\n?/g, "\n").replace(BAD, "").trim() : "";
}

/**
 * The photo of an update: none, or a file in the writer's own folder with a description. Returns the reason when it is refused.
 */
export function updatePhoto(
  url: unknown,
  alt: unknown,
  writerId: string,
): { image_url: string; image_alt: string } | null | { problem: string } {
  if (url === undefined || url === null || url === "") return null;
  const hit = typeof url === "string" && url.length <= 500 && !url.includes("..") ? PHOTO.exec(url) : null;
  if (!hit || hit[1] !== writerId) return { problem: "Upload the photo again" };
  const text = typeof alt === "string" ? alt.replace(/[\t\r\n]+/g, " ").replace(BAD, "").trim() : "";
  if (!text || text.length > UPDATE_ALT_MAX) return { problem: `Describe the photo in ${UPDATE_ALT_MAX} characters or fewer` };
  return { image_url: url as string, image_alt: text };
}

/** Row Level Security said no: the person does not look after this event. */
export function isRlsDenial(error: { code?: string; message?: string }): boolean {
  return error.code === "42501" || /row-level security/i.test(error.message ?? "");
}
