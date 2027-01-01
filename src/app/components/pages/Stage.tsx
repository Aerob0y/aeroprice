/**
 * The stage (UI-PG-036): one figure large and at most three small beside it, or under it on a phone. A small one pressed
 * takes the large spot and the one there takes its place; Escape, or the small copy of the page's own, puts all back.
 */
import { useEffect, useState, type ReactNode } from "react";
import { swapped } from "../../pages/figure.js";
import "./parts.css";

export interface StageFigure { id: string; title: string; render: (small: boolean) => ReactNode }
export interface StageProps {
  figures: readonly StageFigure[];
  /** The figure that starts large; the first when not given. */
  main?: string | undefined;
  /** Where the small ones stand on a computer. */
  side?: "right" | "under" | undefined;
}

export function Stage(props: StageProps) {
  const byId = new Map(props.figures.map((f) => [f.id, f])), first = props.main !== undefined && byId.has(props.main) ? props.main : props.figures[0]?.id;
  const home = [...(first === undefined ? [] : [first]), ...props.figures.map((f) => f.id).filter((id) => id !== first)].slice(0, 4), of = JSON.stringify(home);
  const [kept, setKept] = useState<{ of: string; order: string[] } | null>(null);
  // Other figures, or another main one, start the stage afresh.
  const order = kept?.of === of ? kept.order : home, moved = order[0] !== home[0];
  const pick = (id: string) => setKept({ of, order: swapped(order, id, home) });
  useEffect(() => {
    if (!moved) return;
    const back = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !(e.target as Element | null)?.closest?.("input, select, textarea, dialog")) setKept({ of, order: JSON.parse(of) as string[] }); };
    document.addEventListener("keydown", back);
    return () => document.removeEventListener("keydown", back);
  }, [moved, of]);
  if (!order.length) return null;
  return (
    <div className={`pg-stage pg-stage-${props.side ?? "right"}${kept ? " pg-swapped" : ""}`}>
      <div className="pg-stage-main" key={order[0]}>{byId.get(order[0]!)!.render(false)}</div>
      {order.length > 1 && <div className="pg-stage-small">{order.slice(1).map((id, i) => {
        const f = byId.get(id)!;
        // Keyed by its place, so the button pressed keeps the keyboard's focus; the picture in it is not part of the button's name.
        return <div className="pg-stage-one" key={i}><div className="pg-stage-picture" key={id} aria-hidden="true" inert>{f.render(true)}</div><button aria-label={`Show ${f.title} large`} title={`Show ${f.title} large`} onClick={() => pick(id)} /></div>;
      })}</div>}
    </div>
  );
}
