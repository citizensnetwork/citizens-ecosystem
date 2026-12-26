/**
 * A Place's raised pull-up shows the Place's own events and posts, not everything its owner runs (QA review, 2026-12-22:
 * a trust in Atteridgeville seemed to run a dinner in Waterkloof). `ListingPullUp.ownRows` in `src/frontend/app/pull-up.tsx`.
 */
import React from "react";
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserJs } from "./support/browserJs";

type Row = { id: string };
type OwnRows = (
  item: unknown, type: string, orgId: string | null, events: unknown, newsPosts: unknown, places: unknown, now: number,
) => { events: Row[]; posts: Row[] };
let ownRows: OwnRows;

function load(file: string) {
  const src = readFileSync(join(process.cwd(), "src/frontend/app", file), "utf8");
  new Function("window", "React", "document", browserJs(src))(window, React, document);
}

beforeAll(() => {
  const w = window as unknown as Record<string, unknown>;
  w.Icon = function Icon() { return null; };
  w.UI = { safeUrl: (u: unknown) => (/^https:\/\//i.test(String(u || "").trim()) ? String(u).trim() : "") };
  load("data.tsx");
  load("map-v2-strings.tsx");
  load("map-v2-time.tsx");
  load("map-v2-card.tsx");
  load("pull-up.tsx");
  ownRows = (window as unknown as { ListingPullUp: { ownRows: OwnRows } }).ListingPullUp.ownRows;
});

const NOW = Date.parse("2026-12-22T09:00:00Z");
const OWNER = "owner-1";
const place = { id: "p1", organizerId: OWNER };
const events = [
  { id: "here-later", organizerId: OWNER, placeId: "p1", startsAt: "2027-01-10T09:00:00Z" },
  { id: "here-soon", organizerId: OWNER, placeId: "p1", startsAt: "2027-01-02T09:00:00Z" },
  { id: "elsewhere", organizerId: OWNER, placeId: "p2", startsAt: "2027-01-03T09:00:00Z" },
  { id: "no-place", organizerId: OWNER, startsAt: "2027-01-04T09:00:00Z" },
  { id: "here-done", organizerId: OWNER, placeId: "p1", startsAt: "2026-12-01T09:00:00Z" },
  { id: "here-off", organizerId: OWNER, placeId: "p1", startsAt: "2027-01-05T09:00:00Z", status: "cancelled" },
];
const posts = [
  { id: "old", contributorId: OWNER, date: "2026-12-01" },
  { id: "new", contributorId: OWNER, date: "2026-12-20" },
  { id: "theirs", contributorId: "someone-else", date: "2026-12-21" },
];

describe("ownRows: what a listing's pull-up shows as its own", () => {
  it("gives a Place only the upcoming events held at it, soonest first", () => {
    const r = ownRows(place, "place", OWNER, events, posts, [place, { id: "p2", organizerId: OWNER }], NOW);
    expect(r.events.map((e) => e.id)).toEqual(["here-soon", "here-later"]);
  });

  it("leaves the owner's posts off a Place when the owner has other places", () => {
    const r = ownRows(place, "place", OWNER, events, posts, [place, { id: "p2", organizerId: OWNER }], NOW);
    expect(r.posts).toEqual([]);
  });

  it("shows the owner's posts, newest first, when the Place is the owner's only one", () => {
    const r = ownRows(place, "place", OWNER, events, posts, [place, { id: "p9", organizerId: "someone-else" }], NOW);
    expect(r.posts.map((p) => p.id)).toEqual(["new", "old"]);
  });

  it("keeps an Event's row of its organiser's other upcoming events", () => {
    const ev = { id: "elsewhere", organizerId: OWNER };
    const r = ownRows(ev, "event", OWNER, events, posts, [], NOW);
    expect(r.events.map((e) => e.id)).toEqual(["here-soon", "no-place", "here-later"]);
    expect(r.posts.map((p) => p.id)).toEqual(["new", "old"]);
  });

  it("is empty with no listing or no owner", () => {
    expect(ownRows(null, "place", OWNER, events, posts, [], NOW)).toEqual({ events: [], posts: [] });
    expect(ownRows({ id: "x" }, "event", null, events, posts, [], NOW)).toEqual({ events: [], posts: [] });
  });
});
