/** Glossary terms in running text, the pop-up that defines them, and the full glossary list (UI-GLOSS-002 to 004). */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { findTerm, GLOSSARY, glossSplit, tipPosition, type GlossaryTerm } from "../glossary.js";

/**
 * `text` with the first use of each glossary term underlined dotted. The term's definition pops up (GlossaryTip) when
 * it is pointed at, focused with the keyboard, or tapped.
 */
export function Glossed(props: { text: string }) {
  return (
    <>
      {glossSplit(props.text).map((p, i) =>
        typeof p === "string" ? p : (
          <span key={i} className="term" tabIndex={0} data-term={p.term.term} aria-label={`${p.text}: ${p.term.definition}`}>{p.text}</span>
        ),
      )}
    </>
  );
}

/** One term written out by hand, such as a table's row label, with the same pop-up. */
export function Term(props: { name: string; children?: ReactNode }) {
  const term = findTerm(props.name);
  const text = props.children ?? props.name;
  if (!term) return <>{text}</>;
  return <span className="term" tabIndex={0} data-term={term.term} aria-label={`${typeof text === "string" ? text : term.term}: ${term.definition}`}>{text}</span>;
}

interface Open { el: HTMLElement; term: GlossaryTerm; pinned: boolean }

/**
 * The one pop-up for every marked term on the page, drawn at the top of the page so a scrolling panel or a table never
 * clips it, and kept inside the window. Hover and focus show it; a tap or click pins it until a tap elsewhere, Esc,
 * scrolling or resizing.
 */
export function GlossaryTip() {
  const [open, setOpen] = useState<Open | null>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const current = useRef<Open | null>(null);
  current.current = open;

  useEffect(() => {
    const termEl = (t: EventTarget | null) => (t instanceof Element ? (t.closest(".term") as HTMLElement | null) : null);
    const show = (el: HTMLElement, pinned: boolean) => {
      const term = findTerm(el.dataset.term ?? "");
      if (term) setOpen({ el, term, pinned });
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const el = termEl(e.target);
      if (el && current.current?.el !== el) show(el, false);
    };
    const out = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const o = current.current;
      if (o && !o.pinned && termEl(e.target) === o.el && termEl(e.relatedTarget) !== o.el) setOpen(null);
    };
    const focusIn = (e: FocusEvent) => {
      const el = termEl(e.target);
      if (el) show(el, current.current?.el === el ? current.current.pinned : false);
    };
    const focusOut = (e: FocusEvent) => {
      const o = current.current;
      if (o && !o.pinned && termEl(e.target) === o.el) setOpen(null);
    };
    const click = (e: MouseEvent) => {
      const el = termEl(e.target);
      const o = current.current;
      if (el) {
        // A tap on a term opens it; a second tap closes it.
        if (o?.el === el && o.pinned) setOpen(null);
        else show(el, true);
        return;
      }
      if (o && !(e.target instanceof Node && box.current?.contains(e.target))) setOpen(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && current.current) setOpen(null);
      else if (e.key === "Enter" && termEl(e.target)) show(termEl(e.target)!, true);
    };
    const close = () => { if (current.current) setOpen(null); };
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", out);
    document.addEventListener("focusin", focusIn);
    document.addEventListener("focusout", focusOut);
    document.addEventListener("click", click);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerout", out);
      document.removeEventListener("focusin", focusIn);
      document.removeEventListener("focusout", focusOut);
      document.removeEventListener("click", click);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, []);

  // Point the term at the pop-up for screen readers while it is open.
  useEffect(() => {
    if (!open) return;
    open.el.setAttribute("aria-describedby", "glossary-tip");
    return () => open.el.removeAttribute("aria-describedby");
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !box.current || !open.el.isConnected) { setAt(null); return; }
    const r = open.el.getBoundingClientRect();
    const b = box.current.getBoundingClientRect();
    setAt(tipPosition(r, { width: b.width, height: b.height }, { width: window.innerWidth, height: window.innerHeight }));
  }, [open]);

  if (!open) return null;
  return (
    <div ref={box} id="glossary-tip" className="glossary-tip" role="tooltip" style={at ? { left: at.left, top: at.top } : { left: 0, top: 0, visibility: "hidden" }}>
      <strong>{open.term.term}</strong>
      <span>{open.term.definition}</span>
    </div>
  );
}

/** Every term with its definition, as a list a reader can scan. */
export function GlossaryList() {
  return (
    <section className="panel glossary" aria-labelledby="glossary-heading">
      <h2 id="glossary-heading">Words used here</h2>
      <dl>
        {GLOSSARY.map((t) => (
          <div key={t.term}>
            <dt>{t.term}</dt>
            <dd>{t.definition}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
