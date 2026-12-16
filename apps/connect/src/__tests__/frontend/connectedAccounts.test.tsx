/**
 * Connected accounts, the Dashboard card (`src/frontend/app/connected-accounts.jsx`, migration 209).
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
  const src = readFileSync(join(process.cwd(), 'src/frontend/app/connected-accounts.jsx'), 'utf8');
  new Function('window', 'React', 'document', src)(window, React, document);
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
