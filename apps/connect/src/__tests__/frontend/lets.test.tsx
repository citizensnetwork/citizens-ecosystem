/**
 * "Let's…" gatherings (issue #313). Starters preset a category, the citizen cap
 * skips a known starter and still blocks an ordinary event, and the page lists
 * only public upcoming Let's rows. The database rule is migration 202.
 */
import React from "react";
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserJs } from "./support/browserJs";

type Starter = { id: string; label: string; category: string; icon: string };
type LetsApi = {
  STARTERS: Starter[];
  starterById: (id: unknown) => Starter | null;
  LETS_CAP: number;
  communityInsertBlocked: (input: { role?: string; letsStarter?: string; recentNonLets?: number; recentLets?: number; limit?: number; letsLimit?: number }) => boolean;
  letsUpdateBlocked: (input: { actor?: string; letsStarter?: string; nextLetsStarter?: string | null; category?: string; nextCategory?: string | null }) => boolean;
  upcomingLets: (events: unknown[], now?: number) => { id: string; title: string }[];
  fromApiRow: (row: unknown) => { id: string; letsStarter: string } | null;
  mergeActivities: (local: { id: string; title?: string }[], remote: { id: string; title?: string }[]) => { id: string; title?: string }[];
  letsFeedPath: (now?: Date) => string;
};

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");
const load = (file: string) => new Function("window", "React", "document", browserJs(read("src/frontend/app/" + file)))(window, React, document);

let L: LetsApi;
const showSignIn = vi.fn();
const openCreate = vi.fn();
const go = vi.fn();

beforeAll(() => {
  const w = window as unknown as Record<string, unknown>;
  w.Icon = function Icon({ name }: { name: string }) {
    return React.createElement("svg", { "data-icon": name });
  };
  w.MapV2Explore = {
    useNarrow: () => false,
    groupOf: (item: { category?: string }) => (item && item.category === "worship-prayer" ? "worship" : ""),
  };
  ["data.tsx", "lets-lib.tsx", "map-v2-strings.tsx", "lets.tsx"].forEach(load);
  L = w.LETS as LetsApi;
});

afterEach(() => {
  cleanup();
  showSignIn.mockClear();
  openCreate.mockClear();
  go.mockClear();
  vi.unstubAllGlobals();
});

function app(extra: Record<string, unknown> = {}) {
  (window as unknown as Record<string, unknown>).useApp = () => ({
    authed: true,
    events: [],
    showSignIn,
    openCreate,
    go,
    ...extra,
  });
}

describe("starters", () => {
  it("has the eight gatherings, each presetting an existing event category", () => {
    const data = loadFrontendData();
    expect(L.STARTERS.map((s) => s.id)).toEqual([
      "evangelise", "run", "pray", "worship", "social", "clean-up", "coffee", "flashmob",
    ]);
    for (const s of L.STARTERS) {
      expect(s.label.startsWith("Let's "), s.id).toBe(true);
      expect(data.EVENT_CATEGORIES.some((c: { id: string }) => c.id === s.category), s.category).toBe(true);
    }
    expect(L.starterById("pray")).toMatchObject({ category: "worship-prayer" });
    expect(L.starterById("nope")).toBeNull();
    expect(L.starterById("")).toBeNull();
  });
});

describe("the citizen cap", () => {
  const blocked = (over: Record<string, unknown>) =>
    L.communityInsertBlocked({ role: "citizen", recentNonLets: 1, limit: 1, ...over });

  it("keeps the ordinary cap at one and caps Let's rows at four", () => {
    expect(L.LETS_CAP).toBe(4);
    expect(L.communityInsertBlocked({ role: "citizen", recentNonLets: 0, limit: 1 })).toBe(false);
    expect(blocked({})).toBe(true);
    expect(blocked({ letsStarter: "pray", recentNonLets: 5, recentLets: 0 })).toBe(false);
    expect(blocked({ letsStarter: "pray", recentLets: 3 })).toBe(false);
    expect(blocked({ letsStarter: "flashmob", recentLets: 4 })).toBe(true);
    expect(L.communityInsertBlocked({ role: "citizen", letsStarter: "coffee", recentLets: 4 })).toBe(true);
  });

  it("does not treat an unknown marker as a Let's event, and does not cap a contributor", () => {
    expect(blocked({ letsStarter: "spam" })).toBe(true);
    expect(blocked({ letsStarter: "" })).toBe(true);
    expect(L.communityInsertBlocked({ role: "contributor", recentNonLets: 9, recentLets: 9, letsStarter: "pray" })).toBe(false);
    expect(L.communityInsertBlocked({ role: "admin", recentNonLets: 9, recentLets: 9 })).toBe(false);
    expect(L.communityInsertBlocked({})).toBe(false);
  });

  it("does not let Let's rows consume the ordinary cap", () => {
    expect(L.communityInsertBlocked({ role: "citizen", recentNonLets: 0, recentLets: 4, limit: 1, letsStarter: "" })).toBe(false);
  });

  it("rejects a category change or a cleared marker on a Let's row, and allows a title edit", () => {
    const row = { letsStarter: "pray", category: "worship-prayer" };
    expect(L.letsUpdateBlocked({ ...row, nextCategory: "sport-recreation" })).toBe(true);
    expect(L.letsUpdateBlocked({ ...row, nextLetsStarter: "" })).toBe(true);
    expect(L.letsUpdateBlocked({ ...row, nextLetsStarter: null })).toBe(true);
    expect(L.letsUpdateBlocked({ ...row })).toBe(false);
    expect(L.letsUpdateBlocked({ ...row, nextCategory: "sport-recreation", actor: "admin" })).toBe(false);
    expect(L.letsUpdateBlocked({ letsStarter: "", category: "church-services", nextCategory: "kids" })).toBe(false);
  });
});

describe("the list", () => {
  const NOW = Date.UTC(2026, 9, 10, 8, 0, 0);
  const event = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    title: id,
    category: "worship-prayer",
    letsStarter: "pray",
    status: "published",
    visibility: "public",
    startsAt: new Date(NOW + 86400000).toISOString(),
    location: "Church Square",
    ...extra,
  });

  it("keeps public upcoming Let's rows and drops ordinary, private, cancelled and finished ones", () => {
    const rows = L.upcomingLets([
      event("soon"),
      event("ordinary", { letsStarter: "" }),
      event("private", { visibility: "private" }),
      event("cancelled", { status: "cancelled" }),
      event("done", { startsAt: new Date(NOW - 3 * 86400000).toISOString(), endsAt: new Date(NOW - 86400000).toISOString() }),
    ], NOW);
    expect(rows.map((r) => r.id)).toEqual(["soon"]);
  });

  it("reads a feed row only when the starter is known", () => {
    expect(L.fromApiRow({ id: "a", title: "Pray", lets_starter: "pray", date: "2026-10-12T09:00:00.000Z", category: "worship-prayer" })?.letsStarter).toBe("pray");
    expect(L.fromApiRow({ id: "b", lets_starter: "nope" })).toBeNull();
    expect(L.fromApiRow(null)).toBeNull();
  });

  it("lets a just-created local row stay beside the feed, with the feed winning on the same id", () => {
    const merged = L.mergeActivities(
      [{ id: "local", title: "Local" }, { id: "both", title: "Old" }],
      [{ id: "both", title: "Fresh" }, { id: "remote", title: "Remote" }],
    );
    expect(merged.map((r) => r.id)).toEqual(["both", "local", "remote"]);
    expect(merged[0]).toMatchObject({ title: "Fresh" });
  });

  it("asks the events feed for Let's rows only", () => {
    const url = new URL(L.letsFeedPath(new Date(2026, 9, 10, 15, 0)), "https://x.example");
    expect(url.pathname).toBe("/api/v1/events");
    expect(url.searchParams.get("lets")).toBe("1");
    expect(url.searchParams.get("limit")).toBe("100");
    expect(url.searchParams.get("from")).toBeTruthy();
  });
});

describe("the page", () => {
  it("opens creation for a signed-in citizen and asks a guest to sign in", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [] }) }));
    app({ authed: false });
    render(React.createElement((window as unknown as { LetsPage: React.ComponentType }).LetsPage));
    fireEvent.click(screen.getByRole("button", { name: "Let's Pray" }));
    expect(showSignIn).toHaveBeenCalledTimes(1);
    expect(openCreate).not.toHaveBeenCalled();
    cleanup();

    app({ authed: true });
    render(React.createElement((window as unknown as { LetsPage: React.ComponentType }).LetsPage));
    fireEvent.click(screen.getAllByRole("button", { name: "Let's Evangelise" })[0]);
    expect(openCreate).toHaveBeenCalledWith("event", null, { letsStarter: "evangelise" });
    await screen.findByText("No gatherings yet. Start one above.");
  });

  it("lists a Let's event, hides an ordinary one, and links to Kingdom Projects", async () => {
    // a week ahead of the run: the page drops finished events against the real clock (a fixed date here went stale
    // on 2026-12-02 and failed every run after it)
    const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [{
          id: "11111111-1111-4111-8111-111111111111",
          title: "A very long gathering name that should stay on two lines",
          lets_starter: "clean-up",
          category: "community-upliftment",
          date: nextWeek,
          location: "Church Square, Pretoria",
        }],
      }),
    }));
    app({
      events: [{
        id: "ordinary",
        title: "Sunday service",
        category: "church-services",
        letsStarter: "",
        status: "published",
        visibility: "public",
        startsAt: nextWeek,
      }],
    });
    render(React.createElement((window as unknown as { LetsPage: React.ComponentType }).LetsPage));
    const card = await screen.findByRole("button", { name: /A very long gathering name/ });
    expect(card.getAttribute("data-mv2")).toBe("lets-card");
    expect(screen.queryByText("Sunday service")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Kingdom Projects" }));
    expect(go).toHaveBeenCalledWith("community");
  });

  it("shows an error with a retry when the feed fails and nothing is loaded", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    app();
    render(React.createElement((window as unknown as { LetsPage: React.ComponentType }).LetsPage));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load gatherings.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("is wired into the nav, the shell and the build, and events still carry Report", () => {
    const html = read("src/frontend/index.html");
    const build = read("scripts/build-frontend.js");
    const shell = read("src/frontend/app/shell.tsx");
    expect(html.indexOf('src="app/lets-lib.tsx')).toBeGreaterThan(html.indexOf('src="app/data.tsx'));
    expect(html.indexOf('src="app/lets-lib.tsx')).toBeLessThan(html.indexOf('src="app/store.tsx'));
    expect(html.indexOf('src="app/lets.tsx')).toBeLessThan(html.indexOf('src="app/shell.tsx'));
    expect(build.indexOf("'lets-lib.tsx'")).toBeGreaterThan(build.indexOf("'data.tsx'"));
    expect(build.indexOf("'lets.tsx'")).toBeLessThan(build.indexOf("'shell.tsx'"));
    expect(shell).toContain("page: 'lets'");
    // Let's… and Kingdom Projects sit under Do (rail and phone nav alike)
    expect(shell).toMatch(/RAIL_DO = \[\s*\{ page: 'lets'[^}]*\},\s*\{ page: 'community', label: 'Kingdom Projects' \}/);
    expect(shell).toContain("case 'lets'");
    expect(shell).toContain("case 'community'");
    const profiles = read("src/frontend/app/listing-pages.tsx");
    expect(profiles).toContain("targetType: type, targetId: item.id");
    expect(profiles).not.toContain("letsStarter");
  });
});

function loadFrontendData(): { EVENT_CATEGORIES: { id: string }[] } {
  return (window as unknown as { DATA: { EVENT_CATEGORIES: { id: string }[] } }).DATA;
}

describe("styles use tokens", () => {
  it("paints a selected starter with the accent token and clamps a long title", () => {
    const css = read("src/frontend/assets/map-v2.css");
    const block = css.slice(css.indexOf("/* ── 4o."));
    expect(block).toContain("background: var(--accent);");
    expect(block).toContain("color: var(--accent-contrast);");
    expect(block).toContain("color: var(--accent-ink);");
    expect(block).toContain("-webkit-line-clamp: 2");
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
