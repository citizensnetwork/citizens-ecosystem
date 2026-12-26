/**
 * About sections (`src/frontend/app/about-sections.tsx`, migration 216).
 *
 * The real component in jsdom against a fake Supabase client: the public view draws only the sections that have text (plain text,
 * collapsible), draws nothing when the table is missing or the id is a demo id, and the owner's editor loads the right row
 * (Contributor or one of their places), sends only what changed (a cleared section as null), and says so when the migration
 * has not been applied.
 */
import React from 'react';
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { browserJs } from './support/browserJs';

type Row = Record<string, unknown>;
type Api = {
  KINDS: string[];
  clean: (t: unknown) => string;
  fromRow: (r: Row | null) => Record<string, string>;
  patchFor: (v: Record<string, string>, e: Row | null) => Row;
  isUuid: (v: unknown) => boolean;
  View: React.ComponentType<{ contributorId: string; placeId?: string; Wrap?: React.ComponentType<{ id: string; title: string; children?: React.ReactNode }> }>;
  Card: React.ComponentType<{ contributorId: string; places?: Row[]; canEdit: boolean }>;
};
let X: Api;
const C = '11111111-1111-4111-8111-111111111111';
const P = '22222222-2222-4222-8222-222222222222';
const toast = vi.fn();

type Call = { op: string; payload?: unknown; filters: Record<string, unknown> };
let calls: Call[];
let reply: { select?: { data: unknown; error: unknown }; write?: { data: unknown; error: unknown } };

function fakeClient() {
  return {
    from(table: string) {
      expect(table).toBe('listing_about');
      const call: Call = { op: 'select', filters: {} };
      const chain: Record<string, unknown> = {};
      const done = () => {
        calls.push(call);
        return call.op === 'select' ? (reply.select ?? { data: null, error: null }) : (reply.write ?? { data: null, error: null });
      };
      chain.select = () => chain;
      chain.insert = (p: unknown) => { call.op = 'insert'; call.payload = p; return chain; };
      chain.update = (p: unknown) => { call.op = 'update'; call.payload = p; return chain; };
      chain.eq = (k: string, v: unknown) => { call.filters[k] = v; return chain; };
      chain.is = (k: string, v: unknown) => { call.filters[k] = v; return chain; };
      chain.maybeSingle = () => Promise.resolve(done());
      chain.single = () => Promise.resolve(done());
      return chain;
    },
  };
}

beforeAll(() => {
  const w = window as unknown as Record<string, unknown>;
  w.React = React;
  new Function('window', 'React', browserJs(readFileSync(join(process.cwd(), 'src/frontend/app/map-v2-strings.tsx'), 'utf8')))(window, React);
  w.Icon = function Icon({ name }: { name: string }) { return React.createElement('i', { 'data-icon': name }); };
  w.UI = {
    Button: function Button({ children, icon, variant, ...rest }: Record<string, unknown> & { children?: React.ReactNode }) { void icon; void variant; return React.createElement('button', rest, children); },
    Textarea: function Textarea(props: Record<string, unknown>) { return React.createElement('textarea', props); },
  };
  new Function('window', 'React', browserJs(readFileSync(join(process.cwd(), 'src/frontend/app/kept-lib.tsx'), 'utf8')))(window, React);
  new Function('window', 'React', browserJs(readFileSync(join(process.cwd(), 'src/frontend/app/about-sections.tsx'), 'utf8')))(window, React);
  X = (window as unknown as { AboutSections: Api }).AboutSections;
});

beforeEach(() => {
  calls = [];
  reply = {};
  const w = window as unknown as Record<string, unknown>;
  w.CC_SUPABASE = fakeClient();
  w.useApp = () => ({ toast, activeContributor: { slug: 'probe' } });
  toast.mockClear();
});
afterEach(cleanup);

describe('helpers', () => {
  it('cleans one section: no control or direction-override characters, trimmed, 2000 characters at most', () => {
    expect(X.clean('  Began in 1990  ')).toBe('Began in 1990');
    expect(X.clean('a\u202Eb\u0000c')).toBe('abc');
    expect(X.clean('line one\nline two')).toBe('line one\nline two');
    expect(X.clean('x'.repeat(2500))).toHaveLength(2000);
    expect(X.clean(null)).toBe('');
  });

  it('sends only what changed, and a cleared section as null', () => {
    const existing = { id: 'r1', history: 'Old', beliefs: null, involved: null, vision: 'Keep', schedules: null };
    expect(X.patchFor({ history: 'Old', beliefs: '', involved: '', vision: 'Keep', schedules: '' }, existing)).toEqual({});
    expect(X.patchFor({ history: ' New ', beliefs: '', involved: 'Join us', vision: '', schedules: '' }, existing))
      .toEqual({ history: 'New', involved: 'Join us', vision: null });
    expect(X.patchFor({ history: '', beliefs: '', involved: '', vision: '', schedules: '' }, null)).toEqual({});
  });

  it('only a uuid is an id', () => {
    expect(X.isUuid(C)).toBe(true);
    expect(X.isUuid('c1')).toBe(false);
  });
});

describe('the public sections', () => {
  const Wrap = ({ id, title, children }: { id: string; title: string; children?: React.ReactNode }) =>
    React.createElement('section', { 'data-wrap': id, 'aria-label': title }, React.createElement('h2', null, title), children);

  it('draws only the sections that have text, in order, as plain text', async () => {
    reply.select = { data: { id: 'r1', history: 'Began in 1990', beliefs: null, involved: '<b>Join a team</b>', vision: '', schedules: 'Sun 9:00' }, error: null };
    render(React.createElement(X.View, { contributorId: C, Wrap }));
    expect(await screen.findByText('Began in 1990')).toBeTruthy();
    expect(screen.getByText('About')).toBeTruthy();
    expect(Array.from(document.querySelectorAll('[data-about] summary')).map((s) => s.textContent)).toEqual(['History', 'How to get involved', 'Schedules']);
    expect(screen.getByText('<b>Join a team</b>')).toBeTruthy();
    expect(document.querySelector('[data-about] b')).toBeNull();
    expect(calls[0].filters).toEqual({ contributor_id: C, place_id: null });
  });

  it('a place asks for its own row', async () => {
    reply.select = { data: { id: 'r2', history: 'This building', beliefs: null, involved: null, vision: null, schedules: null }, error: null };
    render(React.createElement(X.View, { contributorId: C, placeId: P, Wrap }));
    expect(await screen.findByText('This building')).toBeTruthy();
    expect(calls[0].filters).toEqual({ contributor_id: C, place_id: P });
  });

  it('draws nothing for no row, an error, a missing table or a demo id', async () => {
    reply.select = { data: null, error: null };
    const a = render(React.createElement(X.View, { contributorId: C, Wrap }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(a.container.innerHTML).toBe('');
    cleanup();
    reply.select = { data: null, error: { code: '42P01', message: 'relation "listing_about" does not exist' } };
    const b = render(React.createElement(X.View, { contributorId: C, Wrap }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(b.container.innerHTML).toBe('');
    cleanup();
    const c = render(React.createElement(X.View, { contributorId: 'c1', Wrap }));
    expect(c.container.innerHTML).toBe('');
    expect(calls).toHaveLength(2);
  });
});

describe('the owner editor', () => {
  const places = [{ id: P, name: 'Brooklyn Campus', status: 'published' }, { id: 'not-a-uuid', name: 'Demo', status: 'published' }, { id: '33333333-3333-4333-8333-333333333333', name: 'Closed', status: 'cancelled' }];

  it('offers the Contributor page and the live places, and loads the chosen row', async () => {
    reply.select = { data: { id: 'r1', history: 'Began in 1990', beliefs: null, involved: null, vision: null, schedules: null }, error: null };
    render(React.createElement(X.Card, { contributorId: C, places, canEdit: true }));
    expect((await screen.findByRole('textbox', { name: 'History' }) as HTMLTextAreaElement).value).toBe('Began in 1990');
    const select = screen.getByLabelText('Which page are these sections for?') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.text)).toEqual(['My Contributor page', 'Brooklyn Campus']);
    reply.select = { data: null, error: null };
    fireEvent.change(select, { target: { value: P } });
    await waitFor(() => expect(calls.at(-1)?.filters).toEqual({ contributor_id: C, place_id: P }));
    await waitFor(() => expect((screen.getByRole('textbox', { name: 'History' }) as HTMLTextAreaElement).value).toBe(''));
  });

  it('creates the row on the first save, sending only the filled sections', async () => {
    reply.select = { data: null, error: null };
    reply.write = { data: { id: 'r9', history: 'Our story', beliefs: null, involved: null, vision: null, schedules: null }, error: null };
    render(React.createElement(X.Card, { contributorId: C, places, canEdit: true }));
    const save = await screen.findByRole('button', { name: 'Save sections' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByRole('textbox', { name: 'History' }), { target: { value: '  Our story ' } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Your About sections are saved.', 'gold'));
    const ins = calls.find((c) => c.op === 'insert')!;
    expect(ins.payload).toEqual({ contributor_id: C, place_id: null, history: 'Our story' });
  });

  it('updates the existing row by id, and a failed save says so', async () => {
    reply.select = { data: { id: 'r1', history: 'Old', beliefs: null, involved: null, vision: null, schedules: null }, error: null };
    reply.write = { data: null, error: { code: '42501' } };
    render(React.createElement(X.Card, { contributorId: C, places: [], canEdit: true }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'History' }), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save sections' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('We could not save that. Try again.', 'error'));
    const up = calls.find((c) => c.op === 'update')!;
    expect(up.payload).toEqual({ history: null });
    expect(up.filters).toEqual({ id: 'r1' });
  });

  it('words typed while a save is on its way stay, ready for the next save', async () => {
    reply.select = { data: null, error: null };
    reply.write = { data: { id: 'r9', history: 'Our story', beliefs: null, involved: null, vision: null, schedules: null }, error: null };
    render(React.createElement(X.Card, { contributorId: C, places: [], canEdit: true }));
    const history = await screen.findByRole('textbox', { name: 'History' }) as HTMLTextAreaElement;
    fireEvent.change(history, { target: { value: ' Our story ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save sections' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Vision' }), { target: { value: 'A united city' } });
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Your About sections are saved.', 'gold'));
    expect(history.value).toBe('Our story');
    expect((screen.getByRole('textbox', { name: 'Vision' }) as HTMLTextAreaElement).value).toBe('A united city');
    await waitFor(() => expect((screen.getByRole('button', { name: 'Save sections' }) as HTMLButtonElement).disabled).toBe(false));
  });

  it('the page cannot be switched while a save is on its way, so the answer lands on the page it was made for', async () => {
    reply.select = { data: null, error: null };
    reply.write = { data: { id: 'r9', history: 'Our story', beliefs: null, involved: null, vision: null, schedules: null }, error: null };
    render(React.createElement(X.Card, { contributorId: C, places: [{ id: P, name: 'Hall', status: 'published' }], canEdit: true }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'History' }), { target: { value: 'Our story' } });
    const page = screen.getByLabelText('Which page are these sections for?') as HTMLSelectElement;
    expect(page.disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Save sections' }));
    expect(page.disabled).toBe(true);
    await waitFor(() => expect(page.disabled).toBe(false));
  });

  it('a viewer reads but cannot save, and a missing table says it is not available yet', async () => {
    reply.select = { data: { id: 'r1', history: 'Old', beliefs: null, involved: null, vision: null, schedules: null }, error: null };
    const a = render(React.createElement(X.Card, { contributorId: C, places: [], canEdit: false }));
    expect((await screen.findByRole('textbox', { name: 'History' }) as HTMLTextAreaElement).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Save sections' })).toBeNull();
    a.unmount();
    reply.select = { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.listing_about' in the schema cache" } };
    render(React.createElement(X.Card, { contributorId: C, places: [], canEdit: true }));
    expect(await screen.findByText('About sections are not available yet.')).toBeTruthy();
  });
});
