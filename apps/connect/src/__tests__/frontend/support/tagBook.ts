/** The words of migration 234 as the database would answer them, read from the migration itself, so a test speaks of what ships. */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const sql = readFileSync(join(__dirname, "../../../../../../supabase/migrations/234_listing_tags.sql"), "utf8");
type Value = string | number | null | string[];

/** The rows of `insert into public.<table> (...) values ...;` */
export function rowsOf(table: string): Record<string, Value>[] {
  const at = sql.search(new RegExp(`insert into public\\.${table} \\(`));
  const text = sql.slice(at, sql.indexOf(";\n", at));
  const names = text.slice(text.indexOf("(") + 1, text.indexOf(")")).split(",").map((n) => n.trim());
  const token = /'((?:[^']|'')*)'|(\bnull\b)|(-?\d+(?:\.\d+)?)|(array\[)|(\]::text\[\])|([()])/g;
  token.lastIndex = text.indexOf(" values");
  const out: Record<string, Value>[] = [];
  let row: Value[] = [];
  let list: string[] | null = null;
  for (let m = token.exec(text); m; m = token.exec(text)) {
    const value: Value = m[1] !== undefined ? m[1].replace(/''/g, "'") : m[3] !== undefined ? Number(m[3]) : null;
    if (m[4]) list = [];
    else if (m[5]) { row.push(list ?? []); list = null; }
    else if (m[6] === "(") row = [];
    else if (m[6] === ")") out.push(Object.fromEntries(names.map((n, i) => [n, row[i]])));
    else if (list) list.push(String(value));
    else row.push(value);
  }
  return out;
}
export const TABLES = { tag_groups: rowsOf("tag_groups"), tags: rowsOf("tags"), tag_rules: rowsOf("tag_rules"), listing_hints: rowsOf("listing_hints") };
