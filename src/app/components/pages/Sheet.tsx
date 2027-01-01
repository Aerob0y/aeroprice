/** A sheet from the foot of a phone's screen (UI-PG-004, UI-PG-012), closed by its button, a tap outside it or Escape. */
import { useEffect, useRef, type ReactNode } from "react";

export function Sheet(props: { title: string; close: () => void; done?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), { close } = props;
  const end = useRef(close);
  end.current = close;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") end.current(); };
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("keydown", esc); before?.focus?.(); };
  }, []);
  return (
    <div className="pg-sheet-back" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="pg-sheet" role="dialog" aria-modal="true" aria-label={props.title} tabIndex={-1} ref={box}>
        <div className="pg-sheet-body">{props.children}</div>
        <div className="pg-sheet-foot"><button className="pg-button" onClick={close}>{props.done ?? "Close"}</button></div>
      </div>
    </div>
  );
}
