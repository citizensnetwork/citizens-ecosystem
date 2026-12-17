// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — "Apply" on a Contributor page: ask to be part of their team (founder spec, 2026-12-17).
//
//  One button beside Connect, Message and Volunteer. It opens a small glass pop-up with an optional note (up to 500
//  characters) and sends an application through the volunteers API (entity_type 'team', entity_id the Contributor). The
//  Contributor reviews it in the Volunteer manager; approving it sends the person a team invite they accept or decline.
//  Once applied the button shows where the application stands, and a pending one can be withdrawn. A withdrawn or declined
//  application is final, so the button then only reports it.
//
//  Needs migration 217 for the live database to accept team applications; before it is applied the send fails kindly.
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const { useState, useEffect, useRef, useCallback } = React;

  const MAX = 500;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const isUuid = (v) => typeof v === 'string' && UUID.test(v);
  const S = () => window.MapV2Strings.sheet.apply;

  /** Control and bidi-override characters out, line breaks kept, trimmed, capped. Mirrors the API and the database. */
  function clean(text) {
    return String(text == null ? '' : text)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '')
      .trim()
      .slice(0, MAX);
  }

  /** The words the button shows for an application status (null: no application yet, so the button invites one). */
  function labelFor(status) {
    const T = S();
    if (status === 'pending') return T.applied;
    if (status === 'approved') return T.approved;
    if (status === 'declined') return T.declined;
    if (status === 'withdrawn') return T.withdrawn;
    return T.apply;
  }

  /** Whether the button may be pressed in this state: a new application, or a pending one (to withdraw). */
  const actionable = (status) => !status || status === 'pending';

  /** Own application for this Contributor, if any: { id, status } or null. */
  async function readOwn(sb, me, contributorId) {
    const { data, error } = await sb.from('volunteer_applications').select('id, status')
      .eq('applicant_id', me).eq('entity_type', 'team').eq('entity_id', contributorId).maybeSingle();
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    return row && row.id ? { id: row.id, status: row.status } : null;
  }

  function Dialog({ name, busy, onSend, onCancel }) {
    const T = S();
    const [text, setText] = useState('');
    const card = useRef(null);
    useEffect(() => {
      const from = document.activeElement;
      if (card.current) card.current.focus({ preventScroll: true });
      const onKey = (e) => {
        if (e.key === 'Escape') { e.stopPropagation(); onCancel(); return; }
        if (e.key !== 'Tab' || !card.current) return;
        const f = Array.prototype.slice.call(card.current.querySelectorAll('textarea,button')).filter((n) => !n.disabled);
        if (!f.length) return;
        const first = f[0]; const last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === card.current)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      };
      document.addEventListener('keydown', onKey, true);
      return () => {
        document.removeEventListener('keydown', onKey, true);
        if (from && from.isConnected && from.focus) from.focus({ preventScroll: true });
      };
    }, []);
    return ReactDOM.createPortal(
      h('div', { 'data-cc': 'veil', onPointerDown: (e) => { if (e.target === e.currentTarget) onCancel(); } },
        h('div', { ref: card, tabIndex: -1, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'cc-apply-title', 'data-cc': 'dialog', 'data-apply': 'dialog' },
          h('h2', { id: 'cc-apply-title' }, T.title),
          h('p', { 'data-cc': 'sub' }, name),
          h('label', { 'data-apply': 'field', htmlFor: 'cc-apply-msg' },
            h('span', null, T.lead),
            h('textarea', {
              id: 'cc-apply-msg', 'data-apply': 'msg', rows: 4, maxLength: MAX, value: text, placeholder: T.placeholder,
              onChange: (e) => setText(e.target.value),
            }),
            h('small', { 'data-apply': 'count', 'aria-live': 'polite' }, text.length + ' / ' + MAX)),
          h('div', { 'data-cc': 'buttons' },
            h('button', { type: 'button', 'data-cc': 'ok', 'data-apply': 'send', disabled: busy, onClick: () => onSend(clean(text)) }, T.send),
            h('button', { type: 'button', 'data-cc': 'cancel', onClick: onCancel }, T.cancel)))),
      document.body);
  }

  function Withdraw({ busy, onYes, onNo }) {
    const T = S();
    const card = useRef(null);
    useEffect(() => {
      const from = document.activeElement;
      if (card.current) card.current.focus({ preventScroll: true });
      const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onNo(); } };
      document.addEventListener('keydown', onKey, true);
      return () => {
        document.removeEventListener('keydown', onKey, true);
        if (from && from.isConnected && from.focus) from.focus({ preventScroll: true });
      };
    }, []);
    return ReactDOM.createPortal(
      h('div', { 'data-cc': 'veil', onPointerDown: (e) => { if (e.target === e.currentTarget) onNo(); } },
        h('div', { ref: card, tabIndex: -1, role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'cc-withdraw-title', 'data-cc': 'dialog', 'data-apply': 'withdraw' },
          h('h2', { id: 'cc-withdraw-title' }, T.withdrawTitle),
          h('div', { 'data-cc': 'buttons' },
            h('button', { type: 'button', 'data-cc': 'ok', 'data-apply': 'withdraw-yes', disabled: busy, onClick: onYes }, T.withdraw),
            h('button', { type: 'button', 'data-cc': 'cancel', onClick: onNo }, T.keep)))),
      document.body);
  }

  /**
   * The Apply button for a Contributor page. `contributor` needs { id, name, slug }. Renders nothing for the Contributor
   * themselves, for a demo (non-uuid) Contributor and while the person's own application is still loading.
   */
  function Button({ contributor }) {
    const app = window.useApp();
    const Icon = window.Icon;
    const T = S();
    const me = app.realUser && app.realUser.id;
    const cid = contributor && contributor.id;
    const [mine, setMine] = useState(undefined);
    const [dialog, setDialog] = useState(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
      let live = true;
      const sb = window.CC_SUPABASE;
      setMine(undefined);
      if (!me || !sb || !isUuid(cid)) { setMine(null); return undefined; }
      (async () => {
        try { const row = await readOwn(sb, me, cid); if (live) setMine(row); }
        catch (e) { if (live) setMine(null); }
      })();
      return () => { live = false; };
    }, [me, cid]);

    const send = useCallback(async (message) => {
      if (busy) return;
      setBusy(true);
      try {
        const res = await window.authedFetch('/api/contributor/' + encodeURIComponent(contributor.slug || 'apply') + '/volunteers', {
          method: 'POST',
          body: JSON.stringify({ action: 'apply', entity_type: 'team', entity_id: cid, message: message || undefined }),
        });
        const json = await res.json().catch(() => ({}));
        if (res.status === 409) {
          app.toast(/already part/i.test(json.error || '') ? T.onTeam : T.already, 'gold');
          setDialog(null);
        } else if (!res.ok) {
          app.toast(T.failed, 'error');
        } else {
          setMine({ id: json.id || '', status: 'pending' });
          setDialog(null);
          app.toast(T.sent, 'green');
        }
      } catch (e) { app.toast(T.failed, 'error'); }
      setBusy(false);
    }, [busy, cid, contributor, app, T]);

    const withdraw = useCallback(async () => {
      if (busy || !mine || !mine.id) return;
      setBusy(true);
      try {
        const res = await window.authedFetch('/api/contributor/' + encodeURIComponent(contributor.slug || 'apply') + '/volunteers', {
          method: 'POST',
          body: JSON.stringify({ action: 'withdraw', application_id: mine.id }),
        });
        if (!res.ok) throw new Error('withdraw ' + res.status);
        setMine({ id: mine.id, status: 'withdrawn' });
        setDialog(null);
        app.toast(T.withdrew, 'gold');
      } catch (e) { app.toast(T.failed, 'error'); }
      setBusy(false);
    }, [busy, mine, contributor, app, T]);

    if (!contributor || !isUuid(cid) || cid === me) return null;
    if (me && mine === undefined) return null;
    const status = mine ? mine.status : null;
    const press = () => {
      if (!me) { app.toast(T.signIn, 'gold'); if (app.showSignIn) app.showSignIn(); return; }
      if (status === 'pending') setDialog('withdraw');
      else if (!status) setDialog('apply');
    };
    return h(React.Fragment, null,
      h('button', {
        type: 'button', 'data-mv2': 'cp-apply', 'data-apply-state': status || 'none',
        'aria-disabled': actionable(status) ? undefined : 'true', onClick: press,
      }, h(Icon, { name: status === 'approved' ? 'Check' : 'UserPlus', size: 16 }), labelFor(status)),
      dialog === 'apply' ? h(Dialog, { name: contributor.name, busy, onSend: send, onCancel: () => setDialog(null) }) : null,
      dialog === 'withdraw' ? h(Withdraw, { busy, onYes: withdraw, onNo: () => setDialog(null) }) : null);
  }

  window.ApplyTeam = { Button, clean, labelFor, actionable, MAX };
})();
