/** The lines of migrations 236 and 238 as the database would answer them, read from the migration itself, so a test speaks of what ships. */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const sql = readFileSync(join(__dirname, "../../../../../../supabase/migrations/236_listing_lines.sql"), "utf8");
/** The lines whose weekly times can say when they end (238). */
const ends = /set ends = true where key in \(([^)]*)\)/.exec(readFileSync(join(__dirname, "../../../../../../supabase/migrations/238_show_ends.sql"), "utf8"))![1];
type Value = string | number | boolean | null | string[];
const LISTS = ["kinds", "categories", "look_for"];

function rowsOf(table: string): Record<string, Value>[] {
  const out: Record<string, Value>[] = [];
  for (const at of sql.matchAll(new RegExp(`insert into public\\.${table} \\(`, "g"))) {
    const text = sql.slice(at.index, sql.indexOf(";\n", at.index));
    const names = text.slice(text.indexOf("(") + 1, text.indexOf(")")).split(",").map((n) => n.trim());
    const token = /'((?:[^']|'')*)'|\b(null|true|false)\b|(-?\d+)|([()])/g;
    token.lastIndex = text.indexOf(" values");
    let row: Value[] = [];
    for (let m = token.exec(text); m; m = token.exec(text)) {
      if (m[4] === "(") row = [];
      else if (m[4] === ")") {
        out.push(Object.fromEntries(names.map((n, i) => {
          const v = row[i];
          return [n, LISTS.includes(n) && typeof v === "string" ? v.slice(1, -1).split(",").filter(Boolean) : v];
        })));
      } else row.push(m[1] !== undefined ? m[1].replace(/''/g, "'") : m[2] ? (m[2] === "null" ? null : m[2] === "true") : Number(m[3]));
    }
  }
  return out;
}
export const LINES = {
  listing_line_kinds: rowsOf("listing_line_kinds").map((k): Record<string, Value> => ({ ...k, kinds: k.kinds || ["place", "contributor"], ends: ends.includes(`'${k.key}'`) })),
  listing_line_choices: rowsOf("listing_line_choices").map((c): Record<string, Value> => ({ ...c, category: c.category || "" })),
  listing_rechecks: rowsOf("listing_rechecks"),
};
/** The next New Year's Day, whatever day the tests run: a holiday that has passed is not offered any more. */
export const NEW_YEAR = `${new Date().getFullYear() + 1}-01-01`;
export const HOLIDAYS = [{ day: NEW_YEAR, name: "New Year's Day" }, { day: `${NEW_YEAR.slice(0, 4)}-03-26`, name: "Good Friday" }];
