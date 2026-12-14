/**
 * The warnings flag at the right of the top bar (UI-WARN-001): a "!" with the number of warnings still open. It
 * opens a list of the engine's warnings, each with an × to close it, and a way to show the closed ones again.
 */
import { useState } from "react";
import { flagState, type FlagWarning } from "../warnings.js";

export function WarningsFlag(props: { list: FlagWarning[]; closed: ReadonlySet<string>; setClosed: (c: Set<string>) => void }) {
  const [shown, setShown] = useState(false);
  const [showClosed, setShowClosed] = useState(false);
  const s = flagState(props.list, props.closed);
  if (!s.shown) return null;
  const close = (key: string) => props.setClosed(new Set([...props.closed, key]));
  const reopen = (key: string) => props.setClosed(new Set([...props.closed].filter((k) => k !== key)));
  const label = s.allClosed ? "Warnings (all closed)" : `${s.open.length} warning${s.open.length === 1 ? "" : "s"}`;
  return (
    <div className="menu warn-flag" onKeyDown={(e) => e.key === "Escape" && setShown(false)}>
      <button className={s.allClosed ? "warn-flag-button quiet" : "warn-flag-button"} aria-haspopup="dialog" aria-expanded={shown} title={label} aria-label={label} onClick={() => setShown(!shown)}>
        <span aria-hidden>!</span>{!s.allClosed && <span className="warn-count">{s.open.length}</span>}
      </button>
      {shown && <div className="menu-back" onClick={() => setShown(false)} />}
      {shown && (
        <div className="menu-list warn-list" role="dialog" aria-label="Warnings">
          <div className="warn-head">Warnings</div>
          {s.open.length === 0 && <p className="hint">All warnings are closed.</p>}
          {s.open.map((w) => (
            <div key={w.key} className="issue warning warn-item">
              <span>{w.text}</span>
              <button className="warn-close" title="Close this warning" aria-label="Close this warning" onClick={() => close(w.key)}>×</button>
            </div>
          ))}
          {s.closed.length > 0 && (
            <>
              <button className="link warn-toggle" onClick={() => setShowClosed(!showClosed)}>{showClosed ? "Hide" : "Show"} closed ({s.closed.length})</button>
              {showClosed && s.closed.map((w) => (
                <div key={w.key} className="warn-item closed">
                  <span>{w.text}</span>
                  <button className="warn-close" title="Show this warning again" aria-label="Show this warning again" onClick={() => reopen(w.key)}>↺</button>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
