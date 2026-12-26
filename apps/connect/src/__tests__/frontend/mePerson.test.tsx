/**
 * Me, as yourself (src/frontend/app/me-person.tsx) and the links behind "Change" (connect-me.tsx, tidy).
 */
import React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { browserJs } from "./support/browserJs";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const w = window as any;
const load = (file: string) => new Function("window", "React", "document", browserJs(readFileSync(join(process.cwd(), "src/frontend/app", file), "utf8")))(window, React, document);
beforeAll(() => {
  w.WORLD = { term: () => "Citizen", t: (k: string) => k };
  ["location-lib.tsx", "data.tsx", "portal-lib.tsx", "map-v2-strings.tsx", "map-v2-time.tsx", "map-v2-nearby.tsx", "map-v2-explore.tsx", "me-person.tsx", "connect-me.tsx"].forEach(load);
});

const NOW = Date.parse("2026-12-26T10:00:00Z");
const ev = (id: string, category: string, startsAt: string, more = {}) => ({ id, title: id, category, startsAt, status: "published", ...more });
const HERE = { lat: -25.75, lng: 28.23 };

describe("what somebody is looking for", () => {
  const find = (more = {}) => w.MePerson.matches({ events: [], places: [], chosen: ["serve"], skip: new Set(), now: NOW, here: null, near: 50, ...more }).map((f: { id: string }) => f.id);

  it("stands for categories that exist, each with words", () => {
    const known = new Set(Object.keys(w.MapV2Explore.GROUP_OF));
    for (const r of w.MePerson.REASONS) {
      expect(w.MapV2Strings.me.reasons[r.id], r.id).toBeTruthy();
      for (const c of r.cats) expect(known.has(c), c).toBe(true);
    }
  });

  it("brings nothing until something is chosen, and forgets a reason it does not know", () => {
    const events = [ev("a", "outreach-missions", "2026-12-28T10:00:00Z")];
    expect(find({ events, chosen: [] })).toEqual([]);
    expect(find({ events, chosen: ["gone"] })).toEqual([]);
    expect(find({ events })).toEqual(["a"]);
  });

  it("is what is still to come, soonest first, and not what they already go to", () => {
    const events = [ev("late", "outreach-missions", "2026-12-30T10:00:00Z"), ev("soon", "community-upliftment", "2026-12-27T10:00:00Z"), ev("over", "outreach-missions", "2026-12-01T10:00:00Z"), ev("mine", "outreach-missions", "2026-12-27T09:00:00Z"), ev("other", "worship-prayer", "2026-12-27T10:00:00Z"), ev("off", "outreach-missions", "2026-12-27T10:00:00Z", { status: "cancelled" })];
    expect(find({ events, skip: new Set(["mine"]) })).toEqual(["soon", "late"]);
  });

  it("keeps to the nearby distance once the map knows where they are", () => {
    const places = [{ id: "cape", name: "Cape", category: "outreach-missions", lat: -33.9, lng: 18.4 }, { id: "far", name: "A far", category: "outreach-missions", lat: -25.85, lng: 28.23 }, { id: "close", name: "Close", category: "outreach-missions", lat: -25.76, lng: 28.23 }];
    expect(find({ places, here: HERE })).toEqual(["close", "far"]);
    expect(find({ places })).toEqual(["far", "cape", "close"]);     // by name, when nothing can be measured
  });
});

describe("a link somebody typed", () => {
  it.each([
    ["website", "annbaker.example", "https://annbaker.example"], ["website", "http://a.example/x", "http://a.example/x"], ["website", "javascript:alert(1)", null], ["website", "hello there", null], ["website", " ", ""],
    ["instagram", "@ann.b", "ann.b"], ["instagram", "https://www.instagram.com/ann.b/?hl=en", "ann.b"], ["instagram", "ann b", null],
    ["whatsapp", "082 123 4567", "+27821234567"], ["whatsapp", "+44 7700 900123", "+447700900123"], ["whatsapp", "call me", null], ["whatsapp", "123", null],
  ])("%s: %s", (kind, typed, kept) => { expect(w.ConnectMe.tidy(kind, typed)).toBe(kept); });
});
