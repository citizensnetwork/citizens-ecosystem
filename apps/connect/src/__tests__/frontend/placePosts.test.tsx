/**
 * Visitor posts on a Place (`src/frontend/app/place-posts.tsx`, migration 223).
 *
 * The real components in jsdom against a fake Supabase client: a visitor's post is sent without a status and shows to them as
 * waiting, a guest is asked to sign in, the owner approves, declines and takes down through decide_place_post(), and before the
 * migration is live the form is a preview that saves nothing.
 */
import React from 'react';
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { isMine } from './support/loadFrontend';
import { join } from 'node:path';
import { browserJs } from './support/browserJs';

type Post = { id: string; name: string; body: string; image: string; status: string; placeName: string };
type Waiting = { waiting: Post[]; showing: Post[]; busy: boolean; act: (p: Post, a: string) => Promise<void> };
type Api = {
  STR: Record<string, string>;
  Section: React.ComponentType<{ placeId: string; ownerId?: string; closed?: boolean; demo?: boolean }>;
  Approvals: React.ComponentType<{ posts: Waiting; canEdit: boolean }>;
  useWaiting: (ownerId: string) => Waiting;
  cleanBody: (t: unknown) => string;
  photoProblem: (f: unknown) => string;
  ready: (f: unknown) => boolean;
  reasonFor: (e: unknown) => string;
  looksAfter: (app: unknown, ownerId: string) => boolean;
};
let X: Api;
const PLACE = '11111111-1111-4111-8111-111111111111';
const ME = '22222222-2222-4222-8222-222222222222';
const OWNER = '33333333-3333-4333-8333-333333333333';
const OTHER = '44444444-4444-4444-8444-444444444444';

type Row = Record<string, unknown>;
type Call = { op: string; payload?: unknown; filters: Row };
let calls: Call[];
let rpcs: { fn: string; args: unknown }[];
let table: Row[];
let selectError: unknown;
let insertReply: { data: unknown; error: unknown };
let app: Row;
const showSignIn = vi.fn();
const toast = vi.fn();

const row = (over: Row): Row => ({
  id: 'p1', place_id: PLACE, author_id: OTHER, author_name: 'Thabo', body: 'Lovely welcome', image_url: null, image_alt: null,
  status: 'approved', created_at: '2026-12-22T10:00:00Z', ...over,
});

function fakeClient() {
  return {
    from() {
      const call: Call = { op: 'select', filters: {} };
      const chain: Record<string, unknown> = {};
      const done = () => {
        calls.push(call);
        if (call.op === 'insert') return insertReply;
        if (call.op === 'delete') return { data: null, error: null };
        if (selectError) return { data: null, error: selectError };
        const f = call.filters;
        return {
          data: table.filter((r) => (f.status === undefined || r.status === f.status) && (f['!status'] === undefined || r.status !== f['!status'])
            && (f.author_id === undefined || r.author_id === f.author_id)),
          error: null,
        };
      };
      chain.select = () => chain;
      chain.insert = (payload: unknown) => { call.op = 'insert'; call.payload = payload; return chain; };
      chain.delete = () => { call.op = 'delete'; return chain; };
      chain.eq = (k: string, v: unknown) => { call.filters[k] = v; return chain; };
      chain.neq = (k: string, v: unknown) => { call.filters['!' + k] = v; return chain; };
      chain.order = () => chain;
      chain.limit = () => chain;
      chain.single = () => Promise.resolve(done());
      chain.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(done()).then(res, rej);
      return chain;
    },
    rpc(fn: string, args: { _id: string; _action: string }) {
      rpcs.push({ fn, args });
      const hit = table.find((r) => r.id === args._id);
      if (!hit) return Promise.resolve({ data: { success: false, reason: 'not_found' }, error: null });
      hit.status = args._action === 'approve' ? 'approved' : 'declined';
      return Promise.resolve({ data: { success: true, status: hit.status }, error: null });
    },
  };
}

beforeAll(() => {
  const w = window as unknown as Record<string, unknown>;
  w.React = React;
  w.MapV2Time = { postedAgo: () => '2 h ago' };
  w.UI = {
    inputCls: '', safeUrl: (u: string) => (/^https:\/\//.test(u) ? u : ''),
    Button: ({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) => React.createElement('button', { type: 'button', onClick, disabled }, children),
  };
  w.DATA = { isMine: isMine() };
  w.CCReport = { Action: ({ targetType, targetId }: { targetType: string; targetId: string }) => React.createElement('button', { 'data-report': targetType, 'data-id': targetId }, 'Report') };
  new Function('window', 'React', browserJs(readFileSync(join(process.cwd(), 'src/frontend/app/place-posts.tsx'), 'utf8')))(window, React);
  X = (window as unknown as { CCPlacePosts: Api }).CCPlacePosts;
});

beforeEach(() => {
  calls = [];
  rpcs = [];
  table = [];
  selectError = null;
  insertReply = { data: null, error: null };
  app = { realUser: { id: ME }, showSignIn, toast, isAdmin: false };
  const w = window as unknown as Record<string, unknown>;
  w.useApp = () => app;
  w.CC_SUPABASE = fakeClient();
  w.confirm = () => true;
  showSignIn.mockClear();
  toast.mockClear();
});
afterEach(cleanup);

const mount = (over: Row = {}) => render(React.createElement(X.Section, { placeId: PLACE, ownerId: OWNER, ...over }));

describe('helpers', () => {
  it('cleans the text the way the database checks it', () => {
    expect(X.cleanBody('  Hi\r\nthere\u202E\u0007 ')).toBe('Hi\nthere');
    expect(X.cleanBody('x'.repeat(1200))).toHaveLength(1000);
  });
  it('is ready with 3 characters or more, and a photo needs a description', () => {
    expect(X.ready({ body: 'Hi' })).toBe(false);
    expect(X.ready({ body: 'Hi there' })).toBe(true);
    expect(X.ready({ body: 'Hi there', photo: {}, alt: ' ' })).toBe(false);
    expect(X.ready({ body: 'Hi there', photo: {}, alt: 'The hall' })).toBe(true);
  });
  it('takes only a JPEG, PNG or WebP of at most 5 MB', () => {
    expect(X.photoProblem({ type: 'image/png', size: 10 })).toBe('');
    expect(X.photoProblem({ type: 'image/gif', size: 10 })).toBe(X.STR.photoType);
    expect(X.photoProblem({ type: 'image/png', size: 6 * 1024 * 1024 })).toBe(X.STR.photoSize);
  });
  it('turns the database codes into plain sentences', () => {
    expect(X.reasonFor({ message: 'place_post_waiting_limit' })).toBe(X.STR.waitingLimit);
    expect(X.reasonFor({ message: 'place_post_daily_limit' })).toBe(X.STR.dailyLimit);
    expect(X.reasonFor({ message: 'boom' })).toBe(X.STR.failed);
  });
  it('knows who looks after a place: its owner, its editor, an admin', () => {
    expect(X.looksAfter({ realUser: { id: OWNER } }, OWNER)).toBe(true);
    expect(X.looksAfter({ realUser: { id: ME, ownListingIds: [OWNER] } }, OWNER)).toBe(true);   // their organisation (migration 229)
    expect(X.looksAfter({ realUser: { id: ME } }, OWNER)).toBe(false);
    expect(X.looksAfter({ realUser: { id: ME }, isAdmin: true }, OWNER)).toBe(true);
    expect(X.looksAfter({ realUser: { id: ME }, listingRole: 'editor', activeContributorId: OWNER }, OWNER)).toBe(true);
    expect(X.looksAfter({ realUser: { id: ME }, listingRole: 'viewer', activeContributorId: OWNER }, OWNER)).toBe(false);
    expect(X.looksAfter({}, OWNER)).toBe(false);
  });
});

describe('the Place page', () => {
  it('shows approved posts as plain text, with Report', async () => {
    table = [row({ body: '<b>Hello</b>' })];
    const { container } = mount();
    await screen.findByText('<b>Hello</b>');
    expect(container.querySelector('b')).toBeNull();
    expect(container.querySelector('[data-report="place_post"]')?.getAttribute('data-id')).toBe('p1');
  });

  it("sends only the place, the author and the words, and shows the post as waiting", async () => {
    insertReply = { data: row({ id: 'new', author_id: ME, author_name: 'Lerato', body: 'Thank you all', status: 'pending' }), error: null };
    mount();
    fireEvent.click(await screen.findByText(X.STR.share));
    const send = screen.getByText(X.STR.send) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(X.STR.body), { target: { value: '  Thank you all ' } });
    fireEvent.click(send);
    await screen.findByText(X.STR.waiting);
    expect(calls.find((c) => c.op === 'insert')?.payload).toEqual({ place_id: PLACE, author_id: ME, body: 'Thank you all' });
    expect(toast).toHaveBeenCalledWith(X.STR.sent, 'gold');
  });

  it('keeps the form and says why when the database refuses', async () => {
    insertReply = { data: null, error: { message: 'place_post_waiting_limit' } };
    mount();
    fireEvent.click(await screen.findByText(X.STR.share));
    fireEvent.change(screen.getByLabelText(X.STR.body), { target: { value: 'One more' } });
    fireEvent.click(screen.getByText(X.STR.send));
    await screen.findByText(X.STR.waitingLimit);
    expect((screen.getByLabelText(X.STR.body) as HTMLTextAreaElement).value).toBe('One more');
  });

  it('asks a guest to sign in', async () => {
    app.realUser = null;
    mount();
    fireEvent.click(await screen.findByText(X.STR.share));
    expect(showSignIn).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText(X.STR.body)).toBeNull();
  });

  it('is a preview that saves nothing before the migration is live, open to a guest too', async () => {
    app.realUser = null;
    selectError = { code: 'PGRST205', message: "Could not find the table 'public.place_posts' in the schema cache" };
    mount();
    fireEvent.click(await screen.findByText(X.STR.share));
    screen.getByText(X.STR.preview);
    fireEvent.change(screen.getByLabelText(X.STR.body), { target: { value: 'Hello there' } });
    fireEvent.click(screen.getByText(X.STR.send));
    expect(toast).toHaveBeenCalledWith(X.STR.previewSave, 'gold');
    expect(calls.some((c) => c.op === 'insert')).toBe(false);
  });

  it('on a demo listing the form can be tried and nothing is sent', async () => {
    mount({ demo: true });
    fireEvent.click(await screen.findByText(X.STR.share));
    screen.getByText(X.STR.demo);
    fireEvent.change(screen.getByLabelText(X.STR.body), { target: { value: 'Hello there' } });
    fireEvent.click(screen.getByText(X.STR.send));
    expect(toast).toHaveBeenCalledWith(X.STR.demoSave, 'gold');
    expect(calls.some((c) => c.op === 'insert')).toBe(false);
  });

  it('draws nothing on a cancelled place with no posts', async () => {
    const { container } = mount({ closed: true });
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    expect(container.textContent).toBe('');
  });

  it('lets the author delete their own post, and nobody else\'s', async () => {
    table = [row({}), row({ id: 'mine', author_id: ME, body: 'My words' })];
    mount();
    await screen.findByText('My words');
    const del = screen.getAllByText(X.STR.remove);
    expect(del).toHaveLength(1);
    fireEvent.click(del[0]);
    await waitFor(() => expect(screen.queryByText('My words')).toBeNull());
    expect(calls.find((c) => c.op === 'delete')?.filters).toEqual({ id: 'mine' });
  });
});

describe('the Dashboard', () => {
  const Dash = ({ canEdit }: { canEdit: boolean }) => {
    const posts = X.useWaiting(OWNER);
    return React.createElement(X.Approvals, { posts, canEdit });
  };

  it('approves a waiting post, then takes it down, through decide_place_post', async () => {
    app.realUser = { id: OWNER };
    table = [row({ status: 'pending', place: { name: 'Grace Hall' } })];
    render(React.createElement(Dash, { canEdit: true }));
    await screen.findByText('About Grace Hall');
    fireEvent.click(screen.getByText(X.STR.approve));
    fireEvent.click(await screen.findByText(X.STR.takeDown));
    await waitFor(() => expect(screen.queryByText('Lovely welcome')).toBeNull());
    expect(rpcs).toEqual([
      { fn: 'decide_place_post', args: { _id: 'p1', _action: 'approve' } },
      { fn: 'decide_place_post', args: { _id: 'p1', _action: 'decline' } },
    ]);
    expect(calls.some((c) => c.op === 'update')).toBe(false);
  });

  it('a viewer reads what waits but gets no buttons', async () => {
    table = [row({ status: 'pending' })];
    render(React.createElement(Dash, { canEdit: false }));
    await screen.findByText('Lovely welcome');
    expect(screen.queryByText(X.STR.approve)).toBeNull();
  });
});
