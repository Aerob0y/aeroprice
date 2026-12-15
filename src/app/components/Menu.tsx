/**
 * A drop-down menu: a button that opens a list of choices, used for the Data menu on the top bar (UI-004) and the chart
 * picker on each story tab (UI-STORY-001) and the Inputs and Outputs groups of section tabs (UI-NAV-001). Closes on a
 * choice, a click outside it, or Escape. A menu inside a sideways-scrolling bar sets `fixed`, so its list is placed
 * against the screen under the button rather than clipped by the bar.
 */
import { Fragment, useRef, useState, type CSSProperties, type ReactNode } from "react";

export interface MenuChoice {
  key: string;
  label: ReactNode;
  /** Choices in the same group sit together; a rule separates groups. */
  group?: string;
  /** A small heading over the first choice of its group (e.g. "Diagnostics", UI-NAV-004). */
  heading?: string;
  disabled?: boolean;
  /** The choice now showing, marked in the list. */
  on?: boolean;
  pick: () => void;
  /**
   * A second action on the right third of the choice, in its own colour (UI-NAV-003): e.g. send a tab to the
   * chart page's Compare panel rather than open it.
   */
  side?: { label: ReactNode; title: string; pick: () => void } | undefined;
}

export function Menu(props: { label: ReactNode; choices: MenuChoice[]; title?: string; className?: string; active?: boolean; fixed?: boolean }) {
  const [shown, setShown] = useState(false);
  const [place, setPlace] = useState<CSSProperties | undefined>(undefined);
  const button = useRef<HTMLButtonElement>(null);
  const toggle = () => {
    if (!shown && props.fixed && button.current) {
      const r = button.current.getBoundingClientRect();
      setPlace({ position: "fixed", top: r.bottom, left: Math.max(8, Math.min(r.left, window.innerWidth - 248)) });
    }
    setShown(!shown);
  };
  const { choices } = props;
  return (
    <div className={`menu${props.className ? ` ${props.className}` : ""}`} onKeyDown={(e) => e.key === "Escape" && setShown(false)}>
      <button ref={button} className={props.active ? "menu-button active" : "menu-button"} aria-haspopup="menu" aria-expanded={shown} title={props.title} onClick={toggle}>
        {props.label} <span className="caret" aria-hidden>▾</span>
      </button>
      {shown && <div className="menu-back" onClick={() => setShown(false)} />}
      {shown && (
        <div className="menu-list" role="menu" style={props.fixed ? place : undefined}>
          {choices.map((c, i) => {
            const starts = i > 0 && choices[i - 1]!.group !== c.group;
            return (
              <Fragment key={c.key}>
                {starts && <hr />}
                {c.heading && (i === 0 || starts) && <div className="menu-heading" role="presentation">{c.heading}</div>}
                <div className={c.side ? "menu-split" : undefined}>
                  <button role="menuitem" className={c.on ? "on" : undefined} aria-current={c.on || undefined} disabled={c.disabled} onClick={() => { setShown(false); c.pick(); }}>{c.label}</button>
                  {c.side && <button role="menuitem" className="menu-side" title={c.side.title} aria-label={c.side.title} onClick={() => { setShown(false); c.side!.pick(); }}>{c.side.label}</button>}
                </div>
              </Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
}
