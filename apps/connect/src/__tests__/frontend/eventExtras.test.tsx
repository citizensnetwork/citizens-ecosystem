/**
 * The three optional event lines (`src/frontend/app/event-extras.tsx`, migration 212): cleaning, what a save sends, and what
 * an edit leaves out so an event still saves before the migration is applied.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { browserJs } from './support/browserJs';

type Row = { purpose?: string | null; place_id?: string | null; bring_items?: string[] };
type Api = {
  cleanPurpose: (v: unknown) => string;
  cleanBring: (v: unknown) => string[];
  rowFor: (form: Record<string, unknown>, existing?: Record<string, unknown>) => Row;
  fromRow: (r: Record<string, unknown>) => { placeId: string; purpose: string; bringItems: string[] };
  PURPOSE_MAX: number;
  BRING_MAX: number;
  BRING_ITEM_MAX: number;
};

let X: Api;
beforeAll(() => {
  new Function('window', browserJs(readFileSync(join(process.cwd(), 'src/frontend/app/event-extras.tsx'), 'utf8')))(window);
  X = (window as unknown as { EventExtras: Api }).EventExtras;
});

describe('cleaning', () => {
  it('purpose is one trimmed line of at most 280 characters', () => {
    expect(X.cleanPurpose('  To pray\n together  ')).toBe('To pray together');
    expect(X.cleanPurpose('x'.repeat(400))).toHaveLength(280);
    expect(X.cleanPurpose(null)).toBe('');
    expect(X.cleanPurpose('a\u202Eb\u0000c')).toBe('abc');
  });

  it('bring takes text or a list, trims, drops blanks and repeats, and caps the count and length', () => {
    expect(X.cleanBring(' A Bible \n\n Water \nA Bible')).toEqual(['A Bible', 'Water']);
    expect(X.cleanBring(['  one ', '', 'one', 'two'])).toEqual(['one', 'two']);
    expect(X.cleanBring(Array.from({ length: 20 }, (_, i) => 'item ' + i))).toHaveLength(12);
    expect(X.cleanBring(['y'.repeat(200)])[0]).toHaveLength(80);
    expect(X.cleanBring(undefined)).toEqual([]);
  });
});

describe('what a save sends', () => {
  it('a new event with nothing set sends none of the three columns', () => {
    expect(X.rowFor({ purpose: '', placeId: '', bring: '' })).toEqual({});
    expect(X.rowFor({})).toEqual({});
  });

  it('a new event sends only the ones that are set', () => {
    expect(X.rowFor({ purpose: 'Pray', placeId: '', bring: '' })).toEqual({ purpose: 'Pray' });
    expect(X.rowFor({ purpose: '', placeId: 'p1', bring: 'A\nB' })).toEqual({
      place_id: 'p1',
      bring_items: ['A', 'B'],
    });
  });

  it('an edit that changes none of them sends none, so it still saves before the migration', () => {
    const existing = { purpose: 'Pray', placeId: 'p1', bringItems: ['A', 'B'] };
    expect(X.rowFor({ purpose: 'Pray', placeId: 'p1', bring: 'A\nB' }, existing)).toEqual({});
    expect(X.rowFor({ purpose: ' Pray ', placeId: 'p1', bring: ['A', 'B'] }, existing)).toEqual({});
  });

  it('an edit that clears one sends null (or an empty list) for it', () => {
    const existing = { purpose: 'Pray', placeId: 'p1', bringItems: ['A'] };
    expect(X.rowFor({ purpose: '', placeId: '', bring: '' }, existing)).toEqual({
      purpose: null,
      place_id: null,
      bring_items: [],
    });
  });
});

describe('reading', () => {
  it('fromRow tolerates a row from before the migration', () => {
    expect(X.fromRow({})).toEqual({ placeId: '', purpose: '', bringItems: [] });
    expect(X.fromRow({ place_id: 'p1', purpose: 'x', bring_items: ['a', 'a', 'b'] })).toEqual({
      placeId: 'p1',
      purpose: 'x',
      bringItems: ['a', 'b'],
    });
    expect(X.fromRow({ bring_items: 'not a list' })).toEqual({ placeId: '', purpose: '', bringItems: [] });
  });
});
