// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — words somebody is still writing (founder, 2026-12-24: Back never loses what you typed)
//  ------------------------------------------------------------------
//  useKept(key, start) is useState for a form that is not saved yet. Closing the form (Back, a tap outside, another section)
//  never loses it: the same form opened again holds what was typed, for as long as the app is open. It is only in memory.
//    const [value, setValue, forget] = window.useKept('post:new', '');
//  forget(): the words are saved, or given up on purpose (Cancel). Signing out forgets everybody's (store.jsx).
// ════════════════════════════════════════════════════════════════════
(function () {
  const { useState, useRef, useCallback } = React;
  const kept = new Map();

  function useKept(key, start) {
    const [value, setValue] = useState(() => (kept.has(key) ? kept.get(key) : typeof start === 'function' ? start() : start));
    const latest = useRef(value);
    latest.current = value;
    const write = useCallback((next) => {
      latest.current = typeof next === 'function' ? next(latest.current) : next;
      kept.set(key, latest.current);
      setValue(latest.current);
    }, [key]);
    const forget = useCallback(() => { kept.delete(key); }, [key]);
    return [value, write, forget];
  }
  useKept.clear = () => kept.clear();

  window.useKept = useKept;
})();
