/**
 * The Place and Event pages (`src/frontend/app/listing-pages.tsx`): the pure helpers behind them (which events belong
 * to a place, the date line) and the circular link row the pull-up and the pages share (`MapV2Sheet.circleLinks`).
 */
import React from 'react';
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { browserJs } from './support/browserJs';

type Api = {
  eventsHere: (
    place: unknown,
    events: unknown,
    isPast: (e: { date?: string }) => boolean,
  ) => { upcoming: { id: string }[]; past: { id: string }[] };
  placeOfEvent: (ev: unknown, places: unknown) => { id: string } | null;
  ownersOnlyPlace: (place: unknown, places: unknown) => boolean;
  whenLine: (ev: unknown) => string;
  isDemo: (item: unknown) => boolean;
  DEMO_OWNER_ID: string;
};

const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');
const load = (file: string) =>
  new Function('window', 'React', 'document', browserJs(read('src/frontend/app/' + file)))(
    window,
    React,
    document,
  );
const w = window as unknown as Record<string, unknown>;
type Links = {
  webHref: (u: unknown) => string;
  telHref: (p: unknown) => string;
  mailHref: (e: unknown) => string;
};
let L: Api;
let A: Links;

beforeAll(() => {
  w.UI = {
    safeUrl: (u: unknown) => (/^https:\/\//i.test(String(u || '').trim()) ? String(u).trim() : ''),
  };
  w.ContributorProfile = {
    httpsUrl: (u: unknown) => (/^https:\/\//i.test(String(u || '').trim()) ? String(u).trim() : ''),
  };
  w.Icon = function Icon() {
    return null;
  };
  w.MapV2Strings = { sheet: { lp: {} } };
  load('listing-pages.tsx');
  L = w.ListingPages as Api;
  load('listing-actions.tsx');
  A = w.ListingActions as Links;
});

describe('links', () => {
  it('webHref adds https and refuses other schemes', () => {
    expect(A.webHref('example.org/x')).toBe('https://example.org/x');
    expect(A.webHref('http://example.org')).toBe('https://example.org');
    expect(A.webHref('javascript:alert(1)')).toBe('');
    expect(A.webHref('')).toBe('');
    expect(A.webHref(null)).toBe('');
  });

  it('telHref and mailHref accept only real numbers and addresses', () => {
    expect(A.telHref('+27 12 555-0100')).toBe('tel:+27125550100');
    expect(A.telHref('call me')).toBe('');
    expect(A.mailHref('hi@example.org')).toBe('mailto:hi@example.org');
    expect(A.mailHref('hi@example.org?bcc=x@y.z')).toBe('');
    expect(A.mailHref('nope')).toBe('');
  });
});

describe('events and places', () => {
  const past = (e: { date?: string }) => Date.parse(e.date || '') < Date.parse('2026-10-10');
  const events = [
    { id: 'a', date: '2026-11-01' },
    { id: 'b', date: '2026-10-20' },
    { id: 'c', date: '2026-09-01' },
    { id: 'd', date: '2026-08-01' },
    { id: 'x', date: '2026-10-30', status: 'cancelled' },
    { id: 'z', date: '2026-10-30' },
  ];

  it("eventsHere splits a place's events, soonest upcoming first and newest past first, and drops cancelled ones", () => {
    const r = L.eventsHere({ associatedEventIds: ['a', 'b', 'c', 'd', 'x'] }, events, past);
    expect(r.upcoming.map((e) => e.id)).toEqual(['b', 'a']);
    expect(r.past.map((e) => e.id)).toEqual(['c', 'd']);
  });

  it('eventsHere is empty for a place with no events', () => {
    expect(L.eventsHere({}, events, past)).toEqual({ upcoming: [], past: [] });
    expect(L.eventsHere(null, null, past)).toEqual({ upcoming: [], past: [] });
  });

  it('placeOfEvent names the place only when exactly one lists the event', () => {
    const places = [
      { id: 'p1', associatedEventIds: ['a'] },
      { id: 'p2', associatedEventIds: ['a', 'b'] },
      { id: 'p3' },
    ];
    expect(L.placeOfEvent({ id: 'b' }, places)?.id).toBe('p2');
    expect(L.placeOfEvent({ id: 'a' }, places)).toBeNull();
    expect(L.placeOfEvent({ id: 'q' }, places)).toBeNull();
  });

  it("placeOfEvent prefers the place the organiser chose, and falls back to the old guess when that place is not listed", () => {
    const places = [
      { id: 'p1', associatedEventIds: ['a'] },
      { id: 'p2', associatedEventIds: ['a', 'b'] },
    ];
    expect(L.placeOfEvent({ id: 'a', placeId: 'p1' }, places)?.id).toBe('p1');
    expect(L.placeOfEvent({ id: 'b', placeId: 'gone' }, places)?.id).toBe('p2');
    expect(L.placeOfEvent({ id: 'a', placeId: 'gone' }, places)).toBeNull();
  });

  it("eventsHere includes events that chose the place by placeId, once, with no duplicate", () => {
    const withIds = [...events, { id: 'e', date: '2026-12-01', placeId: 'p9' }, { id: 'f', date: '2026-12-02', placeId: 'other' }];
    const r = L.eventsHere({ id: 'p9', associatedEventIds: ['e', 'a'] }, withIds, past);
    expect(r.upcoming.map((e) => e.id)).toEqual(['a', 'e']);
  });

  it("ownersOnlyPlace is true only when the place is the one place its owner has (QA review, 2026-12-22)", () => {
    const pl = { id: 'p1', organizerId: 'o1' };
    expect(L.ownersOnlyPlace(pl, [pl, { id: 'p2', organizerId: 'o2' }])).toBe(true);
    expect(L.ownersOnlyPlace(pl, [pl, { id: 'p3', organizerId: 'o1' }])).toBe(false);
    expect(L.ownersOnlyPlace({ id: 'p4' }, [{ id: 'p4' }])).toBe(false);
    expect(L.ownersOnlyPlace(null, null)).toBe(false);
  });

  it('whenLine joins the day and the time range', () => {
    expect(L.whenLine({ date: '2026-10-10T10:00:00Z', time: '10:00', endTime: '12:00' })).toBe(
      'Saturday 10 October \u00b7 10:00 \u2013 12:00',
    );
    expect(L.whenLine({ date: '2026-10-10T10:00:00Z' })).toBe('Saturday 10 October');
    expect(L.whenLine({})).toBe('');
  });
});

describe('isDemo: listings owned by Citizens Builder are demo listings', () => {
  it('is true only for the Citizens Builder owner id', () => {
    expect(L.DEMO_OWNER_ID).toBe('5e1f0000-b017-4de2-8c11-000000000001');
    expect(L.isDemo({ organizerId: '5e1f0000-b017-4de2-8c11-000000000001' })).toBe(true);
    expect(L.isDemo({ organizerId: '0c2a658f-0000-4000-8000-000000000000' })).toBe(false);
    expect(L.isDemo({})).toBe(false);
    expect(L.isDemo(null)).toBe(false);
  });
});

describe('the demo note wording', () => {
  it('says plainly that demo places and events are not real', () => {
    const strings = read('src/frontend/app/map-v2-strings.tsx');
    expect(strings).toContain("demoPlace: 'Demo listing, not a real organisation. It shows how the app works.'");
    expect(strings).toContain("demoEvent: 'Demo event, not really happening. It shows how the app works.'");
  });
});
