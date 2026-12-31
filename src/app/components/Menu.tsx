/**
 * A drop-down menu: a button that opens a list of choices, used for the settings and files menu on the top bar (UI-004) and
 * the list of a topic's datasets under Explore. Closes on a choice, a click outside it, or Escape.
 */
import { Fragment, useState, type ReactNode } from "react";

export interface MenuChoice {
  key: string;
  label: ReactNode;
  /** Choices in the same group sit together; a rule separates groups. */
  group?: string;
  disabled?: boolean;
  /** The choice now showing, marked in the list. */
  on?: boolean;
  pick: () => void;
}

export function Menu(props: { label: ReactNode; choices: MenuChoice[]; title?: string; className?: string; active?: boolean; disabled?: boolean }) {
  const [shown, setShown] = useState(false);
  const { choices } = props;
  return (
    <div className={`menu${props.className ? ` ${props.className}` : ""}`} onKeyDown={(e) => e.key === "Escape" && setShown(false)}>
      <button className={props.active ? "menu-button active" : "menu-button"} aria-haspopup="menu" aria-expanded={shown} title={props.title} disabled={props.disabled} onClick={() => setShown(!shown)}>
        {props.label} <span className="caret" aria-hidden>▾</span>
      </button>
      {shown && <div className="menu-back" onClick={() => setShown(false)} />}
      {shown && (
        <div className="menu-list" role="menu">
          {choices.map((c, i) => {
            const starts = i > 0 && choices[i - 1]!.group !== c.group;
            return (
              <Fragment key={c.key}>
                {starts && <hr />}
                <div>
                  <button role="menuitem" className={c.on ? "on" : undefined} aria-current={c.on || undefined} disabled={c.disabled} onClick={() => { setShown(false); c.pick(); }}>{c.label}</button>
                </div>
              </Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
}
