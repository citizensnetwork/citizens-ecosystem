// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — what every dialog of our own does with the keyboard
//
//    window.useDialog(card, start, onClose)    used by Do's cards (do-kit.tsx) and the crown's block (crown-block.tsx)
// ════════════════════════════════════════════════════════════════════
const { useEffect, useRef } = React;

const TABBABLE = 'a[href],button:not([disabled]),input:not([disabled])';
/** A dialog of our own: focus goes in and stays in, Escape and Back close it, and focus goes back to where it came from. */
export function useDialog(card: React.RefObject<HTMLElement | null>, start: React.RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  window.useBackGuard(true, onClose);
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    if (start.current) start.current.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close.current(); return; }
      if (e.key !== 'Tab' || !card.current) return;
      const all = Array.from(card.current.querySelectorAll<HTMLElement>(TABBABLE));
      const at = all.indexOf(document.activeElement as HTMLElement);
      if (all.length && (e.shiftKey ? at <= 0 : at === all.length - 1 || at === -1)) { e.preventDefault(); all[e.shiftKey ? all.length - 1 : 0].focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); if (from && from.isConnected) from.focus({ preventScroll: true }); };
  }, []);
}

window.useDialog = useDialog;
