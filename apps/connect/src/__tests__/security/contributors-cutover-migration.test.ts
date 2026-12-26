// @vitest-environment node
/**
 * Static twin of migration 229 (no database in CI): people and organisations are apart, and stay apart. The behaviour is proved on a
 * real database by docs/audit/probes/229_contributors_cutover.probe.sql.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { PRIVATE_PROFILE_COLUMNS } from "./profileColumns";

const flat = readFileSync(join(process.cwd(), "../../supabase/migrations/229_contributors_cutover.sql"), "utf8")
  .replace(/--[^\n]*/g, "")
  .replace(/\s+/g, " ")
  .toLowerCase();

const SRC = join(process.cwd(), "src");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === "__tests__" ? [] : files(full);
    return /\.(ts|tsx|jsx|js)$/.test(name) ? [full] : [];
  });
const sources = files(SRC).map((full) => ({ file: relative(SRC, full).split("\\").join("/"), src: readFileSync(full, "utf8") }));

describe("migration 229", () => {
  it("is one transaction", () => {
    expect(flat.match(/\bbegin; /g)).toHaveLength(1);
    expect(flat.match(/\bcommit;/g)).toHaveLength(1);
  });

  it("pins the search_path of every function it writes", () => {
    const headers = [...flat.matchAll(/create or replace function (public\.\w+)\s*\((?:(?!as \$).)*?as \$/g)];
    expect(headers.length).toBeGreaterThan(40);
    for (const h of headers) expect(h[0], h[1]).toMatch(/set search_path (to|=) /);
  });

  it("leaves no role for an organisation on a person", () => {
    expect(flat).toContain("check (role in ('citizen', 'admin'))");
    expect(flat).toContain("check (contributor_status in ('not_applied', 'pending', 'rejected'))");
  });

  it("never opens contributors to a direct write", () => {
    expect(flat).not.toMatch(/grant [^;]*\b(insert|update|delete|all)\b[^;]* on (table )?public\.contributors to [^;]*(anon|authenticated)/);
  });
});

describe("the app after migration 229", () => {
  it("asks nobody whether their role is contributor", () => {
    const asks = sources.filter(({ src }) => /\.eq\(\s*["']role["'],\s*["']contributor["']\s*\)/.test(src)).map((s) => s.file);
    expect(asks).toEqual([]);
  });

  it("reads an organisation's private columns only in routes that run on the service-role client", () => {
    const priv = new Set<string>(PRIVATE_PROFILE_COLUMNS);
    const bad: string[] = [];
    for (const { file, src } of sources) {
      for (const m of src.matchAll(/(\w+)\s*\.from\(\s*["']contributors["']\s*\)\s*\.select\(\s*["'`]([^"'`]*)["'`]/g)) {
        const cols = m[2].split(",").map((c) => c.trim().replace(/^\w+:/, ""));
        if (m[1] !== "admin" && cols.some((c) => c === "*" || priv.has(c))) bad.push(`${file}: ${m[1]} reads ${m[2]}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("writes to contributors only as the server, after the ownership check", () => {
    const writes = sources.flatMap(({ file, src }) =>
      [...src.matchAll(/(\w+(?:\(\))?)\s*\.from\(\s*["']contributors["']\s*\)\s*\.(update|insert|upsert|delete)\(/g)].map((m) => ({ file, client: m[1] })));
    expect(writes.length).toBeGreaterThan(5);
    for (const w of writes) expect(w.client, w.file).toMatch(/^(admin|createAdminClient\(\))$/);
  });
});
