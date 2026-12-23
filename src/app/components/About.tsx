/**
 * An explanation kept off the page (UI-TEXT-001): a small "i" that opens it on a click, a tap or the keyboard.
 */
import type { ReactNode } from "react";

export function About(props: { children: ReactNode }) {
  return (
    <details className="about-note">
      <summary aria-label="About this" title="About this">i</summary>
      <div className="hint">{props.children}</div>
    </details>
  );
}
