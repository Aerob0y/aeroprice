/**
 * A sheet from the foot of a phone's screen (UI-PG-004, UI-PG-012), closed by its button, a tap outside it or Escape. While it is
 * open Tab and Shift+Tab stay inside it (UI-PG-063).
 */
import { useEffect, useRef, type ReactNode } from "react";

const TAKES_FOCUS = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
/**
 * UI-PG-063: where Tab goes from `at` inside `box`: the first of what takes focus after the last, the last before the first, and
 * back inside from anywhere outside; null where the browser's own next is already inside.
 */
export function tabWithin(box: HTMLElement, at: Element | null, back: boolean): HTMLElement | null {
  const all = [...box.querySelectorAll<HTMLElement>(TAKES_FOCUS)], first = all[0], last = all[all.length - 1];
  if (!first || !last) return box;
  if (!at || at === box || !box.contains(at)) return back ? last : first;
  return back ? (at === first ? last : null) : at === last ? first : null;
}

export function Sheet(props: { title: string; close: () => void; done?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), { close } = props;
  const end = useRef(close);
  end.current = close;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const esc = (e: KeyboardEvent) => {
      // UI-PG-068: Escape is the sheet's before anything under it hears of it (the bar, a presentation), unless what holds the
      // focus inside says it takes Escape itself.
      if (e.key === "Escape") { if ((e.target as Element | null)?.closest?.("[data-own-escape]")) return; e.stopPropagation(); end.current(); }
      else if (e.key === "Tab" && box.current) { const to = tabWithin(box.current, document.activeElement, e.shiftKey); if (to) { e.preventDefault(); to.focus(); } }
    };
    window.addEventListener("keydown", esc, true);
    return () => { window.removeEventListener("keydown", esc, true); before?.focus?.(); };
  }, []);
  return (
    <div className="pg-sheet-back" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="pg-sheet" role="dialog" aria-modal="true" aria-label={props.title} tabIndex={-1} ref={box}>
        <div className="pg-sheet-body">{props.children}</div>
        <div className="pg-sheet-foot"><button className="pg-act" onClick={close}>{props.done ?? "Close"}</button></div>
      </div>
    </div>
  );
}
