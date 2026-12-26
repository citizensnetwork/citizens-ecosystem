/**
 * Connected accounts, the Dashboard card (`src/frontend/app/connected-accounts.tsx`, migration 209).
 *
 * The real component, mounted with the real React in jsdom, against stand-ins for `authedFetch`, the toast and the UI kit.
 * What this pins down is what the founder decided: the OWNER connects by pasting a link (no keys), can refresh, change and
 * disconnect (after a confirm), and turns livestream suggestions on only when Automatic updates are on; an editor or viewer
 * only sees the status. The server enforces the same (social-accounts.test.ts); this proves the card never offers what
 * would be refused, and that every failure reaches the person in plain words.
 */
import React from 'react';
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { browserJs } from './support/browserJs';

type Card = React.ComponentType<Record<string, unknown>>;
let ConnectedAccountsCard: Card;
const toast = vi.fn();

beforeAll(() => {
  const w = window as unknown as Record<string, unknown>;
  const cx = (...a: unknown[]) => a.filter(Boolean).join(' ');
  function Button({ children, icon, variant, size, ...rest }: Record<string, unknown> & { children?: React.ReactNode }) {
    void icon;
    void variant;
    void size;
    return React.createElement('button', { type: 'button', ...rest }, children);
  }
  function Input(props: Record<string, unknown>) {
    return React.createElement('input', props);
  }
  function Toggle({ checked, onChange, label, desc, disabled }: Record<string, unknown>) {
    return React.createElement(
      'button',
      {
        type: 'button', role: 'switch', 'aria-checked': !!checked, 'aria-disabled': disabled ? true : undefined,
        onClick: () => { if (!disabled) (onChange as (v: boolean) => void)(!checked); },
      },
      String(label), ' ', String(desc ?? ''),
    );
  }
  w.Icon = function Icon({ name }: { name: string }) {
    return React.createElement('i', { 'data-icon': name });
  };
  w.UI = { cx, Button, Input, Toggle, safeUrl: (u: string) => (/^https:\/\//.test(String(u)) ? u : '') };
  w.useApp = () => ({ toast });
  w.CC_AUTOMATION_HELPERS = { timeAgo: (iso: string | null) => (iso ? 'Checked 2 hours ago' : 'Never checked') };
  const src = readFileSync(join(process.cwd(), 'src/frontend/app/connected-accounts.tsx'), 'utf8');
  new Function('window', 'React', 'document', browserJs(src))(window, React, document);
  ConnectedAccountsCard = w.ConnectedAccountsCard as Card;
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
  (window as unknown as Record<string, unknown>).authedFetch = vi.fn((path: string, opts?: { method?: string; body?: string }) => {
    calls.push({ path, opts });
    const r = replies.length > 1 ? replies.shift()! : replies[0];
    const status = r?.status ?? 200;
    return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(r?.body ?? {}) });
  });
  try { sessionStorage.clear(); } catch { /* jsdom has it */ }
});
afterEach(cleanup);

const mount = (props: Record<string, unknown> = {}) => render(React.createElement(ConnectedAccountsCard, { slug: 'probe-church', ...props }));
const sent = (i: number) => JSON.parse(calls[i].opts?.body ?? 'null');

describe('Connected accounts card', () => {
  it('the owner connects by pasting a link: one POST with the paste, then the channel shows', async () => {
    answer({ body: state() }, { status: 201, body: state({ youtube: channel }) });
    const onChanged = vi.fn();
    mount({ onChanged });
    const box = await screen.findByLabelText('Your YouTube channel');
    expect(calls[0].path).toBe('/api/contributor/probe-church/social-accounts');
    fireEvent.change(box, { target: { value: '  https://youtu.be/abcdefghijk ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    await screen.findByText('Probe Church');
    expect(calls[1].opts?.method).toBe('POST');
    expect(sent(1)).toEqual({ platform: 'youtube', input: 'https://youtu.be/abcdefghijk' });
    expect(toast).toHaveBeenCalledWith('Your YouTube channel is connected.', 'green');
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Connected')).toBeTruthy();
    expect(screen.getByText(/Checked 2 hours ago · 1 recent video/)).toBeTruthy();
  });

  it('a refused paste is said in the server\'s own words, and nothing changes', async () => {
    answer({ body: state() }, { status: 422, body: { error: 'We could not find that channel.' } });
    mount();
    fireEvent.change(await screen.findByLabelText('Your YouTube channel'), { target: { value: '@nobody' } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('We could not find that channel.', 'red'));
    expect(screen.getByLabelText('Your YouTube channel')).toBeTruthy();
  });

  it('an editor or viewer sees the status and nothing to change', async () => {
    answer({ body: state({ can_manage: false, youtube: { ...channel, livestreams: true }, automation_on: undefined }) });
    mount();
    await screen.findByText('Probe Church');
    expect(screen.queryByRole('button', { name: /Connect|Refresh now|Change channel|Disconnect/ })).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByText('Upcoming livestreams are suggested as events.')).toBeTruthy();
    expect(screen.getByText("Only the listing's owner can connect or change accounts.")).toBeTruthy();
  });

  it('livestreams wait for Automatic updates: the switch is unavailable until they are on, then it PATCHes', async () => {
    answer({ body: state({ youtube: channel, automation_on: false }) });
    const { unmount } = mount();
    const off = await screen.findByRole('switch');
    expect(off.getAttribute('aria-disabled')).toBe('true');
    expect(off.textContent).toContain('Turn on Automatic updates further down this page first.');
    fireEvent.click(off);
    expect(calls).toHaveLength(1);
    unmount();

    calls = [];
    answer({ body: state({ youtube: channel }) }, { body: state({ youtube: { ...channel, livestreams: true } }) });
    mount();
    const on = await screen.findByRole('switch');
    fireEvent.click(on);
    await waitFor(() => expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('true'));
    expect(calls[1].opts?.method).toBe('PATCH');
    expect(sent(1)).toEqual({ platform: 'youtube', livestreams: true });
  });

  it('disconnect asks first, then DELETEs the YouTube account only', async () => {
    answer({ body: state({ youtube: channel }) }, { body: state() });
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    expect(screen.getByText(/Disconnecting removes your videos/)).toBeTruthy();
    expect(calls).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    await screen.findByLabelText('Your YouTube channel');
    expect(calls[1].opts?.method).toBe('DELETE');
    expect(calls[1].path).toBe('/api/contributor/probe-church/social-accounts?platform=youtube');
  });

  it('refresh sends the channel\'s own link again; a channel that moved says so', async () => {
    answer({ body: state({ youtube: { ...channel, status: 'needs_attention' } }) }, { status: 201, body: state({ youtube: channel }) });
    mount();
    expect(await screen.findByText('Needs attention')).toBeTruthy();
    expect(screen.getByText(/could not find this channel any more/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh now' }));
    await screen.findByText('Connected');
    expect(sent(1)).toEqual({ platform: 'youtube', input: 'https://www.youtube.com/@probe' });
  });

  it('without the server key it says "Coming soon" and offers no paste box', async () => {
    answer({ body: state({ configured: false }) });
    mount();
    expect(await screen.findByText('Coming soon')).toBeTruthy();
    expect(screen.queryByLabelText('Your YouTube channel')).toBeNull();
  });

  it('a failed load offers to try again', async () => {
    answer({ status: 500, body: { error: 'x' } }, { body: state() });
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('Your YouTube channel')).toBeTruthy();
  });

  it('Me › Settings leaves a one-time note: the card scrolls itself into view once, then forgets it', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    sessionStorage.setItem('cc-focus', 'connected-accounts');
    answer({ body: state() });
    mount();
    await screen.findByLabelText('Your YouTube channel');
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
    expect(sessionStorage.getItem('cc-focus')).toBeNull();
  });
});

const page = {
  title: 'Probe Page', handle: null, url: 'https://www.facebook.com/probe', verified: true, items: [],
  status: 'active', last_status: '3 recent posts', last_synced_at: '2026-12-16T03:41:00Z',
};
const insta = { ...page, title: '@probe', handle: '@probe', url: 'https://www.instagram.com/probe/', last_status: '2 recent posts' };

describe('Connected accounts card: what shows on the map (migration 213)', () => {
  const item = (id: string, title: string, in_explore?: boolean) => ({ id, kind: 'video', title, url: 'https://www.youtube.com/watch?v=' + id, thumbnail: null, published_at: null, starts_at: null, ...(in_explore === undefined ? {} : { in_explore }) });
  const withItems = (items: unknown[]) => state({ youtube: { ...channel, items } });

  it('lists the items with a tick each; a tick PATCHes only the platform, the item and the choice', async () => {
    answer({ body: withItems([item('aaaaaaaaaaa', 'Sunday sermon', true), item('bbbbbbbbbbb', 'Carols', false)]) }, { body: withItems([item('aaaaaaaaaaa', 'Sunday sermon', false), item('bbbbbbbbbbb', 'Carols', false)]) });
    mount();
    expect(await screen.findByText('Choose what shows on the map (1 of 2)')).toBeTruthy();
    const sermon = screen.getByRole('checkbox', { name: 'Sunday sermon' }) as HTMLInputElement;
    expect(sermon.checked).toBe(true);
    expect((screen.getByRole('checkbox', { name: 'Carols' }) as HTMLInputElement).checked).toBe(false);
    fireEvent.click(sermon);
    await screen.findByText('Choose what shows on the map (0 of 2)');
    expect(calls[1].opts?.method).toBe('PATCH');
    expect(sent(1)).toEqual({ platform: 'youtube', item: 'aaaaaaaaaaa', show_in_explore: false });
  });

  it('is not offered before the migration is applied (the server sends no choice), or with no items', async () => {
    answer({ body: withItems([item('aaaaaaaaaaa', 'Sunday sermon')]) });
    mount();
    await screen.findByText('Probe Church');
    expect(document.querySelector('[data-explore-choice]')).toBeNull();
    cleanup();
    answer({ body: withItems([]) });
    mount();
    await screen.findByText('Probe Church');
    expect(document.querySelector('[data-explore-choice]')).toBeNull();
  });

  it('an editor or viewer is not offered the choice', async () => {
    answer({ body: { ...withItems([item('aaaaaaaaaaa', 'Sunday sermon', true)]), can_manage: false } });
    mount();
    await screen.findByText('Probe Church');
    expect(document.querySelector('[data-explore-choice]')).toBeNull();
  });

  it('a Facebook item gets its own choice, sent with its own platform', async () => {
    const fb = { title: 'Probe Page', handle: null, url: 'https://www.facebook.com/probe', verified: true, status: 'active', last_status: '1 recent post', last_synced_at: '2026-12-16T03:41:00Z', items: [{ ...item('1001_1', 'Carols tonight', true), kind: 'post' }] };
    answer({ body: state({ meta_configured: true, facebook: fb }) }, { body: state({ meta_configured: true, facebook: fb }) });
    mount();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Carols tonight' }));
    await waitFor(() => expect(calls.length).toBe(2));
    expect(sent(1)).toEqual({ platform: 'facebook', item: '1001_1', show_in_explore: false });
  });
});

describe('Connected accounts card: Facebook and Instagram', () => {
  it('stays "Coming soon" until Meta is set up on the server', async () => {
    answer({ body: state({ meta_configured: false }) });
    mount();
    await screen.findByLabelText('Your YouTube channel');
    expect(screen.queryByRole('button', { name: 'Connect with Facebook' })).toBeNull();
    expect(screen.getByText('Facebook · coming soon')).toBeTruthy();
    expect(screen.getByText('Instagram · coming soon')).toBeTruthy();
  });

  it('Connect with Facebook asks the server to start, and refuses to go anywhere but Facebook', async () => {
    answer({ body: state({ meta_configured: true }) }, { body: { url: 'https://evil.example/dialog' } });
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Connect with Facebook' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Connecting Facebook did not work. Please try again.', 'red'));
    expect(calls[1].opts?.method).toBe('POST');
    expect(sent(1)).toEqual({ platform: 'meta', action: 'start' });
  });

  it('after Facebook, the owner picks the Page; Cancel drops the list', async () => {
    const pending = { pages: [{ id: '1001', name: 'Probe Page', instagram: 'probe' }, { id: '1002', name: 'Other Page', instagram: null }], expires_at: '2026-12-16T10:15:00Z' };
    answer({ body: state({ meta_configured: true, meta_pending: pending }) }, { status: 201, body: state({ meta_configured: true, facebook: page, instagram: insta }) });
    mount();
    expect(await screen.findByText('Which Page is this listing?')).toBeTruthy();
    expect(screen.getByText('With Instagram @probe')).toBeTruthy();
    expect(screen.getByText('No Instagram account linked')).toBeTruthy();
    const go = screen.getByRole('button', { name: 'Connect this Page' });
    expect((go as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: /Probe Page/ }));
    fireEvent.click(go);
    await screen.findByText('Facebook Page');
    expect(sent(1)).toEqual({ platform: 'facebook', page_id: '1001' });
    expect(toast).toHaveBeenCalledWith('Your Page is connected.', 'green');
    expect(screen.getByText('@probe')).toBeTruthy();
    expect(screen.getAllByLabelText('Verified')).toHaveLength(2);
    cleanup();

    calls = [];
    answer({ body: state({ meta_configured: true, meta_pending: pending }) }, { body: state({ meta_configured: true }) });
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    await screen.findByRole('button', { name: 'Connect with Facebook' });
    expect(calls[1].path).toBe('/api/contributor/probe-church/social-accounts?platform=pending');
    expect(calls[1].opts?.method).toBe('DELETE');
  });

  it('each account disconnects on its own, after a confirm; an expired permission offers Connect again', async () => {
    answer({ body: state({ meta_configured: true, facebook: { ...page, status: 'needs_attention' }, instagram: insta }) }, { body: state({ meta_configured: true, facebook: page }) });
    mount();
    expect(await screen.findByRole('button', { name: 'Connect again' })).toBeTruthy();
    expect(screen.getByText(/Facebook stopped letting Citizens read this/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect Instagram' }));
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1].path).toBe('/api/contributor/probe-church/social-accounts?platform=instagram');
    expect(await screen.findByText(/No Instagram account is linked to this Page/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Change Page' })).toBeTruthy();
  });

  it('an editor sees what is connected, with nothing to change', async () => {
    answer({ body: state({ can_manage: false, meta_configured: true, facebook: page, automation_on: undefined }) });
    mount();
    await screen.findByText('Facebook Page');
    expect(screen.queryByRole('button', { name: /Facebook|Disconnect|Change Page/ })).toBeNull();
  });

  it('links to the privacy, terms and data-deletion pages', async () => {
    answer({ body: state() });
    mount();
    await screen.findByLabelText('Your YouTube channel');
    expect(screen.getByRole('link', { name: 'Privacy' }).getAttribute('href')).toBe('/privacy');
    expect(screen.getByRole('link', { name: 'Terms' }).getAttribute('href')).toBe('/terms');
    expect(screen.getByRole('link', { name: 'Deleting your data' }).getAttribute('href')).toBe('/data-deletion');
  });

  it("Facebook's return trip is said once, and taken out of the address bar", async () => {
    window.history.replaceState(null, '', '/dashboard/profile?social=none&x=1');
    const src = readFileSync(join(process.cwd(), 'src/frontend/app/connected-accounts.tsx'), 'utf8');
    new Function('window', 'React', 'document', browserJs(src))(window, React, document);
    const Fresh = (window as unknown as Record<string, Card>).ConnectedAccountsCard;
    expect(window.location.search).toBe('?x=1');
    Element.prototype.scrollIntoView = vi.fn();
    answer({ body: state({ meta_configured: true }) });
    render(React.createElement(Fresh, { slug: 'probe-church' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/did not share any Pages/), 'red'));
    cleanup();
    toast.mockReset();
    render(React.createElement(Fresh, { slug: 'probe-church' }));
    await screen.findByLabelText('Your YouTube channel');
    expect(toast).not.toHaveBeenCalled();
    window.history.replaceState(null, '', '/');
  });
});

const tiktok = {
  title: 'Probe Church', handle: '@probe', url: 'https://www.tiktok.com/@probe', verified: true, items: [],
  status: 'active', last_status: '3 recent videos', last_synced_at: '2026-12-16T03:41:00Z',
};

describe('Connected accounts card: TikTok', () => {
  it('stays "Coming soon" until TikTok is set up on the server', async () => {
    answer({ body: state({ meta_configured: true, tiktok_configured: false }) });
    mount();
    await screen.findByLabelText('Your YouTube channel');
    expect(screen.queryByRole('button', { name: 'Connect with TikTok' })).toBeNull();
    expect(screen.getByText('TikTok · coming soon')).toBeTruthy();
    expect(screen.queryByText('Facebook · coming soon')).toBeNull();
  });

  it('once everything is set up, nothing says "coming soon"', async () => {
    answer({ body: state({ meta_configured: true, tiktok_configured: true }) });
    mount();
    await screen.findByRole('button', { name: 'Connect with TikTok' });
    expect(screen.queryByLabelText('Coming soon')).toBeNull();
  });

  it('Connect with TikTok asks the server to start, and refuses to go anywhere but TikTok', async () => {
    answer({ body: state({ tiktok_configured: true }) }, { body: { url: 'https://www.tiktok.com.evil.example/v2/auth/authorize/' } });
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Connect with TikTok' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Connecting TikTok did not work. Please try again.', 'red'));
    expect(calls[1].opts?.method).toBe('POST');
    expect(sent(1)).toEqual({ platform: 'tiktok', action: 'start' });
  });

  it('a connected account shows its handle and Verified mark, and disconnects after a confirm', async () => {
    answer({ body: state({ tiktok_configured: true, tiktok }) }, { body: state({ tiktok_configured: true }) });
    mount();
    expect(await screen.findByText('@probe')).toBeTruthy();
    expect(screen.getByLabelText('Verified')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Connect with TikTok' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect TikTok' }));
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1].path).toBe('/api/contributor/probe-church/social-accounts?platform=tiktok');
    expect(calls[1].opts?.method).toBe('DELETE');
    expect(await screen.findByRole('button', { name: 'Connect with TikTok' })).toBeTruthy();
    expect(toast).toHaveBeenCalledWith('TikTok is disconnected.', 'green');
  });

  it('an expired permission says so and offers Connect again; an editor sees the status only', async () => {
    answer({ body: state({ tiktok_configured: true, tiktok: { ...tiktok, status: 'needs_attention' } }) });
    mount();
    expect(await screen.findByRole('button', { name: 'Connect again' })).toBeTruthy();
    expect(screen.getByText(/TikTok stopped letting Citizens read this/)).toBeTruthy();
    cleanup();
    answer({ body: state({ can_manage: false, tiktok_configured: true, tiktok, automation_on: undefined }) });
    mount();
    await screen.findByText('@probe');
    expect(screen.queryByRole('button', { name: /TikTok|Disconnect|Connect again/ })).toBeNull();
  });

  it("TikTok's return trip is said once, in TikTok's words", async () => {
    window.history.replaceState(null, '', '/dashboard/profile?social=tiktok-scopes');
    const src = readFileSync(join(process.cwd(), 'src/frontend/app/connected-accounts.tsx'), 'utf8');
    new Function('window', 'React', 'document', browserJs(src))(window, React, document);
    const Fresh = (window as unknown as Record<string, Card>).ConnectedAccountsCard;
    expect(window.location.search).toBe('');
    Element.prototype.scrollIntoView = vi.fn();
    answer({ body: state({ tiktok_configured: true }) });
    render(React.createElement(Fresh, { slug: 'probe-church' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/needs every permission TikTok asked about/), 'red'));
    window.history.replaceState(null, '', '/');
  });
});
