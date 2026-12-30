/**
 * Connected accounts in the portal's Social section (`src/frontend/app/connected-accounts.tsx`, migration 209).
 *
 * The real rows and menus, mounted with the real React and the portal's real pieces in jsdom, against stand-ins for `authedFetch` and
 * the toast. What this pins down is what the founder decided: every account is a row with a menu of its own; the OWNER connects by
 * pasting a link (no keys), can look again, change and disconnect (after a question), and turns livestream suggestions on only when
 * Automatic updates are on; an editor or viewer only sees the status. The server enforces the same (social-accounts.test.ts); this
 * proves a menu never offers what would be refused, and that every failure reaches the person in plain words.
 */
import React from 'react';
import ReactDOM from 'react-dom';
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { browserJs } from './support/browserJs';

const w = window as unknown as Record<string, unknown>;
const toast = vi.fn();
const load = (file: string) =>
  new Function('window', 'React', 'ReactDOM', 'document', browserJs(readFileSync(join(process.cwd(), 'src/frontend/app', file), 'utf8')))(window, React, ReactDOM, document);

type Parts = Record<string, React.ComponentType<Record<string, unknown>>> & { useAccounts: (o: Record<string, unknown>) => unknown; wanted: () => string | null };
const pressed = { onItems: vi.fn(), onChannel: vi.fn(), onWhere: vi.fn(), onAutomatic: vi.fn() };
/** What the portal draws: every row, and one account's menu once its row is pressed (portal.tsx). */
function Screen({ id: first, ...own }: Record<string, unknown>) {
  const C = w.ConnectedAccounts as Parts;
  const acc = C.useAccounts({ slug: 'probe-church', ...own }) as { status: string };
  const [id, setId] = React.useState(first as string | undefined);
  return React.createElement(React.Fragment, null,
    React.createElement(C.Rows, { acc, onOpen: setId }),
    id && acc.status === 'ready' ? React.createElement('section', { 'data-testid': 'menu' }, React.createElement(C.AccountMenu, { id, acc, ...pressed })) : null,
    id ? React.createElement(C.Items, { id, acc }) : null,
    React.createElement(C.LegalLinks));
}

beforeAll(() => {
  Object.assign(w, {
    useBackGuard: () => {},
    Icon: ({ name }: { name: string }) => React.createElement('i', { 'data-icon': name }),
    UI: { cx: (...a: unknown[]) => a.filter(Boolean).join(' '), SmartImage: () => null, safeUrl: (u: string) => (/^https:\/\//.test(String(u)) ? u : '') },
    useApp: () => ({ toast }),
    CC_AUTOMATION_HELPERS: { timeAgo: (iso: string | null) => (iso ? 'Checked 2 hours ago' : 'Never checked') },
  });
  ['routes.tsx', 'portal-lib.tsx', 'map-v2-strings.tsx', 'page-hero.tsx', 'portal-kit.tsx', 'connected-accounts.tsx'].forEach(load);
});

const channel = {
  title: 'Probe Church', handle: '@probe', url: 'https://www.youtube.com/@probe', verified: false, items: [],
  status: 'active', last_status: '1 recent video', last_synced_at: '2026-12-16T03:41:00Z', livestreams: false,
};
const state = (over: Record<string, unknown> = {}) => ({ can_manage: true, configured: true, youtube: null, automation_on: true, ...over });

type Reply = { status?: number; body: unknown };
let replies: Reply[];
let calls: { path: string; opts?: { method?: string; body?: string } }[];
function answer(...r: Reply[]) {
  replies = r;
}
beforeEach(() => {
  calls = [];
  replies = [];
  toast.mockReset();
  Object.values(pressed).forEach((f) => f.mockReset());
  (window as unknown as Record<string, unknown>).authedFetch = vi.fn((path: string, opts?: { method?: string; body?: string }) => {
    calls.push({ path, opts });
    const r = replies.length > 1 ? replies.shift()! : replies[0];
    const status = r?.status ?? 200;
    return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(r?.body ?? {}) });
  });
});
afterEach(cleanup);

const mount = (id?: string, props: Record<string, unknown> = {}) => render(React.createElement(Screen, { id, ...props }));
const menu = () => within(screen.getByTestId('menu'));
const rowOf = (id: string) => document.querySelector<HTMLButtonElement>(`[data-account-row='${id}']`)!;
const press = (name: string | RegExp) => fireEvent.click(menu().getByRole('button', { name }));
const sent = (i: number) => JSON.parse(calls[i].opts?.body ?? 'null');

describe('Connected accounts', () => {
  it('every platform is a row that says how it stands, and opens its own menu', async () => {
    answer({ body: state({ youtube: channel }) });
    mount();
    await screen.findByText('YouTube');
    expect([...document.querySelectorAll('[data-account-row]')].map((r) => r.getAttribute('data-account-row'))).toEqual(['youtube', 'instagram', 'facebook', 'tiktok']);
    expect(rowOf('youtube').textContent).toContain('Probe Church, checked 2 hours ago');
    expect(rowOf('facebook').textContent).toContain('Coming soon');
    expect(rowOf('facebook').disabled).toBe(true);
    fireEvent.click(rowOf('youtube'));
    expect(menu().getByText('Connected')).toBeTruthy();
  });

  it('the owner connects by pasting a link: one POST with the paste, then the channel shows', async () => {
    answer({ body: state() }, { status: 201, body: state({ youtube: channel }) });
    const onChanged = vi.fn();
    mount('youtube', { onChanged });
    const box = await screen.findByRole('textbox');
    expect(calls[0].path).toBe('/api/contributor/probe-church/social-accounts');
    fireEvent.change(box, { target: { value: '  https://youtu.be/abcdefghijk ' } });
    press('Connect');
    await menu().findByText('Probe Church');
    expect(calls[1].opts?.method).toBe('POST');
    expect(sent(1)).toEqual({ platform: 'youtube', input: 'https://youtu.be/abcdefghijk' });
    expect(toast).toHaveBeenCalledWith('Your YouTube channel is connected.', 'green');
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(menu().getByText('Checked 2 hours ago. 1 recent video')).toBeTruthy();
  });

  it("a refused paste is said in the server's own words, and nothing changes", async () => {
    answer({ body: state() }, { status: 422, body: { error: 'We could not find that channel.' } });
    mount('youtube');
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: '@nobody' } });
    press('Connect');
    await waitFor(() => expect(toast).toHaveBeenCalledWith('We could not find that channel.', 'red'));
    expect(screen.getByRole('textbox')).toHaveProperty('value', '@nobody');
  });

  it('an editor or viewer sees the status and nothing to change', async () => {
    answer({ body: state({ can_manage: false, youtube: { ...channel, livestreams: true }, automation_on: undefined }) });
    mount('youtube');
    await screen.findByTestId('menu');
    expect(menu().getAllByRole('button').map((b) => b.querySelector('b')?.textContent)).toEqual(['Where it shows']);
    expect(menu().queryByRole('switch')).toBeNull();
    expect(menu().getByText('Upcoming livestreams are suggested as events.')).toBeTruthy();
    expect(screen.getByText("Only the listing's owner can connect or change accounts.")).toBeTruthy();
  });

  it('livestreams wait for Automatic updates: the switch is unavailable until they are on, then it PATCHes', async () => {
    answer({ body: state({ youtube: channel, automation_on: false }) });
    const { unmount } = mount('youtube');
    const off = await screen.findByRole('switch');
    expect(off.getAttribute('aria-disabled')).toBe('true');
    expect(off.textContent).toContain('Turn on Automatic updates first.');
    fireEvent.click(off);
    expect(calls).toHaveLength(1);
    press(/^Automatic updates/);
    expect(pressed.onAutomatic).toHaveBeenCalled();
    unmount();

    calls = [];
    answer({ body: state({ youtube: channel }) }, { body: state({ youtube: { ...channel, livestreams: true } }) });
    mount('youtube');
    fireEvent.click(await screen.findByRole('switch'));
    await waitFor(() => expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('true'));
    expect(calls[1].opts?.method).toBe('PATCH');
    expect(sent(1)).toEqual({ platform: 'youtube', livestreams: true });
  });

  it('disconnect asks first, then DELETEs the YouTube account only', async () => {
    answer({ body: state({ youtube: channel }) }, { body: state() });
    mount('youtube');
    await screen.findByTestId('menu');
    press('Disconnect');
    expect(menu().getByText(/It removes your videos from your listing/)).toBeTruthy();
    expect(calls).toHaveLength(1);
    press('Yes, disconnect');
    await screen.findByRole('textbox');
    expect(calls[1].opts?.method).toBe('DELETE');
    expect(calls[1].path).toBe('/api/contributor/probe-church/social-accounts?platform=youtube');
  });

  it("looking for new videos sends the channel's own link again; a channel that moved says so", async () => {
    answer({ body: state({ youtube: { ...channel, status: 'needs_attention' } }) }, { status: 201, body: state({ youtube: channel }) });
    mount('youtube');
    await screen.findByText('Needs attention');
    expect(menu().getByText(/could not find this channel any more/)).toBeTruthy();
    press(/^Use another channel/);
    expect(pressed.onChannel).toHaveBeenCalled();
    press(/^Look for new videos now/);
    await menu().findByText('Connected');
    expect(sent(1)).toEqual({ platform: 'youtube', input: 'https://www.youtube.com/@probe' });
  });

  it('without the server key it says "Coming soon" and opens nothing', async () => {
    answer({ body: state({ configured: false }) });
    mount();
    await screen.findByText('YouTube');
    expect(rowOf('youtube').disabled).toBe(true);
    expect(rowOf('youtube').textContent).toContain('Coming soon');
  });

  it('a failed load offers to try again', async () => {
    answer({ status: 500, body: { error: 'x' } }, { body: state() });
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('YouTube')).toBeTruthy();
  });

  it('reads nothing while its section is not open', async () => {
    answer({ body: state() });
    mount(undefined, { slug: '' });
    await Promise.resolve();
    expect(calls).toHaveLength(0);
  });
});

const page = {
  title: 'Probe Page', handle: null, url: 'https://www.facebook.com/probe', verified: true, items: [],
  status: 'active', last_status: '3 recent posts', last_synced_at: '2026-12-16T03:41:00Z',
};
const insta = { ...page, title: '@probe', handle: '@probe', url: 'https://www.instagram.com/probe/', last_status: '2 recent posts' };

describe('What shows on the map (migration 213)', () => {
  const item = (id: string, title: string, in_explore?: boolean) => ({ id, kind: 'video', title, url: 'https://www.youtube.com/watch?v=' + id, thumbnail: null, published_at: null, starts_at: null, ...(in_explore === undefined ? {} : { in_explore }) });
  const withItems = (items: unknown[]) => state({ youtube: { ...channel, items } });

  it('the menu says how many show, and each has a switch that PATCHes only the platform, the item and the choice', async () => {
    answer({ body: withItems([item('aaaaaaaaaaa', 'Sunday sermon', true), item('bbbbbbbbbbb', 'Carols', false)]) }, { body: withItems([item('aaaaaaaaaaa', 'Sunday sermon', false), item('bbbbbbbbbbb', 'Carols', false)]) });
    mount('youtube');
    await screen.findByTestId('menu');
    expect(menu().getByRole('button', { name: /^Choose what shows on the map/ }).textContent).toContain('1 of 2');
    press(/^Choose what shows on the map/);
    expect(pressed.onItems).toHaveBeenCalled();
    const sermon = screen.getByRole('switch', { name: 'Sunday sermon' });
    expect(sermon.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('switch', { name: 'Carols' }).getAttribute('aria-checked')).toBe('false');
    fireEvent.click(sermon);
    await screen.findByText('0 of 2 show on the map.');
    expect(calls[1].opts?.method).toBe('PATCH');
    expect(sent(1)).toEqual({ platform: 'youtube', item: 'aaaaaaaaaaa', show_in_explore: false });
  });

  it.each([
    ['before the migration is applied (the server sends no choice)', {}, [undefined]],
    ['with no items', {}, []],
    ['to an editor or viewer', { can_manage: false }, [true]],
  ])('is not offered %s', async (_when, over, shown) => {
    answer({ body: { ...withItems((shown as (boolean | undefined)[]).map((s) => item('aaaaaaaaaaa', 'Sunday sermon', s))), ...over } });
    mount('youtube');
    await screen.findByTestId('menu');
    expect(document.querySelector('[data-explore-choice]')).toBeNull();
    expect(menu().queryByRole('button', { name: /^Choose what shows/ })).toBeNull();
  });

  it('a Facebook item gets its own choice, sent with its own platform', async () => {
    const fb = { ...page, items: [{ ...item('1001_1', 'Carols tonight', true), kind: 'post' }] };
    answer({ body: state({ meta_configured: true, facebook: fb }) });
    mount('facebook');
    fireEvent.click(await screen.findByRole('switch', { name: 'Carols tonight' }));
    await waitFor(() => expect(calls.length).toBe(2));
    expect(sent(1)).toEqual({ platform: 'facebook', item: '1001_1', show_in_explore: false });
  });
});

describe('Facebook and Instagram', () => {
  it('Connect with Facebook asks the server to start, and refuses to go anywhere but Facebook', async () => {
    answer({ body: state({ meta_configured: true }) }, { body: { url: 'https://evil.example/dialog' } });
    mount('facebook');
    fireEvent.click(await screen.findByRole('button', { name: 'Connect with Facebook' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Connecting Facebook did not work. Please try again.', 'red'));
    expect(calls[1].opts?.method).toBe('POST');
    expect(sent(1)).toEqual({ platform: 'meta', action: 'start' });
  });

  it('after Facebook, the owner picks the Page; Cancel drops the list', async () => {
    const pending = { pages: [{ id: '1001', name: 'Probe Page', instagram: 'probe' }, { id: '1002', name: 'Other Page', instagram: null }], expires_at: '2026-12-16T10:15:00Z' };
    answer({ body: state({ meta_configured: true, meta_pending: pending }) }, { status: 201, body: state({ meta_configured: true, facebook: page, instagram: insta }) });
    mount('facebook');
    expect(await screen.findByText('Which Page is this listing?')).toBeTruthy();
    expect(rowOf('facebook').textContent).toContain('Choose your Page');
    expect(screen.getByText('With Instagram @probe')).toBeTruthy();
    expect(screen.getByText('No Instagram account linked')).toBeTruthy();
    expect(menu().getByRole('button', { name: 'Connect this Page' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('radio', { name: /Probe Page/ }));
    press('Connect this Page');
    await menu().findByText('Connected');
    expect(sent(1)).toEqual({ platform: 'facebook', page_id: '1001' });
    expect(toast).toHaveBeenCalledWith('Your Page is connected.', 'green');
    expect(menu().getByLabelText('Verified')).toBeTruthy();
    expect(rowOf('instagram').textContent).toContain('@probe');
    cleanup();

    calls = [];
    answer({ body: state({ meta_configured: true, meta_pending: pending }) }, { body: state({ meta_configured: true }) });
    mount('facebook');
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    await screen.findByRole('button', { name: 'Connect with Facebook' });
    expect(calls[1].path).toBe('/api/contributor/probe-church/social-accounts?platform=pending');
    expect(calls[1].opts?.method).toBe('DELETE');
  });

  it('each account disconnects on its own; a Page with no Instagram account says how to add one', async () => {
    answer({ body: state({ meta_configured: true, facebook: page, instagram: insta }) }, { body: state({ meta_configured: true, facebook: page }) });
    mount('instagram');
    await screen.findByTestId('menu');
    press('Disconnect');
    press('Yes, disconnect');
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1].path).toBe('/api/contributor/probe-church/social-accounts?platform=instagram');
    expect(await screen.findByText(/No Instagram account is linked to this Page/)).toBeTruthy();
    expect(menu().getByRole('button', { name: 'Change Page' })).toBeTruthy();
  });

  it('an expired permission says so and offers Connect again', async () => {
    answer({ body: state({ meta_configured: true, facebook: { ...page, status: 'needs_attention' } }) });
    mount('facebook');
    expect(await screen.findByRole('button', { name: 'Connect again' })).toBeTruthy();
    expect(menu().getByText(/Facebook stopped letting Citizens read this/)).toBeTruthy();
  });

  it('links to the privacy, terms and data-deletion pages', async () => {
    answer({ body: state() });
    mount();
    await screen.findByText('YouTube');
    expect(screen.getByRole('link', { name: 'Privacy' }).getAttribute('href')).toBe('/privacy');
    expect(screen.getByRole('link', { name: 'Terms' }).getAttribute('href')).toBe('/terms');
    expect(screen.getByRole('link', { name: 'Deleting your data' }).getAttribute('href')).toBe('/data-deletion');
  });
});

const tiktok = {
  title: 'Probe Church', handle: '@probe', url: 'https://www.tiktok.com/@probe', verified: true, items: [],
  status: 'active', last_status: '3 recent videos', last_synced_at: '2026-12-16T03:41:00Z',
};

describe('TikTok', () => {
  it('Connect with TikTok asks the server to start, and refuses to go anywhere but TikTok', async () => {
    answer({ body: state({ tiktok_configured: true }) }, { body: { url: 'https://www.tiktok.com.evil.example/v2/auth/authorize/' } });
    mount('tiktok');
    fireEvent.click(await screen.findByRole('button', { name: 'Connect with TikTok' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Connecting TikTok did not work. Please try again.', 'red'));
    expect(sent(1)).toEqual({ platform: 'tiktok', action: 'start' });
  });

  it('a connected account shows its handle and Verified mark, and disconnects after a question', async () => {
    answer({ body: state({ tiktok_configured: true, tiktok }) }, { body: state({ tiktok_configured: true }) });
    mount('tiktok');
    await screen.findByTestId('menu');
    expect(menu().getByRole('link', { name: '@probe' }).getAttribute('href')).toBe('https://www.tiktok.com/@probe');
    expect(menu().getByLabelText('Verified')).toBeTruthy();
    expect(menu().queryByRole('button', { name: 'Connect with TikTok' })).toBeNull();
    press('Disconnect');
    press('Yes, disconnect');
    expect(await screen.findByRole('button', { name: 'Connect with TikTok' })).toBeTruthy();
    expect(calls[1].path).toBe('/api/contributor/probe-church/social-accounts?platform=tiktok');
    expect(calls[1].opts?.method).toBe('DELETE');
    expect(toast).toHaveBeenCalledWith('TikTok is disconnected.', 'green');
  });
});

describe('coming back from a sign-in', () => {
  afterEach(() => { window.history.replaceState(null, '', '/'); load('connected-accounts.tsx'); });
  it.each([
    ['none', 'facebook', /did not share any Pages/],
    ['tiktok-scopes', 'tiktok', /needs every permission TikTok asked about/],
  ])('%s: taken out of the address bar, opens that account, and is said once', async (how, id, said) => {
    window.history.replaceState(null, '', '/dashboard/profile?social=' + how + '&x=1');
    ['portal-lib.tsx', 'connected-accounts.tsx'].forEach(load);
    expect(window.location.search).toBe('?x=1');
    const wanted = () => (w.ConnectedAccounts as Parts).wanted();
    expect(wanted()).toBe(id);
    answer({ body: state({ meta_configured: true, tiktok_configured: true }) });
    mount();
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(said), 'red'));
    expect(wanted()).toBeNull();
    cleanup();
    toast.mockReset();
    mount();
    await screen.findByText('YouTube');
    expect(toast).not.toHaveBeenCalled();
  });
});
