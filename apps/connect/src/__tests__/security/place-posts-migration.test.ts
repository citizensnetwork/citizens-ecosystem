// @vitest-environment node
/**
 * Visitor posts on a Place (supabase/migrations/223_place_posts.sql): the static twin of the post-apply probe. A waiting post
 * must never reach anybody but its author, the Place's owner and team, and an admin, and nobody may approve their own.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(process.cwd(), "../..");
const raw = readFileSync(join(ROOT, "supabase/migrations/223_place_posts.sql"), "utf8").replace(/\r\n/g, "\n");
const code = raw.replace(/--[^\n]*/g, "");
const policy = (name: string) => new RegExp(`create policy ${name} [\\s\\S]*?;\\n`).exec(code)![0];
const fn = (name: string) => new RegExp(`create or replace function public\\.${name}\\([\\s\\S]*?\\n\\$\\$;`).exec(code)![0];

describe("223_place_posts", () => {
  it("runs in one transaction and has a post-apply probe", () => {
    expect(code.trim().startsWith("begin;")).toBe(true);
    expect(code.trim().endsWith("commit;")).toBe(true);
    expect(existsSync(join(ROOT, "docs/audit/probes/223_place_posts.probe.sql"))).toBe(true);
  });

  it("turns RLS on, starts from no rights, and never grants an update or who decided", () => {
    expect(code).toMatch(/alter table public\.place_posts enable row level security;/);
    expect(code).toMatch(/revoke all on table public\.place_posts from public, anon, authenticated;/);
    expect(code).not.toMatch(/grant [^;]*update[^;]*on table public\.place_posts/);
    expect(code).not.toMatch(/for update to/);
    const read = /grant select \(([^)]*)\)\s*on table public\.place_posts to anon, authenticated;/.exec(code);
    expect(read).not.toBeNull();
    expect(read![1]).not.toMatch(/decided_by/);
  });

  it("lets a person send only the text and the photo, as themselves, on a published place", () => {
    expect(code).toMatch(/grant insert \(place_id, author_id, body, image_url, image_alt\) on table public\.place_posts to authenticated;/);
    const p = policy("place_posts_insert");
    expect(p).toMatch(/author_id = \(select auth\.uid\(\)\)/);
    expect(p).toMatch(/pl\.status = 'published'/);
  });

  it("shows guests only approved posts of visible owners, without the signed-in-only team function", () => {
    const p = policy("place_posts_select_guest");
    expect(p).toMatch(/to anon\s*using \(\s*status = 'approved'\s*and/);
    expect(p).toMatch(/contributor_hidden/);
    expect(p).not.toMatch(/is_active_team_member/);
  });

  it("starts a visitor's post as pending: only a decider's own post is approved at once", () => {
    const f = fn("place_posts_before_insert");
    expect(f).toMatch(/new\.status := case when v_decider then 'approved' else 'pending' end;/);
    expect(f).toMatch(/v_owner = auth\.uid\(\) or public\.is_admin\(\) or public\.is_active_team_member\(v_owner, array\['editor'\]\)/);
    expect(f).toMatch(/place_post_waiting_limit/);
    expect(f).toMatch(/place_post_daily_limit/);
    expect(f).toMatch(/user_blocks/);
  });

  it("lets only the owner, an active editor or an admin decide, and tells a stranger nothing", () => {
    const f = fn("decide_place_post");
    expect(f).toMatch(/if v_uid is null then/);
    expect(f).toMatch(/elsif not public\.is_admin\(\) then\s*return jsonb_build_object\('success', false, 'reason', 'not_found'\);/);
    expect(f).not.toMatch(/viewer/);
    expect(code).toMatch(/revoke all on function public\.decide_place_post\(uuid, text\) from public, anon;/);
    expect(code).toMatch(/grant execute on function public\.decide_place_post\(uuid, text\) to authenticated;/);
  });

  it("pins every function's search_path and closes the trigger functions", () => {
    for (const name of ["place_posts_before_insert", "place_posts_notify_owner", "decide_place_post"]) {
      expect(fn(name), name).toMatch(/security definer\s*set search_path = ''/);
    }
    for (const name of ["place_posts_before_insert", "place_posts_notify_owner"]) {
      expect(code).toContain(`revoke all on function public.${name}() from public, anon, authenticated;`);
    }
  });

  it("keeps a photo inside the author's own folder", () => {
    expect(code).toMatch(/public\/profile-media\/' \|\| author_id::text \|\| '\/\[A-Za-z0-9\/\._-\]\+\$'/);
  });

  it("keeps every notification kind and report kind that existed", () => {
    const kinds = (file: string, constraint: string) => {
      const sql = readFileSync(join(ROOT, "supabase/migrations", file), "utf8").replace(/--[^\n]*/g, "");
      const m = new RegExp(`add constraint ${constraint} check \\(([\\s\\S]*?)\\);`).exec(sql);
      return [...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
    };
    const before = kinds("187_follower_notifications.sql", "notifications_type_check");
    const after = kinds("223_place_posts.sql", "notifications_type_check");
    expect(before.filter((k) => !after.includes(k))).toEqual([]);
    expect(after.filter((k) => !before.includes(k))).toEqual(["place_post_waiting", "place_post_approved"]);
    expect(kinds("223_place_posts.sql", "reports_target_type_check")).toEqual(["event", "user", "place", "comment", "conversation", "moment", "place_post"]);
  });
});
