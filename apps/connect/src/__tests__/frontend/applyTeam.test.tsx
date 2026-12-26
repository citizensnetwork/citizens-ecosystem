/**
 * Apply to join a team (`src/frontend/app/apply-team.tsx`, migration 217).
 *
 * The real button and pop-up in jsdom against a fake Supabase client and a fake `authedFetch`: it invites an application
 * (optional note, cleaned and capped), sends it as a team application for the Contributor, then shows where the application
 * stands; a pending one is withdrawn after a confirm; a declined, withdrawn or approved one only reports itself. Nothing is
 * drawn for the Contributor themselves or a demo id, and a guest is sent to sign in.
 */
import React from 'react';
import ReactDOM from 'react-dom';
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { browserJs } from './support/browserJs';

type Api = {
  clean: (t: unknown) => string;
  labelFor: (s: string | null) => string;
  actionable: (s: string | null) => boolean;
  MAX: number;
  Button: React.ComponentType<{ contributor: { id: string; name: string; slug: string } }>;
};
let X: Api;
const ME = '11111111-1111-4111-8111-111111111111';
const ORG = '22222222-2222-4222-8222-222222222222';
const toast = vi.fn();
const showSignIn = vi.fn();
const authedFetch = vi.fn();
let own: unknown;
let selectFilters: Record<string, unknown>;
let user: { id: string } | null;

beforeAll(() => {
  const w = window as unknown as Record<string, unknown>;
  w.React = React;
  new Function('window', 'React', browserJs(readFileSync(join(process.cwd(), 'src/frontend/app/map-v2-strings.tsx'), 'utf8')))(window, React);
  w.Icon = function Icon({ name }: { name: string }) { return React.createElement('i', { 'data-icon': name }); };
  new Function('window', 'React', 'ReactDOM', browserJs(readFileSync(join(process.cwd(), 'src/frontend/app/apply-team.tsx'), 'utf8')))(window, React, ReactDOM);
  X = (window as unknown as { ApplyTeam: Api }).ApplyTeam;
});

beforeEach(() => {
  own = null;
  selectFilters = {};
  user = { id: ME };
  authedFetch.mockReset();
  toast.mockClear();
  showSignIn.mockClear();
  const w = window as unknown as Record<string, unknown>;
  w.authedFetch = authedFetch;
  w.useApp = () => ({ realUser: user, toast, showSignIn });
  w.CC_SUPABASE = {
    from(table: string) {
      expect(table).toBe('volunteer_applications');
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = (k: string, v: unknown) => { selectFilters[k] = v; return chain; };
      chain.maybeSingle = () => Promise.resolve({ data: own, error: null });
      return chain;
    },
  };
});
afterEach(cleanup);

const contributor = { id: ORG, name: 'Helpers Co', slug: 'helpers' };
const ok = (json: unknown, status = 201) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(json) });

describe('helpers', () => {
  it('cleans the note: no control or direction-override characters, trimmed, 500 characters at most', () => {
    expect(X.clean('  hello  ')).toBe('hello');
    expect(X.clean('a\u202Eb\u0000c')).toBe('abc');
    expect(X.clean('line one\nline two')).toBe('line one\nline two');
    expect(X.clean('x'.repeat(900))).toHaveLength(X.MAX);
    expect(X.clean(undefined)).toBe('');
  });

  it('says where an application stands, and only a new or pending one can be pressed', () => {
    expect(X.labelFor(null)).toBe('Apply');
    expect(X.labelFor('pending')).toBe('Application sent');
    expect(X.labelFor('approved')).toBe('Application approved');
    expect(X.labelFor('declined')).toBe('Not accepted this time');
    expect(X.labelFor('withdrawn')).toBe('Application withdrawn');
    expect([null, 'pending'].every((s) => X.actionable(s))).toBe(true);
    expect(['approved', 'declined', 'withdrawn'].some((s) => X.actionable(s))).toBe(false);
  });
});

describe('the button', () => {
  it('sends a team application with the cleaned note and then shows it as sent', async () => {
    authedFetch.mockReturnValue(ok({ id: 'app-1' }));
    render(React.createElement(X.Button, { contributor }));
    const btn = await screen.findByRole('button', { name: 'Apply' });
    expect(selectFilters).toEqual({ applicant_id: ME, entity_type: 'team', entity_id: ORG });
    fireEvent.click(btn);
    expect(screen.getByRole('dialog', { name: 'Apply to join the team' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/say a little about you/i), { target: { value: '  I can cook\u202E for all  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send application' }));
    await waitFor(() => expect(authedFetch).toHaveBeenCalledTimes(1));
    const [url, init] = authedFetch.mock.calls[0];
    expect(url).toBe('/api/contributor/helpers/volunteers');
    expect(JSON.parse(init.body)).toEqual({ action: 'apply', entity_type: 'team', entity_id: ORG, message: 'I can cook for all' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Application sent' })).toBeTruthy());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(toast).toHaveBeenCalledWith('Your application is on its way.', 'green');
  });

  it('sends no note at all when it is blank', async () => {
    authedFetch.mockReturnValue(ok({ id: 'app-1' }));
    render(React.createElement(X.Button, { contributor }));
    fireEvent.click(await screen.findByRole('button', { name: 'Apply' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send application' }));
    await waitFor(() => expect(authedFetch).toHaveBeenCalled());
    expect(JSON.parse(authedFetch.mock.calls[0][1].body)).toEqual({ action: 'apply', entity_type: 'team', entity_id: ORG });
  });

  it('says so when they already applied or are already on the team, and when it fails', async () => {
    authedFetch.mockReturnValueOnce(ok({ error: 'You have already applied for this opportunity' }, 409));
    render(React.createElement(X.Button, { contributor }));
    fireEvent.click(await screen.findByRole('button', { name: 'Apply' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send application' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('You have already applied here.', 'gold'));

    authedFetch.mockReturnValueOnce(ok({ error: 'You are already part of this team' }, 409));
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send application' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('You are already part of this team.', 'gold'));

    authedFetch.mockReturnValueOnce(ok({}, 500));
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send application' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('We could not send that. Try again.', 'error'));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('closes the pop-up with Cancel or Escape, and sends nothing', async () => {
    render(React.createElement(X.Button, { contributor }));
    fireEvent.click(await screen.findByRole('button', { name: 'Apply' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(authedFetch).not.toHaveBeenCalled();
  });

  it('a pending application can be withdrawn after a confirm; keeping it changes nothing', async () => {
    own = { id: 'app-9', status: 'pending' };
    render(React.createElement(X.Button, { contributor }));
    const btn = await screen.findByRole('button', { name: 'Application sent' });
    fireEvent.click(btn);
    expect(screen.getByRole('alertdialog', { name: 'Withdraw your application?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(authedFetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Application sent' }));
    authedFetch.mockReturnValue(ok({ ok: true }, 200));
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
    await waitFor(() => expect(authedFetch).toHaveBeenCalledTimes(1));
    expect(JSON.parse(authedFetch.mock.calls[0][1].body)).toEqual({ action: 'withdraw', application_id: 'app-9' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Application withdrawn' })).toBeTruthy());
  });

  it.each([
    ['approved', 'Application approved'],
    ['declined', 'Not accepted this time'],
    ['withdrawn', 'Application withdrawn'],
  ])('a %s application only reports itself', async (status, label) => {
    own = { id: 'app-9', status };
    render(React.createElement(X.Button, { contributor }));
    const btn = await screen.findByRole('button', { name: label });
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(btn);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('a guest is sent to sign in', async () => {
    user = null;
    render(React.createElement(X.Button, { contributor }));
    fireEvent.click(await screen.findByRole('button', { name: 'Apply' }));
    expect(showSignIn).toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith('Sign in to apply.', 'gold');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('draws nothing for the Contributor themselves or a demo id', async () => {
    const a = render(React.createElement(X.Button, { contributor: { ...contributor, id: ME } }));
    await new Promise((r) => setTimeout(r, 20));
    expect(a.container.innerHTML).toBe('');
    cleanup();
    const b = render(React.createElement(X.Button, { contributor: { ...contributor, id: 'c1' } }));
    await new Promise((r) => setTimeout(r, 20));
    expect(b.container.innerHTML).toBe('');
  });
});
