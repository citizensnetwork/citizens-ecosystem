/** store.tsx addDates: the other dates of one event. Each is an event of its own, followers hear about it once, nothing half made stays. */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserJs } from "./support/browserJs";

type Row = Record<string, unknown>;
const src = readFileSync(join(process.cwd(), "src/frontend/app/store.tsx"), "utf8");
const part = src.slice(src.indexOf("const SAME_ON_EACH_DATE"), src.indexOf("// Slice C: keep event_photos"));

const words = { cost: "free", know: [] };
function world(answer: { made?: Row; listed?: (ids: string[]) => Row }) {
  const calls: [string, unknown][] = [];
  const from = () => ({
    insert: (rows: Row[]) => { calls.push(["insert", rows]); return { select: async () => answer.made ?? { data: rows.map((_, i) => ({ id: `d${i + 1}` })), error: null } }; },
    update: (row: Row) => ({ in: (_: string, ids: string[]) => { calls.push(["update", [row, ids]]); return { select: async () => (answer.listed ? answer.listed(ids) : { data: ids.map((id) => ({ id })), error: null }) }; } }),
    delete: () => ({ in: async (_: string, ids: string[]) => { calls.push(["delete", ids]); return { error: null }; } }),
  });
  const save = vi.fn(async () => true);
  const win = { CCDetails: { save }, CCTags: { save: vi.fn(async () => true) }, CC_SUPABASE: { from }, DATA: { SOCIAL_COLUMNS: { event: { instagram: "instagram_url" } } } };
  const to24 = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  const add = new Function("window", "to24", "syncListingGallery", "adaptEvent", "console", `${browserJs(part)}\nreturn addDates;`)(win, to24, async () => ["g"], (r: Row) => r, { warn: vi.fn() });
  return { add: add as (first: Row, days: string[], form: Row, user: string) => Promise<Row[]>, calls, save };
}
const first = { id: "e1", title: "Supper", date: new Date("2027-01-05T18:30").toISOString(), end_time: new Date("2027-01-05T20:00").toISOString(), created_by: "c1", instagram_url: "https://instagram.com/x", visibility: "public", status: "published" };

describe("addDates", () => {
  it("puts them in unlisted, at the same time of day and as long, then lists them in one step", async () => {
    const { add, calls, save } = world({});
    expect(await add(first, ["2027-01-12", "2027-01-19"], { gallery: [], details: words }, "u")).toHaveLength(2);
    expect(calls.map((c) => c[0])).toEqual(["insert", "update"]);
    const rows = calls[0][1] as Row[];
    expect(rows[0]).toMatchObject({ title: "Supper", created_by: "c1", instagram_url: "https://instagram.com/x", visibility: "private", date: new Date("2027-01-12T18:30").toISOString(), end_time: new Date("2027-01-12T20:00").toISOString() });
    expect(rows[0]).not.toHaveProperty("id");
    expect(calls[1][1]).toEqual([{ visibility: "public" }, ["d1", "d2"]]);
    expect(save.mock.calls).toEqual([["event", "d1", words], ["event", "d2", words]]);
  });
  it("takes out again what could not be listed", async () => {
    const some = world({ listed: (ids) => ({ data: [{ id: ids[0] }], error: null }) });
    expect(await some.add(first, ["2027-01-12", "2027-01-19"], { gallery: [], details: words }, "u")).toHaveLength(1);
    expect(some.calls[2]).toEqual(["delete", ["d2"]]);
    const none = world({ listed: () => ({ data: null, error: { message: "no" } }) });
    expect(await none.add(first, ["2027-01-12"], { gallery: [], details: words }, "u")).toEqual([]);
    expect(none.calls[2]).toEqual(["delete", ["d1"]]);
  });
  it("lists nothing when they could not be made", async () => {
    const { add, calls } = world({ made: { data: null, error: { message: "no" } } });
    expect(await add(first, ["2027-01-12"], { gallery: [], details: words }, "u")).toEqual([]);
    expect(calls).toHaveLength(1);
  });
});
