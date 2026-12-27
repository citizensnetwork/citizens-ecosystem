// @vitest-environment node
/**
 * What a person says about themself (supabase/migrations/230_person_details.sql): the static twin of the post-apply probe.
 * A phone number and "who can message me" live here, so this pins who can read a row and that both ways to start a chat ask.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(process.cwd(), "../..");
const code = readFileSync(join(ROOT, "supabase/migrations/230_person_details.sql"), "utf8").replace(/\r\n/g, "\n").replace(/--[^\n]*/g, "");
const body = (name: string) => new RegExp(`function public\\.${name}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;`).exec(code)![1];

describe("230_person_details", () => {
  it("runs in one transaction and has a post-apply probe", () => {
    expect(code.trim().startsWith("begin;")).toBe(true);
    expect(code.trim().endsWith("commit;")).toBe(true);
    expect(existsSync(join(ROOT, "docs/audit/probes/230_person_details.probe.sql"))).toBe(true);
  });

  it("lets a person reach their own row and nobody else's", () => {
    expect(code).toMatch(/alter table public\.person_details enable row level security;/);
    expect(code).toMatch(/revoke all on table public\.person_details from public, anon, authenticated;/);
    expect(code).not.toMatch(/grant [^;]*on table public\.person_details to anon/);
    const policies = code.match(/create policy person_details[^;]*;/g)!;
    expect(policies).toHaveLength(3);
    for (const p of policies) expect(p).toContain("profile_id = (select auth.uid())");
  });

  it("gives the number to friends only, and nothing of a private person to a stranger", () => {
    expect(body("person_details_shown")).toContain("case when v.near then d.whatsapp_number end");
    expect(body("person_details_shown")).toContain("(p.discoverable or v.near)");
  });

  it("asks before either way of starting a chat, after looking for one that exists", () => {
    const one = body("find_or_create_conversation");
    expect(one.indexOf("return conv_id")).toBeLessThan(one.indexOf("not_taking_messages"));
    expect(one.indexOf("not_taking_messages")).toBeLessThan(one.indexOf("insert into public.conversations"));
    const org = body("open_contributor_conversation");
    expect(org.indexOf("not_taking_messages")).toBeLessThan(org.indexOf("insert into public.conversations"));
  });

  it("closes the inner questions to the API, and an owner cannot walk out", () => {
    expect(code).toMatch(/revoke all on function public\.are_friends\(uuid, uuid\) from public, anon, authenticated;/);
    expect(code).toMatch(/revoke all on function public\.takes_messages\(uuid, boolean\) from public, anon, authenticated;/);
    expect(body("leave_team")).toContain("t.role <> 'owner'");
  });
});
