// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — what plays a recording, and the bar that follows it (founder, 2027-01-01)
//  ------------------------------------------------------------------
//  One player for the whole app, so a chapter goes on while somebody looks at something else. It is the browser's own sound element:
//  the recordings are files of ours (series-media), never YouTube's, which may not play behind a page.
//
//    Sound.play(album, i, at)  starts one track of an album, from `at` seconds
//    Sound.use()               what is playing now: { album, i, on, at, of, speed, sleep, stuck }
//    Bar                       the small bar on every other screen (CCSeries.Host)
//
//  The phone's lock screen and headset buttons work it too (Media Session). Where somebody is, is kept every KEEP seconds, on a pause and at
//  the end, for whoever is signed in. Nothing else is counted.
//  Fetched with the group 'series' (later.tsx). Words: MapV2Strings.series. Styles: assets/series.css. Public: window.SeriesSound, window.SeriesBar.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect } = React;
const S = window.CCSeries;
const T = () => window.MapV2Strings.series;
const Glyph = (p: { name: string; size?: number; fill?: string }) => h(window.Icon, { ...p, 'aria-hidden': true });

export interface Track { id: string; title: string; src: string; seconds: number }
export interface Album { slug: string; title: string; by: string; pic: string; tracks: Track[] }
/** sleep: 0 off, minutes, or END: when this one is over. */
export interface Now { album: Album | null; i: number; on: boolean; at: number; of: number; speed: number; sleep: number; stuck: boolean }

const SPEEDS = [1, 1.25, 1.5, 0.75];
const END = -1;
const SLEEPS = [0, 15, 30, END];
const KEEP = 15;                  // seconds of listening between two notes of where somebody is
const LATE = 5;                   // this close to the end, it starts from the beginning again
const BACK = 15;
const ON = 30;
const IDLE: Now = { album: null, i: 0, on: false, at: 0, of: 0, speed: 1, sleep: 0, stuck: false };

let now = IDLE;
let me = '';
let kept = -1;
let sleeps = 0;
const heard = new Set<(n: Now) => void>();
const say = (patch: Partial<Now>) => {
  const was = !!now.album;
  now = { ...now, ...patch };
  heard.forEach((fn) => fn(now));
  if (was !== !!now.album) window.dispatchEvent(new CustomEvent(S.PLAYING, { detail: !!now.album }));
};
const track = () => (now.album ? now.album.tracks[now.i] : undefined);

let player: HTMLAudioElement | null = null;
function keep(done?: boolean) {
  const t = track();
  if (!t || (!done && Math.floor(now.at) === kept)) return;
  kept = Math.floor(now.at);
  // a finished one starts from the beginning the next time
  void S.mark(me, t.id, done ? 0 : now.at, done || undefined);
}

function audio(): HTMLAudioElement {
  if (player) return player;
  const a = new Audio();
  player = a;
  a.preload = 'metadata';
  a.addEventListener('timeupdate', () => {
    if (!now.album) return;
    say({ at: a.currentTime });
    if (a.currentTime - kept >= KEEP || a.currentTime < kept) keep();
  });
  a.addEventListener('loadedmetadata', () => { if (Number.isFinite(a.duration)) say({ of: a.duration, stuck: false }); });
  a.addEventListener('play', () => { say({ on: true, stuck: false }); lock(); });
  a.addEventListener('pause', () => { say({ on: false }); lock(); if (!a.ended) keep(); });
  a.addEventListener('error', () => { if (now.album) say({ on: false, stuck: true }); });
  a.addEventListener('ended', () => {
    keep(true);
    const last = !now.album || now.i >= now.album.tracks.length - 1;
    if (now.sleep === END) { say({ sleep: 0, at: 0 }); return; }
    if (!last && now.album) play(now.album, now.i + 1, 0); else say({ at: 0 });
  });
  return a;
}
function begin() { audio().play().catch((e: unknown) => { if (!(e instanceof DOMException && e.name === 'AbortError')) say({ on: false, stuck: !(e instanceof DOMException && e.name === 'NotAllowedError') }); }); }

/** What the lock screen shows and does. */
function lock() {
  const s = navigator.mediaSession;
  const t = track();
  if (!s || !now.album || !t || typeof MediaMetadata === 'undefined') return;
  s.metadata = new MediaMetadata({ title: t.title, artist: now.album.by, album: now.album.title, artwork: now.album.pic ? [{ src: now.album.pic }] : [] });
  s.playbackState = now.on ? 'playing' : 'paused';
  const does: [MediaSessionAction, () => void][] = [['play', begin], ['pause', pause], ['seekbackward', () => skip(-BACK)], ['seekforward', () => skip(ON)], ['previoustrack', () => step(-1)], ['nexttrack', () => step(1)]];
  does.forEach(([name, go]) => { try { s.setActionHandler(name, go); } catch { /* this browser has no such button */ } });
}

/** `at`: where it starts. Without it, a track that is already in the player goes on. */
function play(album: Album, i: number, at?: number) {
  const t = album.tracks[i];
  if (!t) return;
  const a = audio();
  const same = now.album && track() && track()!.id === t.id;
  if (same && at === undefined) { say({ album, i }); begin(); return; }
  if (now.album && now.on) keep();
  const from = at && at < t.seconds - LATE ? at : 0;
  kept = -1;
  if (!same) a.src = t.src;
  say({ album, i, at: from, of: t.seconds, stuck: false });
  const jump = () => { a.playbackRate = now.speed; if (from || same) a.currentTime = from; };
  if (a.readyState >= 1 && same) jump(); else a.addEventListener('loadedmetadata', jump, { once: true });
  begin();
}
function pause() { if (player && !player.paused) player.pause(); }
function toggle() { if (now.on) pause(); else if (now.album) begin(); }
function seek(to: number) { if (!player || !now.album) return; const t = Math.max(0, Math.min(to, (now.of || to) - 0.5)); player.currentTime = t; say({ at: t }); }
function skip(by: number) { seek(now.at + by); }
function step(by: number) { if (now.album && now.album.tracks[now.i + by]) play(now.album, now.i + by, 0); }
function faster() { const speed = SPEEDS[(SPEEDS.indexOf(now.speed) + 1) % SPEEDS.length]; if (player) player.playbackRate = speed; say({ speed }); }
function sleepy() {
  const sleep = SLEEPS[(SLEEPS.indexOf(now.sleep) + 1) % SLEEPS.length];
  window.clearTimeout(sleeps);
  if (sleep > 0) sleeps = window.setTimeout(() => { pause(); say({ sleep: 0 }); }, sleep * 60000);
  say({ sleep });
}
function stop() {
  pause();
  window.clearTimeout(sleeps);
  if (player) { player.removeAttribute('src'); player.load(); }
  if (navigator.mediaSession) navigator.mediaSession.metadata = null;
  say({ ...IDLE, speed: now.speed });
}
function use(): Now {
  const [state, set] = useState(now);
  useEffect(() => { set(now); heard.add(set); return () => { heard.delete(set); }; }, []);
  return state;
}
const speedOf = (n: Now) => n.speed + '\u00d7';
const sleepOf = (n: Now) => (n.sleep === END ? T().sleeps.end : n.sleep ? T().sleeps.min(n.sleep) : T().sleeps.off);

/** On every screen but its own. It says how much is left, and goes only when somebody closes it. */
function Bar() {
  const app = window.useApp() as unknown as { realUser: { id: string } | null; nav: { page: string; params: { slug?: string } }; go: (page: string, params: object) => void };
  const n = use();
  const t = track();
  const who = app.realUser ? app.realUser.id : '';
  useEffect(() => { me = who; }, [who]);
  if (!n.album || !t) return null;
  const { album } = n;
  if (app.nav.page === 'series' && app.nav.params.slug === album.slug) return null;
  return h('section', { className: 'sr-bar', 'aria-label': T().bar, 'data-at': app.nav.page },
    h('button', { type: 'button', className: 'sr-bar-go', 'aria-label': T().openIt(album.title), onClick: () => app.go('series', { slug: album.slug, item: t.id }) },
      album.pic ? h('img', { src: album.pic, alt: '' }) : h('i', null, h(Glyph, { name: 'Headphones', size: 20 })),
      h('span', null, h('b', null, t.title), h('small', null, n.stuck ? T().stuck : T().left(S.clock(Math.max(0, n.of - n.at)))))),
    h('button', { type: 'button', className: 'sr-bar-do', 'data-main': '', 'aria-label': n.on ? T().pause : T().play, onClick: toggle }, h(Glyph, { name: n.on ? 'Pause' : 'Play', size: 18, fill: 'currentColor' })),
    h('button', { type: 'button', className: 'sr-bar-do', 'aria-label': T().stop, onClick: stop }, h(Glyph, { name: 'X', size: 18 })));
}

/** Who is listening: set by the page that starts it, and by the bar after that. */
const listener = (id: string) => { me = id; };
export const SeriesSound = { BACK, ON, play, pause, toggle, seek, skip, step, faster, sleepy, stop, use, listener, speedOf, sleepOf };
export const SeriesBar = Bar;
window.SeriesSound = SeriesSound;
window.SeriesBar = SeriesBar;
