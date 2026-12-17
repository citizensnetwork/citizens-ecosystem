// @vitest-environment node
/**
 * Event Connect default on the account (supabase/migrations/218_connect_default_prefs.sql): static twin of the post-apply probe.
 * Pins allow-list parity between the migration, the API route and NotificationPrefKey.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(process.cwd(), "../..");
const raw = readFileSync(join(ROOT, "supabase/migrations/218_connect_default_prefs.sql"), "utf8").replace(/\r\n/g, "\n");
const route = readFileSync(join(process.cwd(), "src/app/api/notifications/preferences/route.ts"), "utf8");
const dbTypes = readFileSync(join(process.cwd(), "src/types/db.ts"), "utf8");

const lines = raw.split("\n");
const start = lines.findIndex((l) => l.trim() === "begin;");
const end = lines.findIndex((l, i) => i > start && l.trim() === "commit;");
const body = lines
  .slice(start + 1, end)
  .join("\n")
  .replace(/^\n+|\n+$/g, "");
const code = body.replace(/--[^\n]*/g, "");

function fn(name: string): { header: string; text: string } {
  const m = new RegExp(`create or replace function public\\.${name}\\s*\\(`, "i").exec(code);
  expect(m, `${name} not defined`).not.toBeNull();
  const from = m!.index;
  const open = /\$([A-Za-z_]*)\$/.exec(code.slice(from))!;
  const tag = open[0];
  const close = code.indexOf(tag, from + open.index + tag.length);
  const header = code.slice(from, from + open.index);
  const text = code.slice(from + open.index + tag.length, close);
  return { header, text };
}

const keysIn = (text: string) => [...text.matchAll(/['"]([a-z_0-9]+)['"]/g)].map((m) => m[1]);

describe("218_connect_default_prefs", () => {
  it("is numbered 218 and not yet applied (file says NOT APPLIED)", () => {
    expect(raw).toMatch(/218_connect_default_prefs/);
    expect(raw).toMatch(/NOT APPLIED/);
  });

  const s = fn("update_notification_prefs");
  const flat = code;

  it("keeps SECURITY DEFINER, empty search_path, and authenticated-only execute", () => {
    expect(s.header).toMatch(/security definer/);
    expect(s.header).toMatch(/set search_path = ''/);
    expect(flat).toMatch(/revoke all on function public\.update_notification_prefs\(jsonb\) from public, anon;/);
    expect(flat).toMatch(/grant execute on function public\.update_notification_prefs\(jsonb\) to authenticated;/);
  });

  it("allows the six notification/privacy keys plus connect_ask/notify/calendar/reminder", () => {
    const sqlKeys = keysIn(/allowed_keys text\[\] := array\[([^\]]*)\]/.exec(s.text)![1]).sort();
    expect(sqlKeys).toEqual([
      "announcements",
      "connect_ask",
      "connect_calendar",
      "connect_notify",
      "connect_reminder",
      "contributor_updates",
      "event_reminders",
      "friends_activity",
      "share_considering",
      "weekly_digest",
    ]);
    const routeBlock = /const ALLOWED_PREF_KEYS = \[([\s\S]*?)\] as const;/.exec(route)![1].replace(/\/\/[^\n]*/g, "");
    expect(keysIn(routeBlock).sort()).toEqual(sqlKeys);
    const typeBlock = /export type NotificationPrefKey =([\s\S]*?);/.exec(dbTypes)![1];
    expect([...typeBlock.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]).sort()).toEqual(sqlKeys);
  });

  it("validates connect_reminder as none|15m|1h|1d and keeps other keys boolean", () => {
    expect(s.text).toMatch(/connect_reminder/);
    expect(s.text).toMatch(/reminder_values text\[\] := array\['none', '15m', '1h', '1d'\]/);
    expect(s.text).toMatch(/jsonb_typeof\(v\) is distinct from 'boolean'/);
    expect(s.text).toMatch(/unknown preference key/);
  });
});
