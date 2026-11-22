"use client";

import { useEffect, useRef, type HTMLAttributes, type Ref } from "react";

type Props = HTMLAttributes<HTMLDivElement> & {
  onDismiss: () => void;
  busy?: boolean;
  ref?: Ref<HTMLDivElement>;
};

// One keyboard/focus policy for every overlay, independent of its visual layout.
export function Dialog({ onDismiss, busy = false, ref, children, onMouseDown, onClick, ...props }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const latest = useRef({ onDismiss, busy });
  useEffect(() => { latest.current = { onDismiss, busy }; }, [onDismiss, busy]);
  useEffect(() => {
    const dialog = root.current;
    if (!dialog) return;
    const previous = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusable = () => Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]')).filter((element) => element.getClientRects().length > 0).sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING ? 1 : -1);
    const items = focusable();
    const first = items.find((element) => ['INPUT', 'TEXTAREA'].includes(element.tagName)) ?? items[0] ?? dialog;
    first.focus({ preventScroll: true });
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault(); event.stopImmediatePropagation();
        if (!latest.current.busy) latest.current.onDismiss();
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      const start = items[0]; const end = items[items.length - 1];
      if (!start) { event.preventDefault(); dialog.focus(); return; }
      if (event.shiftKey && (document.activeElement === start || !dialog.contains(document.activeElement))) { event.preventDefault(); end.focus(); }
      else if (!event.shiftKey && (document.activeElement === end || !dialog.contains(document.activeElement))) { event.preventDefault(); start.focus(); }
    };
    document.addEventListener("keydown", keyboard, true);
    return () => {
      document.removeEventListener("keydown", keyboard, true);
      document.body.style.overflow = previousOverflow;
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return <div {...props} role="dialog" aria-modal="true" tabIndex={-1} ref={(element) => {
    root.current = element;
    if (typeof ref === "function") ref(element);
    else if (ref) ref.current = element;
  }} onMouseDown={(event) => { if (!busy || event.target !== event.currentTarget) onMouseDown?.(event); }} onClick={(event) => { if (!busy || event.target !== event.currentTarget) onClick?.(event); }}>{children}</div>;
}
