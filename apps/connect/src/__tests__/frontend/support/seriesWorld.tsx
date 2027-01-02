/** Courses, playlists and recordings in a test: the database's answers, what was written, and a sound element that plays when it is told to. */
import React from "react";
import * as ReactDOM from "react-dom";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { vi } from "vitest";
import { browserJs } from "./browserJs";
import { loadExplore, w, type Any } from "./exploreScreens";

export const ORG = "11111111-1111-4111-8111-111111111111";
export const KINDS = [
  { key: "playlist", label: "Playlist", plural: "Playlists", part: "video", parts: "videos", icon: "ListVideo", item_kinds: ["video"], needs_source: false },
  { key: "course", label: "Course", plural: "Courses", part: "lesson", parts: "lessons", icon: "GraduationCap", item_kinds: ["video", "text", "audio", "file", "event"], needs_source: false },
  { key: "audio", label: "Audio", plural: "Audio", part: "chapter", parts: "chapters", icon: "Headphones", item_kinds: ["audio"], needs_source: true },
];
export const SOURCES = [
  { key: "kjv", label: "King James Version", hint: "Free to record", credit: "King James Version", asks_who: false },
  { key: "permission", label: "Another Bible or book", hint: "Say who gave permission", credit: "With permission from", asks_who: true },
];
export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const part = (n: number, over: Any = {}): Any => ({ id: id(n), position: n, section: "", kind: "video", title: "Part " + n, seconds: 720, youtube_id: "v" + String(n).padStart(10, "0"), yt_title: "On YouTube " + n, yt_channel: "", yt_gone: false, file_path: null, event_id: null, body: "", refs: [], ...over });
export const sound = (n: number, over: Any = {}) => part(n, { kind: "audio", youtube_id: null, yt_title: "", title: "Chapter " + n, file_path: `${ORG}/${id(n)}.mp3`, seconds: 300, ...over });
export const card = (over: Any = {}): Any => ({ id: id(900), slug: "open-your-table-0000", kind: "course", title: "Open your table", about: "", who: "", live: true, cover: null, video: "v0000000001", contributor: ORG, by: "Hillside Church", by_slug: "hillside", by_logo: null, by_category: "churches-ministries", parts: 3, seconds: 4200, next: null, at: "2026-12-01T00:00:00Z", ...over });
export const whole = (items: Any[], over: Any = {}): Any => ({ id: id(900), kind: "course", title: "Open your table", about: "Make a meal.", who: "Naledi", learn: [], source: null, source_who: "", talk: false, live: true, items, ...over });

/** Tables and functions by name; every write, in order. */
export const db = { tables: {} as Record<string, Any[] | Any | null>, calls: {} as Record<string, unknown>, writes: [] as unknown[][], fail: new Set<string>() };
function query(table: string) {
  let wrote: unknown = null;
  const chain: Any = {};
  const filters: [string, unknown][] = [];
  for (const m of ["select", "order", "limit", "in", "gt", "neq", "is", "not", "range", "or"]) chain[m] = () => chain;
  chain.eq = (k: string, v: unknown) => { filters.push([k, v]); return chain; };
  for (const m of ["insert", "upsert", "delete", "update"]) chain[m] = (row?: unknown) => { wrote = [table, m, row]; return chain; };
  const end = () => {
    if (wrote) db.writes.push(wrote as unknown[]);
    if (db.fail.has(table)) return { data: null, error: { message: "no", code: "x" } };
    return { data: wrote ? null : db.tables[table] ?? [], error: null };
  };
  chain.maybeSingle = async () => { const r = end(); return { ...r, data: Array.isArray(r.data) ? r.data[0] ?? null : r.data }; };
  chain.then = (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve(end()).then(ok, no);
  return chain;
}
export const removed: string[] = [];
export const uploaded: string[] = [];
const sb = {
  from: query,
  rpc: async (name: string, args: unknown) => { if (name === "save_series") db.writes.push([name, args]); return db.fail.has(name) ? { data: null, error: db.calls[name] } : { data: db.calls[name] ?? null, error: null }; },
  storage: { from: () => ({ getPublicUrl: (p: string) => ({ data: { publicUrl: "https://xyiajtrvhlxaeplsiajj.supabase.co/storage/v1/object/public/series-media/" + p } }), remove: async (list: string[]) => { removed.push(...list); return { error: null }; }, upload: async (p: string) => { uploaded.push(p); return { error: null }; } }) },
};
export function reset() {
  Object.assign(db, { tables: { series_kinds: KINDS, series_sources: SOURCES }, calls: { series_cards: [] }, writes: [], fail: new Set() });
  removed.length = 0; uploaded.length = 0;
  (w.CCSeries as { forget: () => void } | undefined)?.forget();
}
export class Tape extends EventTarget {
  static all: Tape[] = [];
  onloadedmetadata: (() => void) | null = null;
  private held = "";
  get src() { return this.held; }
  /** A file picked on this device says how long it is straight away; one from the store when it plays. */
  set src(v: string) { this.held = v; if (v.startsWith("blob:")) queueMicrotask(() => this.onloadedmetadata?.()); }
  paused = true; ended = false; currentTime = 0; duration = 300; readyState = 0; playbackRate = 1; preload = "";
  constructor() { super(); Tape.all.push(this); }
  async play() { this.paused = false; if (!this.readyState) { this.readyState = 1; this.dispatchEvent(new Event("loadedmetadata")); } this.dispatchEvent(new Event("play")); }
  pause() { if (this.paused) return; this.paused = true; this.dispatchEvent(new Event("pause")); }
  load() { this.readyState = 0; }
  removeAttribute() { this.src = ""; }
  at(t: number) { this.currentTime = t; this.dispatchEvent(new Event("timeupdate")); }
  over() { this.paused = true; this.ended = true; this.dispatchEvent(new Event("pause")); this.dispatchEvent(new Event("ended")); this.ended = false; }
}
export function loadSeries(more: string[] = []) {
  loadExplore();
  vi.stubGlobal("Audio", Tape);
  w.CC_SUPABASE = sb;
  const run = (f: string) => new Function("window", "React", "ReactDOM", "document", browserJs(readFileSync(join(process.cwd(), "src/frontend/app", f), "utf8")))(window, React, ReactDOM, document);
  for (const f of ["wheel.tsx", "report.tsx", "series-cards.tsx", "series-sound.tsx", "series-pages.tsx", ...more]) run(f);
  w.CCLater = { load: async () => {}, Page: () => null };
}
