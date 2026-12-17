/**
 * The columns migration 212 adds to `events`: the place an event happens at, what it is for, and what to bring. The public
 * event feed asks for them and, when the database does not have them yet (the migration is applied by the founder, after
 * merge), asks again without them so the map keeps working.
 */
export const EVENT_PLACE_COLUMNS = ["place_id", "purpose", "bring_items"] as const;

export function missingEventPlaceColumns(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const message = error.message || "";
  if (!/place_id|purpose|bring_items/i.test(message)) return false;
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    /does not exist|schema cache/i.test(message)
  );
}
