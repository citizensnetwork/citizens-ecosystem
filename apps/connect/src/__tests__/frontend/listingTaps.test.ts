/** What is counted on a listing (`src/frontend/app/taps.tsx`, migration 225): the kinds of tap, whose, and nothing about the person. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TAP_ENTITIES, TAP_KINDS } from "@/lib/listingTaps";
import { loadFrontend } from "./support/loadFrontend";

type Api = {
  ENTITIES: string[]; KINDS: string[];
  kindOf: (href: string, here?: string) => { kind: string; platform: string } | null;
  parse: (v: string) => { type: string; id: string } | null;
  count: (type: string, id: string, kind: string, platform?: string) => boolean;
  opened: (type: string, id: string) => boolean;
  setOwner: (fn: (type: string, id: string) => boolean) => void;
};
const ID = "e0000000-0000-4000-8000-000000000001";
const HERE = "https://connect.example/e/1";
let sent: { path: string; body: Record<string, unknown> }[];
let T: Api;

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  vi.stubGlobal("fetch", (path: string, init: { body: string }) => { sent.push({ path, body: JSON.parse(init.body) }); return Promise.resolve({ ok: true }); });
  const data = loadFrontend("data.tsx").DATA;
  T = loadFrontend("taps.tsx", { DATA: data }).CCTaps as Api;
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("counting a listing's taps", () => {
  it("keeps the same lists as the server and the database", () => {
    expect(T.ENTITIES).toEqual([...TAP_ENTITIES]);
    expect(T.KINDS).toEqual([...TAP_KINDS]);
    const sql = readFileSync(join(process.cwd(), "../../supabase/migrations/225_pop_ups_taps_display.sql"), "utf8");
    expect(sql).toContain("create table if not exists public.listing_taps");
    // migration 226 restates the list with the Updates of an event
    const now = readFileSync(join(process.cwd(), "../../supabase/migrations/226_event_updates.sql"), "utf8").match(/listing_taps_kind_check check \(kind in \(([^)]*)\)\)/)![1];
    expect(now.split(",").map((k) => k.trim().replace(/'/g, ""))).toEqual([...TAP_KINDS]);
  });
  it("sorts a link by where it goes", () => {
    expect(T.kindOf("https://www.google.com/maps/dir/?api=1&destination=1,2", HERE)?.kind).toBe("directions");
    expect(T.kindOf("https://www.instagram.com/someone", HERE)).toEqual({ kind: "social", platform: "instagram" });
    expect(T.kindOf("https://youtu.be/abc", HERE)).toEqual({ kind: "social", platform: "youtube" });
    expect(T.kindOf("https://kettle.example/menu", HERE)?.kind).toBe("website");
    expect(T.kindOf("mailto:hello@kettle.example", HERE)?.kind).toBe("email");
    expect(T.kindOf("https://notinstagram.com.evil.example/", HERE)?.kind).toBe("website");
    for (const none of ["tel:0120000000", "https://connect.example/c/x", "javascript:alert(1)", ""]) expect(T.kindOf(none, HERE)).toBeNull();
  });
  it("sends the listing, the kind and the platform, and nothing else", () => {
    expect(T.count("event", ID, "social", "youtube")).toBe(true);
    expect(T.count("event", ID, "website")).toBe(true);
    expect(sent.map((s) => s.body)).toEqual([{ entity_type: "event", entity_id: ID, kind: "social", platform: "youtube" }, { entity_type: "event", entity_id: ID, kind: "website" }]);
    expect(T.count("event", "demo-1", "website")).toBe(false);
    expect(T.count("person", ID, "website")).toBe(false);
    expect(T.count("event", ID, "nonsense")).toBe(false);
  });
  it("counts an opening once in a visit, and never a person's look at their own listing", () => {
    expect(T.opened("event", ID)).toBe(true);
    expect(T.opened("event", ID)).toBe(false);
    vi.runAllTimers();
    expect(sent).toHaveLength(1);
    T.opened("place", ID);
    T.setOwner((type) => type === "place");      // who is signed in is known a moment after the page is drawn
    vi.runAllTimers();
    expect(sent).toHaveLength(1);
  });
});
