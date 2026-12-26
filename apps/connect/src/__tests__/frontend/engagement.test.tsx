/**
 * Reactions and comments (`src/frontend/app/engagement.tsx`, migration 214).
 *
 * The real component in jsdom against a fake Supabase client. Pins down what the founder decided: five fixed reactions with
 * public counts, one per person (tapping the same one takes it back, another moves it), a comment thread with the
 * author's first name only, comments plain text, guests sent to sign in, and a failed write put back so the screen never lies.
 */
import React from 'react';
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { browserJs } from './support/browserJs';

type Api = {
  Engagement: React.ComponentType<{ type: string; id: string; ownerId?: string }>;
  EMOJI: string[];
  isTarget: (t: string, id: unknown) => boolean;
  applyReaction: (c: Record<string, number>, m: string | null, t: string) => { counts: Record<string, number>; mine: string | null; write: string };
  canDelete: (c: { user_id: string }, me: string | null, owner: string | undefined, admin: boolean) => boolean;
};
let X: Api;
const POST = '11111111-1111-4111-8111-111111111111';
const ME = '22222222-2222-4222-8222-222222222222';
const OWNER = '33333333-3333-4333-8333-333333333333';
const OTHER = '44444444-4444-4444-8444-444444444444';

type Call = { table: string; op: string; payload?: unknown; filters: Record<string, unknown> };
let calls: Call[];
let tables: Record<string, { select?: unknown; error?: unknown; insertError?: unknown; inserted?: unknown }>;
let app: Record<string, unknown>;
const showSignIn = vi.fn();

function fakeClient() {
  return {
    from(table: string) {
      const call: Call = { table, op: 'select', filters: {} };
      const t = () => tables[table] || {};
      const chain: Record<string, unknown> = {};
      const done = () => {
        calls.push(call);
        if (call.op === 'select') return { data: t().select ?? [], error: t().error ?? null };
        if (call.op === 'insert') return { data: t().inserted ?? null, error: t().insertError ?? null };
        return { data: null, error: t().error ?? null };
      };
      chain.select = () => chain;
      chain.insert = (payload: unknown) => { call.op = 'insert'; call.payload = payload; return chain; };
      chain.update = (payload: unknown) => { call.op = 'update'; call.payload = payload; return chain; };
      chain.delete = () => { call.op = 'delete'; return chain; };
      chain.eq = (k: string, v: unknown) => { call.filters[k] = v; return chain; };
      chain.order = () => chain;
      chain.limit = () => chain;
      chain.maybeSingle = () => Promise.resolve(done());
      chain.single = () => Promise.resolve(done());
      chain.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(done()).then(res, rej);
      return chain;
    },
  };
}

beforeAll(() => {
  const w = window as unknown as Record<string, unknown>;
  w.React = React;
  const strings = readFileSync(join(process.cwd(), 'src/frontend/app/map-v2-strings.tsx'), 'utf8');
  new Function('window', 'React', browserJs(strings))(window, React);
  w.MapV2Time = { postedAgo: () => '2 h ago' };
  w.CCReport = { Action: ({ targetId }: { targetId: string }) => React.createElement('button', { 'data-report': 'comment', 'data-id': targetId }, 'Report') };
  new Function('window', 'React', browserJs(readFileSync(join(process.cwd(), 'src/frontend/app/engagement.tsx'), 'utf8')))(window, React);
  X = (window as unknown as { CCEngagement: Api }).CCEngagement;
});

beforeEach(() => {
  calls = [];
  tables = {};
  app = { realUser: { id: ME }, showSignIn, isAdmin: false };
  const w = window as unknown as Record<string, unknown>;
  w.useApp = () => app;
  w.CC_SUPABASE = fakeClient();
  showSignIn.mockClear();
});
afterEach(cleanup);

const mount = (ownerId?: string) => render(React.createElement(X.Engagement, { type: 'news_post', id: POST, ownerId }));

describe('helpers', () => {
  it('only a uuid of a known kind is a target', () => {
    expect(X.isTarget('news_post', POST)).toBe(true);
    expect(X.isTarget('event_bring', POST)).toBe(true);
    expect(X.isTarget('news_post', 'n-123')).toBe(false);
    expect(X.isTarget('moment', POST)).toBe(false);
  });

  it('one reaction per person: the same takes it back, another moves it', () => {
    expect(X.applyReaction({}, null, '🙏')).toEqual({ counts: { '🙏': 1 }, mine: '🙏', write: 'insert' });
    expect(X.applyReaction({ '🙏': 1 }, '🙏', '🙏')).toEqual({ counts: {}, mine: null, write: 'delete' });
    expect(X.applyReaction({ '🙏': 2 }, '🙏', '🔥')).toEqual({ counts: { '🙏': 1, '🔥': 1 }, mine: '🔥', write: 'update' });
  });

  it('who may delete a comment: the author, the owner of the post, an admin', () => {
    const c = { user_id: OTHER };
    expect(X.canDelete(c, ME, undefined, false)).toBe(false);
    expect(X.canDelete({ user_id: ME }, ME, undefined, false)).toBe(true);
    expect(X.canDelete(c, OWNER, OWNER, false)).toBe(true);
    expect(X.canDelete(c, ME, undefined, true)).toBe(true);
    expect(X.canDelete(c, null, OWNER, true)).toBe(false);
  });
});

describe('the component', () => {
  it('renders nothing for a demo id or without a database', () => {
    const w = window as unknown as Record<string, unknown>;
    const a = render(React.createElement(X.Engagement, { type: 'news_post', id: 'n-1' }));
    expect(a.container.innerHTML).toBe('');
    cleanup();
    w.CC_SUPABASE = undefined;
    const b = mount();
    expect(b.container.innerHTML).toBe('');
  });

  it('shows five reactions with the public counts and marks mine', async () => {
    tables.content_reaction_counts = { select: [{ emoji: '🙏', count: 3 }, { emoji: '💀', count: 9 }] };
    tables.content_reactions = { select: { emoji: '🔥' } };
    mount();
    const chips = await screen.findAllByRole('button', { name: /Pray|Love|Celebrate|Praise|Fire/ });
    expect(chips).toHaveLength(5);
    expect(await screen.findByRole('button', { name: 'Pray, 3' })).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Fire' }).getAttribute('aria-pressed')).toBe('true'));
  });

  it('a tap inserts, counts at once, and the same tap takes it back', async () => {
    mount();
    const pray = await screen.findByRole('button', { name: 'Pray' });
    fireEvent.click(pray);
    await waitFor(() => expect(calls.some((c) => c.op === 'insert' && c.table === 'content_reactions')).toBe(true));
    const ins = calls.find((c) => c.op === 'insert')!;
    expect(ins.payload).toEqual({ target_type: 'news_post', target_id: POST, user_id: ME, emoji: '🙏' });
    expect(screen.getByRole('button', { name: 'Pray, 1' }).getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => expect((screen.getByRole('button', { name: 'Pray, 1' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Pray, 1' }));
    await waitFor(() => expect(calls.some((c) => c.op === 'delete' && c.table === 'content_reactions')).toBe(true));
    expect(await screen.findByRole('button', { name: 'Pray' })).toBeTruthy();
  });

  it('a failed write is put back and says so', async () => {
    tables.content_reactions = { insertError: { code: '42501' } };
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Love' }));
    expect(await screen.findByText('We could not save that. Try again.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Love' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('a guest is sent to sign in, and nothing is written', async () => {
    app = { realUser: null, showSignIn };
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Pray' }));
    expect(showSignIn).toHaveBeenCalled();
    expect(await screen.findByText('Sign in to react.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign in to comment.' })).toBeTruthy();
    expect(calls.some((c) => c.op !== 'select')).toBe(false);
  });

  it('lists comments as plain text with first names, and offers Delete only where allowed', async () => {
    tables.content_comments = {
      select: [
        { id: 'c1', user_id: ME, body: '<b>Amen</b>', author_name: 'Grace', created_at: '2026-12-17T08:00:00Z' },
        { id: 'c2', user_id: OTHER, body: 'Blessings', author_name: 'Sam', created_at: '2026-12-17T07:00:00Z' },
      ],
    };
    mount();
    expect(await screen.findByText('<b>Amen</b>')).toBeTruthy();
    expect(document.querySelector('[data-engage="comment-body"] b')).toBeNull();
    expect(screen.getByText('Grace')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete the comment by Grace' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete the comment by Sam' })).toBeNull();
    expect(document.querySelectorAll('[data-report="comment"]')).toHaveLength(2);
  });

  it('the owner of the post can delete anyone\'s comment', async () => {
    app = { realUser: { id: OWNER }, showSignIn };
    tables.content_comments = { select: [{ id: 'c2', user_id: OTHER, body: 'Hi', author_name: 'Sam', created_at: '2026-12-17T07:00:00Z' }] };
    mount(OWNER);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete the comment by Sam' }));
    await waitFor(() => expect(calls.some((c) => c.op === 'delete' && c.table === 'content_comments' && c.filters.id === 'c2')).toBe(true));
    await waitFor(() => expect(screen.queryByText('Hi')).toBeNull());
  });

  it('posts a trimmed comment, shows it first, and clears the box', async () => {
    tables.content_comments = {
      select: [],
      inserted: { id: 'c9', user_id: ME, body: 'Amen', author_name: 'Grace', created_at: '2026-12-17T09:00:00Z' },
    };
    mount();
    const box = await screen.findByRole('textbox', { name: 'Add a comment' });
    const post = screen.getByRole('button', { name: 'Post' }) as HTMLButtonElement;
    expect(post.disabled).toBe(true);
    fireEvent.change(box, { target: { value: '   Amen  ' } });
    fireEvent.click(post);
    expect(await screen.findByText('Amen')).toBeTruthy();
    const ins = calls.find((c) => c.op === 'insert' && c.table === 'content_comments')!;
    expect(ins.payload).toEqual({ target_type: 'news_post', target_id: POST, user_id: ME, body: 'Amen' });
    expect((box as HTMLTextAreaElement).value).toBe('');
  });

  it('the rate limit and other failures reach the person in plain words', async () => {
    tables.content_comments = { select: [], insertError: { code: '54000' } };
    mount();
    fireEvent.change(await screen.findByRole('textbox', { name: 'Add a comment' }), { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(await screen.findByText('Too many comments. Try again later.')).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'Add a comment' }) as HTMLTextAreaElement).value).toBe('Hi');
  });
});
