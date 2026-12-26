/**
 * Contact choices and the event Connect pop-up (`src/frontend/app/contact-connect.tsx`): which ways to reach a place are listed
 * (and when one opens directly), the device default for Connect, the .ics file, and the pop-up's behaviour.
 */
import React from 'react';
import ReactDOM from 'react-dom';
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { browserJs } from './support/browserJs';

type Choice = {
  key: string;
  kind: string;
  icon: string;
  label: string;
  href?: string;
  external?: boolean;
};
type Api = {
  contactChoices: (
    x: { tel?: string; mail?: string; wa?: string; canMessage?: boolean },
    labels: Record<string, string>,
  ) => Choice[];
  contactMode: (c: Choice[]) => string;
  readPrefs: (accountNp?: Record<string, unknown> | null) => {
    ask: boolean;
    notify: boolean;
    calendar: boolean;
    reminder: string;
  };
  prefsFromAccount: (
    np: Record<string, unknown> | null | undefined,
  ) => { ask: boolean; notify: boolean; calendar: boolean; reminder: string } | null;
  writePrefs: (p: Record<string, unknown>, app?: Record<string, unknown>) => unknown;
  buildIcs: (ev: Record<string, unknown>, opts?: Record<string, unknown>, now?: number) => string;
  ConnectDialog: React.ComponentType<{
    ev: Record<string, unknown>;
    initial: { notify: boolean; calendar: boolean; reminder: string };
    onOk: (c: Record<string, unknown>, remember: boolean) => void;
    onCancel: () => void;
  }>;
};

const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');
const w = window as unknown as Record<string, unknown>;
let C: Api;
const labels = {
  call: 'Call',
  email: 'Email',
  whatsapp: 'WhatsApp',
  messageInApp: 'Message in the app',
};

beforeAll(() => {
  new Function('window', browserJs(read('src/frontend/app/map-v2-strings.tsx')))(window);
  new Function(
    'window',
    'React',
    'document',
    'ReactDOM',
    browserJs(read('src/frontend/app/contact-connect.tsx')),
  )(window, React, document, ReactDOM);
  C = w.ContactConnect as Api;
});
beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe('contact choices', () => {
  it('lists Call, Email, WhatsApp then the in-app Message', () => {
    const c = C.contactChoices(
      { tel: 'tel:+27125550100', mail: 'mailto:a@b.co', wa: 'https://wa.me/1', canMessage: true },
      labels,
    );
    expect(c.map((x) => x.key)).toEqual(['call', 'mail', 'wa', 'message']);
    expect(c[c.length - 1].kind).toBe('message');
    expect(c.find((x) => x.key === 'wa')?.external).toBe(true);
  });

  it('opens a single link directly only when no Message applies', () => {
    expect(C.contactMode(C.contactChoices({ tel: 'tel:+27125550100' }, labels))).toBe('direct');
    expect(
      C.contactMode(C.contactChoices({ tel: 'tel:+27125550100', canMessage: true }, labels)),
    ).toBe('list');
    expect(C.contactMode(C.contactChoices({ canMessage: true }, labels))).toBe('list');
    expect(C.contactMode(C.contactChoices({}, labels))).toBe('none');
  });
});

describe('the Connect default (device + account)', () => {
  it('asks each time until told otherwise, and ignores bad stored values', () => {
    expect(C.readPrefs()).toEqual({ ask: true, notify: true, calendar: false, reminder: '1h' });
    C.writePrefs({ ask: false, calendar: true, reminder: '1d' });
    expect(C.readPrefs()).toEqual({ ask: false, notify: true, calendar: true, reminder: '1d' });
    window.localStorage.setItem(
      'cc_connect_pref_v1',
      JSON.stringify({ reminder: 'weekly', ask: 'no' }),
    );
    expect(C.readPrefs().reminder).toBe('1h');
    window.localStorage.setItem('cc_connect_pref_v1', '{not json');
    expect(C.readPrefs().ask).toBe(true);
  });

  it('prefers account connect_* over localStorage when present', () => {
    C.writePrefs({ ask: true, calendar: false, reminder: '1h' });
    const fromAccount = C.prefsFromAccount({
      connect_ask: false,
      connect_notify: false,
      connect_calendar: true,
      connect_reminder: '15m',
    });
    expect(fromAccount).toEqual({ ask: false, notify: false, calendar: true, reminder: '15m' });
    expect(C.readPrefs({ connect_ask: false, connect_reminder: '1d' })).toEqual({
      ask: false,
      notify: true,
      calendar: false,
      reminder: '1d',
    });
    expect(C.prefsFromAccount({})).toBeNull();
    expect(C.prefsFromAccount(null)).toBeNull();
  });

  it('writes connect_* through saveNotificationPref when signed in', () => {
    const saved: Array<[string, unknown]> = [];
    const app = {
      realUser: { id: 'u1' },
      myProfileMeta: { notificationPrefs: {} },
      saveNotificationPref: (k: string, v: unknown) => {
        saved.push([k, v]);
      },
    };
    C.writePrefs({ ask: false, notify: true, calendar: true, reminder: '1d' }, app);
    expect(saved).toEqual([
      ['connect_ask', false],
      ['connect_notify', true],
      ['connect_calendar', true],
      ['connect_reminder', '1d'],
    ]);
    expect(JSON.parse(window.localStorage.getItem('cc_connect_pref_v1') || '{}').ask).toBe(false);
  });
});

describe('the calendar file', () => {
  const ev = {
    id: 'e1',
    title: 'Sunday; celebration, all',
    description: 'Line one\nLine two',
    location: 'Hall',
    address: '1 Road',
    startsAt: '2026-10-10T08:00:00.000Z',
    endsAt: '2026-10-10T10:30:00.000Z',
  };

  it('writes a timed event with escaped text, a link back and a reminder', () => {
    const ics = C.buildIcs(
      ev,
      { reminder: '1d', origin: 'https://connect.example' },
      Date.UTC(2026, 9, 1),
    );
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('DTSTART:20261010T080000Z');
    expect(ics).toContain('DTEND:20261010T103000Z');
    expect(ics).toContain('SUMMARY:Sunday\\; celebration\\, all');
    expect(ics).toContain('LOCATION:Hall\\, 1 Road');
    expect(ics).toContain('URL:https://connect.example/e/e1');
    expect(ics).toContain('TRIGGER:-P1D');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.split('\r\n').every((l) => l.length <= 75)).toBe(true);
  });

  it('defaults to an hour, omits the alarm for none, and makes a date-only event all-day', () => {
    const noEnd = C.buildIcs({ ...ev, endsAt: '' }, { reminder: 'none' });
    expect(noEnd).toContain('DTEND:20261010T090000Z');
    expect(noEnd).not.toContain('VALARM');
    const day = C.buildIcs({ id: 'e2', title: 'Day', date: '2026-10-10' });
    expect(day).toContain('DTSTART;VALUE=DATE:20261010');
    expect(day).toContain('DTEND;VALUE=DATE:20261011');
  });

  it('returns nothing for an event with no date', () => {
    expect(C.buildIcs({ id: 'e3', title: 'No date' })).toBe('');
  });
});

describe('the pop-up', () => {
  const ev = { id: 'e1', title: 'Sunday celebration', startsAt: '2026-10-10T08:00:00.000Z' };
  const mount = (onOk = vi.fn(), onCancel = vi.fn()) => {
    render(
      React.createElement(C.ConnectDialog, {
        ev,
        initial: { notify: true, calendar: false, reminder: '1h' },
        onOk,
        onCancel,
      }),
    );
    return { onOk, onCancel };
  };

  it('is a modal dialog with OK first (bottom-left) and hands back the choices', () => {
    const { onOk } = mount();
    expect(screen.getByRole('dialog').getAttribute('aria-modal')).toBe('true');
    const buttons = screen.getAllByRole('button');
    expect(buttons[0].textContent).toBe('OK');
    fireEvent.click(screen.getByLabelText(/Add to my calendar/));
    fireEvent.change(screen.getByLabelText(/Remind me/), { target: { value: '1d' } });
    fireEvent.click(screen.getByLabelText(/Do this every time/));
    fireEvent.click(buttons[0]);
    expect(onOk).toHaveBeenCalledWith(
      { attend: true, notify: true, calendar: true, reminder: '1d' },
      true,
    );
  });

  it('closes on Escape and on Cancel without choosing', () => {
    const { onOk, onCancel } = mount();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByText('Cancel'));
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onOk).not.toHaveBeenCalled();
  });
});
