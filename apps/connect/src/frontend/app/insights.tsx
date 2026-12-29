// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Insights: Admin Overview · Admin Reports · Assist-login
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const W = window.WORLD; // words and categories of this world (engine-world.js)
const F = React.Fragment;
const { useState } = React;
const { Avatar, Button, Segmented, Empty } = window.UI;
const Icon = window.Icon;

// ── tiny charts ─────────────────────────────────────────────────────
function Bars({ groups, series, height = 130 }: { groups: any; series: any; height?: any }) {
  // groups: [label...], series: [{name,color,data:[]}]
  const max = Math.max(...series.flatMap((s) => s.data), 1);
  return h('div', { className: 'flex items-end justify-between gap-2', style: { height } },
    groups.map((g, i) => h('div', { key: g, className: 'flex-1 flex flex-col items-center gap-1.5 h-full justify-end' },
      h('div', { className: 'w-full flex items-end justify-center gap-0.5 flex-1' },
        series.map((s) => h('div', { key: s.name, className: 'rounded-t-md transition-all', title: s.name + ': ' + s.data[i], style: { width: 7, height: Math.max(2, (s.data[i] / max) * 100) + '%', background: s.color } }))),
      h('span', { className: 'text-[9px] text-muted-foreground font-medium' }, g))));
}

function StackBar({ parts }: { parts: any }) { // parts: [{label,value,color}]
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  return h(F, null,
    h('div', { className: 'flex h-3 rounded-full overflow-hidden bg-muted' },
      parts.map((p) => p.value > 0 && h('div', { key: p.label, title: p.label + ': ' + p.value, style: { width: (p.value / total * 100) + '%', background: p.color } }))),
    h('div', { className: 'flex flex-wrap gap-x-4 gap-y-1.5 mt-3' },
      parts.filter((p) => p.value > 0).sort((a, b) => b.value - a.value).map((p) => h('span', { key: p.label, className: 'flex items-center gap-1.5 text-xs text-muted-foreground' },
        h('span', { className: 'w-2.5 h-2.5 rounded-sm', style: { background: p.color } }),
        h('b', { className: 'text-foreground' }, p.label), Math.round(p.value / total * 100) + '%'))));
}

const KpiCard = (label: string, value, color: string, sub?: any) => h('div', { className: 'bg-card rounded-2xl p-3 border border-border' },
  h('p', { className: 'text-xs text-muted-foreground font-semibold leading-tight' }, label),
  h('p', { className: 'text-xl font-bold mt-1', style: { color } }, value),
  sub && h('p', { className: 'text-xs font-semibold mt-0.5', style: { color: sub.up ? 'var(--ok)' : 'var(--text-2)' } }, (sub.up ? '▲ ' : '') + sub.text));

const SectionCard = ({ title, right, children }: { title: string; right?: any; children?: React.ReactNode }) => h('div', { className: 'bg-card rounded-2xl border border-border p-4' },
  h('div', { className: 'flex items-center justify-between mb-3' }, h('p', { className: 'text-sm font-bold text-foreground' }, title), right),
  children);

// ════════════════════════ ADMIN OVERVIEW ═══════════════════════════
const agoShort = (iso) => {
  if (!iso) return '';
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 3600) return Math.max(1, Math.floor(s / 60)) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + ' hour' + (Math.floor(s / 3600) === 1 ? '' : 's') + ' ago';
  return Math.floor(s / 86400) + ' day' + (Math.floor(s / 86400) === 1 ? '' : 's') + ' ago';
};

function AdminOverview({ setTab }: { setTab: Fn }) {
  const app = window.useApp();
  const { events, places, citizens, contributors, applications, reports, assistLoginAs, adminStats } = app;
  const liveNow = events.filter((e) => e.isLive).length;
  const pendingApps = applications.filter((a) => a.status === 'pending').length;
  const openReports = reports.filter((r) => r.status === 'open').length;
  const [q, setQ] = useState('');
  const real = !!adminStats; // signed-in admin with live platform data

  // category distribution across all events
  const catCounts = {};
  events.forEach((e) => { catCounts[e.category] = (catCounts[e.category] || 0) + 1; });
  const catParts = Object.entries(catCounts).map(([id, v]) => { const c = window.DATA.getCategory(id); return { label: c ? c.short : id, value: v, color: c ? c.hex : 'var(--accent)' }; });

  // growth (6 weeks): the events created in each week, from created_at
  const weeks = [0, 0, 0, 0, 0, 0];
  events.forEach((e) => {
    if (!e.createdAt) return;
    const age = Math.floor((Date.now() - new Date(e.createdAt).getTime()) / (7 * 86400000));
    if (age >= 0 && age < 6) weeks[5 - age] += 1;
  });
  const growthGroups = ['-5w', '-4w', '-3w', '-2w', '-1w', 'now'];
  const growthSeries = [{ name: 'New events', color: 'var(--accent)', data: weeks }];

  // activity feed: the latest created events, never an invented line
  const activity = events.filter((e) => e.createdAt).slice().sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)).slice(0, 5)
    .map((e) => { const org = contributors.find((c) => c.id === e.organizerId); return ['CalendarPlus', 'var(--accent-ink)', (org ? org.name : e.organizerName || 'A community member') + ' created “' + e.title + '”', agoShort(e.createdAt)]; });
  const filtered = contributors.filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase()));
  const viewCount = (n, singular: string) => 'View ' + n + ' ' + singular + (Number(n) === 1 ? '' : 's');
  const memberCount = real ? (adminStats.totalUsers || 0) : citizens.length;
  const contributorCount = contributors.length;

  return h('div', { className: 'px-4 sm:px-5 py-4 space-y-4 fade-in' },
    h('div', { className: 'grid grid-cols-2 sm:grid-cols-5 gap-2' },
      KpiCard('Events', events.length, 'var(--accent-ink)'), KpiCard('Places', places.length, 'var(--info)'),
      h('button', {
        type: 'button', onClick: () => setTab('citizens'),
        className: 'bg-card rounded-2xl p-3 border border-border text-left hover:border-gold-dark transition-colors min-h-[44px]',
        'aria-label': viewCount(memberCount, real ? 'member' : W.term('user').toLocaleLowerCase('en')),
      },
        h('p', { className: 'text-xs text-muted-foreground font-semibold leading-tight' }, real ? 'Members' : W.term('user', 'Many')),
        h('p', { className: 'text-xl font-bold mt-1', style: { color: 'var(--ok)' } }, memberCount)),
      h('button', {
        type: 'button', onClick: () => setTab('contributors'),
        className: 'bg-card rounded-2xl p-3 border border-border text-left hover:border-gold-dark transition-colors min-h-[44px]',
        'aria-label': viewCount(contributorCount, W.term('partner').toLocaleLowerCase('en')),
      },
        h('p', { className: 'text-xs text-muted-foreground font-semibold leading-tight' }, W.term('partner', 'Many')),
        h('p', { className: 'text-xl font-bold mt-1', style: { color: 'var(--plum)' } }, contributorCount)),
      KpiCard('Live now', liveNow, 'var(--error)', liveNow ? { up: false, text: 'on the map' } : null)),

    (pendingApps > 0 || openReports > 0) && h('div', { className: 'grid sm:grid-cols-2 gap-2' },
      h('button', { onClick: () => setTab('applications'), className: 'flex items-center gap-3 p-3.5 bg-warn/10 border border-warn/30 rounded-2xl text-left hover:bg-warn/20 transition-colors' },
        h('div', { className: 'w-9 h-9 rounded-xl bg-warn/15 flex items-center justify-center shrink-0' }, h(Icon, { name: 'Clock', size: 16, style: { color: 'var(--warn)' } })),
        h('div', { className: 'flex-1' }, h('p', { className: 'text-sm font-bold text-warn' }, pendingApps + ' application' + (pendingApps === 1 ? '' : 's') + ' to review'), h('p', { className: 'text-xs text-warn' }, 'Awaiting your decision')),
        h(Icon, { name: 'ArrowRight', size: 15, style: { color: 'var(--warn)' } })),
      h('button', { onClick: () => setTab('reports'), className: 'flex items-center gap-3 p-3.5 bg-destructive/10 border border-destructive/30 rounded-2xl text-left hover:bg-destructive/10 transition-colors' },
        h('div', { className: 'w-9 h-9 rounded-xl bg-destructive/15 flex items-center justify-center shrink-0' }, h(Icon, { name: 'Flag', size: 16, style: { color: 'var(--error)' } })),
        h('div', { className: 'flex-1' }, h('p', { className: 'text-sm font-bold text-destructive' }, openReports + ' open report' + (openReports === 1 ? '' : 's')), h('p', { className: 'text-xs text-destructive' }, 'Content moderation queue')),
        h(Icon, { name: 'ArrowRight', size: 15, style: { color: 'var(--error)' } }))),

    h('div', { className: 'grid sm:grid-cols-2 gap-4' },
      h(SectionCard, { title: 'Platform growth', right: h('span', { className: 'text-xs text-muted-foreground' }, '6 weeks') },
        h('div', { className: 'flex items-center gap-4 mb-2 text-xs text-muted-foreground' },
          growthSeries.map((s) => h('span', { key: s.name, className: 'flex items-center gap-1' }, h('span', { className: 'w-2.5 h-2.5 rounded', style: { background: s.color } }), s.name))),
        h(Bars, { groups: growthGroups, series: growthSeries })),
      h(SectionCard, { title: 'Events by category' }, h(StackBar, { parts: catParts }))),

    h(SectionCard, { title: 'Recent platform activity' },
      h('div', { className: 'space-y-0 -mb-1' }, activity.length === 0 ? h('p', { className: 'text-xs text-muted-foreground py-2.5' }, 'Nothing yet.') : activity.map(([ic, c, t, time], i) => h('div', { key: i, className: 'flex items-start gap-3 py-2.5 border-b border-border/50 last:border-b-0' },
        h('div', { className: 'w-7 h-7 rounded-lg flex items-center justify-center shrink-0', style: { background: window.UI.tint(c), color: window.UI.catInk(c) } }, h(Icon, { name: ic, size: 13 })),
        h('div', { className: 'flex-1 min-w-0' }, h('p', { className: 'text-xs text-foreground leading-snug' }, t), h('p', { className: 'text-xs text-muted-foreground mt-0.5' }, time)))))),

    // assist-login
    h('div', { className: 'bg-card rounded-2xl border border-border overflow-hidden' },
      h('div', { className: 'p-4 border-b border-border' },
        h('div', { className: 'flex items-center gap-2 mb-1' }, h('div', { className: 'w-8 h-8 rounded-xl flex items-center justify-center', style: { background: window.UI.tint('var(--plum)') } }, h(Icon, { name: 'KeyRound', size: 15, style: { color: 'var(--plum)' } })),
          h('p', { className: 'text-sm font-bold text-foreground' }, 'Assist a contributor')),
        h('p', { className: 'text-xs text-muted-foreground' }, 'Log into a contributor\u2019s dashboard to help them — only with their permission. Your actions are logged.'),
        h('div', { className: 'flex items-center gap-2 px-3 py-2 mt-3 bg-card border border-border rounded-xl' },
          h(Icon, { name: 'Search', size: 14, className: 'text-muted-foreground shrink-0' }),
          h('input', { value: q, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setQ(e.target.value), placeholder: 'Search contributors…', className: 'flex-1 text-sm bg-transparent outline-none text-foreground placeholder:text-muted-foreground' }))),
      h('div', { className: 'divide-y divide-border/60 max-h-72 overflow-y-auto' },
        filtered.map((c) => h('div', { key: c.id, className: 'flex items-center gap-3 px-4 py-2.5' },
          h(Avatar, { src: c.profilePhoto, name: c.name, size: 36, rounded: 'xl' }),
          h('div', { className: 'flex-1 min-w-0' }, h('p', { className: 'text-sm font-bold text-foreground truncate flex items-center gap-1' }, c.name, h(Icon, { name: 'BadgeCheck', size: 12, className: 'text-gold' })), h('p', { className: 'text-xs text-muted-foreground truncate' }, c.dominantNiche + ' · ' + c.followerCount.toLocaleString() + ' followers')),
          h(Button, { variant: 'soft', size: 'sm', icon: 'LogIn', onClick: () => assistLoginAs(c.id) }, 'Log in as')))))); 
}

// ════════════════════════ ADMIN REPORTS ════════════════════════════
const RSEV = { high: { c: 'var(--error)', l: 'High' }, medium: { c: 'var(--warn)', l: 'Medium' }, low: { c: 'var(--text-2)', l: 'Low' } };
const RICON = { event: 'Calendar', place: 'MapPin', user: 'User', message: 'MessageCircle', broadcast: 'Megaphone' };
const RSTATUS = { open: { c: 'var(--warn)', bg: window.UI.tint('var(--warn)'), l: 'Open' }, resolved: { c: 'var(--ok)', bg: window.UI.tint('var(--ok)'), l: 'Resolved' }, removed: { c: 'var(--error)', bg: window.UI.tint('var(--error)'), l: 'Removed' }, dismissed: { c: 'var(--text-2)', bg: window.UI.tint('var(--text-2)'), l: 'Dismissed' } };

function ReportCard({ r, onResolve, onRemoveComment }: { r: any; onResolve: any; onRemoveComment: any }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const noun = { place_post: 'post', event_update: 'update' }[r.targetType] || 'comment';
  const isComment = ['comment', 'place_post', 'event_update'].indexOf(r.targetType) !== -1 && !!onRemoveComment;
  const removeComment = async () => {
    setBusy(true);
    const ok = await onRemoveComment(r.id);
    if (!ok) { setBusy(false); setConfirming(false); }
  };
  const sev = RSEV[r.severity] || RSEV.low;
  const st = RSTATUS[r.status] || RSTATUS.open;
  return h('div', { className: 'bg-card rounded-2xl border border-border overflow-hidden', 'data-report-card': r.id },
    h('div', { className: 'p-4' },
      h('div', { className: 'flex items-start gap-3' },
        h('div', { className: 'w-10 h-10 rounded-xl flex items-center justify-center shrink-0', style: { background: window.UI.tint(sev.c), color: sev.c } }, h(Icon, { name: RICON[r.targetType] || 'Flag', size: 17 })),
        h('div', { className: 'flex-1 min-w-0' },
          h('div', { className: 'flex items-center gap-2 flex-wrap' },
            h('p', { className: 'text-sm font-bold text-foreground' }, r.targetName),
            h('span', { className: 'px-2 py-0.5 rounded-full text-[9px] font-bold', style: { background: st.bg, color: st.c } }, st.l)),
          h('div', { className: 'flex items-center gap-2 mt-1 flex-wrap text-xs' },
            h('span', { className: 'font-bold px-2 py-0.5 rounded-full', style: { background: window.UI.tint(sev.c), color: sev.c } }, sev.l + ' severity'),
            h('span', { className: 'text-muted-foreground capitalize flex items-center gap-1' }, h(Icon, { name: 'Tag', size: 9 }), r.reason),
            h('span', { className: 'text-muted-foreground' }, String(r.targetType || '').replace('_', ' '))))),
      h('p', { className: 'text-xs text-muted-foreground mt-3 leading-relaxed' }, r.detail),
      h('div', { className: 'flex items-center gap-2 mt-3 text-xs text-muted-foreground' },
        r.reporterPhoto ? h(Avatar, { src: r.reporterPhoto, size: 18, rounded: 'full' }) : h('div', { className: 'w-[18px] h-[18px] rounded-full bg-muted flex items-center justify-center' }, h(Icon, { name: 'User', size: 10 })),
        h('span', null, 'Reported by ', h('b', { className: 'text-foreground/80' }, r.reporter)),
        h('span', null, '· ' + new Date(r.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))),
      r.resolution && r.status !== 'open' && h('div', { className: 'mt-3 p-2.5 bg-muted/60 rounded-xl' },
        h('p', { className: 'text-xs font-bold text-muted-foreground mb-0.5' }, 'Resolution'), h('p', { className: 'text-xs text-foreground' }, r.resolution))),
    r.status === 'open' && isComment && confirming && h('div', { className: 'border-t border-border p-3 space-y-2', 'data-confirm': 'delete-comment', role: 'alertdialog', 'aria-label': 'Confirm deleting this ' + noun },
      h('p', { className: 'text-xs text-foreground leading-relaxed' }, 'Delete this ' + noun + ' for everyone? It cannot be undone. The report is marked resolved and the action is logged.'),
      h('div', { className: 'flex gap-2' },
        h(Button, { variant: 'danger', size: 'sm', className: 'flex-1', icon: 'Trash2', disabled: busy, onClick: removeComment }, busy ? 'Deleting…' : 'Delete ' + noun),
        h(Button, { variant: 'outline', size: 'sm', disabled: busy, onClick: () => setConfirming(false) }, 'Keep it'))),
    r.status === 'open' && !(isComment && confirming) && h('div', { className: 'border-t border-border p-3 flex gap-2' },
      h(Button, { variant: 'success', size: 'sm', className: 'flex-1', icon: 'Check', onClick: () => onResolve(r.id, 'resolved', 'Reviewed and actioned.') }, 'Resolve'),
      isComment
        ? h(Button, { variant: 'danger', size: 'sm', className: 'flex-1', icon: 'Trash2', onClick: () => setConfirming(true) }, 'Delete ' + noun)
        : h(Button, { variant: 'danger', size: 'sm', className: 'flex-1', icon: 'Trash2', onClick: () => onResolve(r.id, 'removed', 'Content removed for violating guidelines.') }, 'Remove'),
      h(Button, { variant: 'outline', size: 'sm', icon: 'X', onClick: () => onResolve(r.id, 'dismissed', 'Reviewed — no action needed.') }, 'Dismiss')));
}

function AdminReports() {
  const app = window.useApp();
  const { reports, resolveReport, removeReportedComment } = app;
  const [filter, setFilter] = useState('open');
  const open = reports.filter((r) => r.status === 'open').length;
  const list = reports.filter((r) => filter === 'all' || (filter === 'open' ? r.status === 'open' : r.status !== 'open'));
  // reason breakdown
  const reasons = {};
  reports.forEach((r) => { reasons[r.reason] = (reasons[r.reason] || 0) + 1; });
  const reasonArr = Object.entries<number>(reasons).sort((a, b) => b[1] - a[1]);

  return h('div', { className: 'px-4 sm:px-5 py-4 space-y-4 fade-in' },
    h(SectionCard, { title: 'Reports by reason', right: h('span', { className: 'text-xs font-bold text-warn' }, open + ' open') },
      h('div', { className: 'flex flex-wrap gap-2' }, reasonArr.map(([reason, n]) => h('span', { key: reason, className: 'flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-muted text-xs' },
        h('span', { className: 'font-bold text-foreground' }, n), h('span', { className: 'text-muted-foreground capitalize' }, reason))))),
    h(Segmented, { options: [{ value: 'open', label: 'Open (' + open + ')' }, { value: 'closed', label: 'Closed' }, { value: 'all', label: 'All' }], value: filter, onChange: setFilter }),
    list.length === 0 ? h(Empty, { icon: 'ShieldCheck', title: 'All clear', sub: 'No reports match this filter.' })
      : h('div', { className: 'space-y-3' }, list.map((r) => h(ReportCard, { key: r.id, r, onResolve: resolveReport, onRemoveComment: removeReportedComment }))));
}

window.AdminOverview = AdminOverview;
window.AdminReports = AdminReports;
export { AdminOverview, AdminReports };
