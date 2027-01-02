// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — words somebody is still writing (founder, 2026-12-24: Back never loses what you typed)
//  ------------------------------------------------------------------
//  useKept(key, start) is useState for a form that is not saved yet. Closing the form (Back, a tap outside, another section)
//  never loses it: the same form opened again holds what was typed, for as long as the app is open. It is only in memory.
//    const [value, setValue, forget] = window.useKept('post:new', '');
//  forget(): the words are saved, or given up on purpose (Cancel). Signing out forgets everybody's (store.tsx).
//
//  useKept.device keeps something on this device, also after the app is closed (founder, 2026-12-30: a part of a page that is ticked waits
//  there until it goes live). put() answers whether it could be kept, so nobody is told so when it was not. Signing out forgets these too.
// ════════════════════════════════════════════════════════════════════
const { useState, useRef, useCallback } = React;
const kept = new Map();

function useKept(key: string, start) {
  const [value, setValue] = useState(() => (kept.has(key) ? kept.get(key) : typeof start === 'function' ? start() : start));
  const latest = useRef(value);
  latest.current = value;
  const write = useCallback((next) => {
    latest.current = typeof next === 'function' ? next(latest.current) : next;
    kept.set(key, latest.current);
    setValue(latest.current);
  }, [key]);
  const forget = useCallback(() => { kept.delete(key); }, [key]);
  return [value, write, forget] as const;
}

const ON_DEVICE = 'cc_kept:';
const shelf = () => { try { return window.localStorage || null; } catch { return null; } };
useKept.device = {
  read: (key: string): unknown => { try { return JSON.parse(shelf()?.getItem(ON_DEVICE + key) || 'null'); } catch { return null; } },
  put: (key: string, value: unknown): boolean => { try { const s = shelf(); if (!s) return false; s.setItem(ON_DEVICE + key, JSON.stringify(value)); return true; } catch { return false; } },
  drop: (key: string) => { try { shelf()?.removeItem(ON_DEVICE + key); } catch { /* private mode: there was nothing */ } },
};
useKept.clear = () => {
  kept.clear();
  try { const s = shelf(); if (s) Object.keys(s).filter((k) => k.indexOf(ON_DEVICE) === 0).forEach((k) => s.removeItem(k)); } catch { /* private mode: there was nothing */ }
};

/** Is one of these (what somebody typed), or a photo they chose, still kept for them? Then the page may not load again (fresh.js). */
useKept.holds = (typed: string[]): boolean => {
  let photo = false;
  const all = JSON.stringify(Array.from(kept.values()), (_key, v) => { if (v instanceof Blob || (typeof v === 'string' && v.startsWith('blob:'))) photo = true; return v; });
  return photo || typed.some((words) => all.includes(JSON.stringify(words)));
};

window.useKept = useKept;
export { useKept };
