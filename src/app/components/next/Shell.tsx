/**
 * The new look's shell (UI-NEXT-001, 002): the top bar in the order the money flows, one scenario switch for every page,
 * the settings menu, each place's detail pages as buttons, and the small button that changes look.
 */
import { useState, type CSSProperties, type ReactNode } from "react";
import { itemTab, placeOf, PLACES, type Look, type Place } from "../../next.js";
import { INK, SERIES } from "../../theme.js";
import type { SwapLine } from "../../versionSwap.js";
import { VersionListView } from "../ChartPage.js";
import type { VersionListModel } from "../Views.js";
import "./next.css";

export function LookButton(props: { look: Look; set: (l: Look) => void }) {
  const other: Look = props.look === "new" ? "current" : "new";
  return <button className="look-button" onClick={() => props.set(other)}>{other === "new" ? "New look" : "Current look"}</button>;
}

/** Arrows sit where one place feeds the next: the inputs into revenue, revenue into prices. */
const FEEDS = new Set(["capital", "revenue"]);
const APART = new Set(["home", "prices"]);

export function PlacesNav(props: { tab: string; open: (tab: string, place: Place) => void }) {
  const here = placeOf(props.tab)?.place.id;
  return (
    <nav className="tabs next-places" aria-label="Sections">
      {PLACES.map((p) => (
        <span key={p.id} className="next-place">
          <button className={p.id === here ? "tab active" : "tab"} aria-current={p.id === here ? "page" : undefined} onClick={() => props.open(itemTab(p.items[0]!), p)}>{p.name}</button>
          {FEEDS.has(p.id) && <span className="next-feeds" aria-hidden="true">›</span>}
          {APART.has(p.id) && <span className="next-rule" aria-hidden="true" />}
        </span>
      ))}
    </nav>
  );
}

/** The colours of the scenario shown and the one compared with, on the top bar and in Home's graph. */
export const SHOWN = SERIES.navy, COMPARED = "#6D3FD0";

const Stroke = ({ dash }: { dash?: boolean }) => <svg width="22" height="8" aria-hidden="true"><line x1="1" y1="4" x2="21" y2="4" stroke="currentColor" strokeWidth="2.5" strokeDasharray={dash ? "5 4" : undefined} /></svg>;

/**
 * One switch for the whole app: the scenario shown (solid) and the one it is held against (dashed). It has a bar of its
 * own under the top bar; on a phone, where a second bar costs too much height, it is an icon on the top bar (`icon`).
 */
export function ScenarioSwitch(props: { icon?: boolean; list: VersionListModel; shown: string; compared: string | null; madeOf: readonly SwapLine[]; openScenarios?: (() => void) | undefined }) {
  const [open, setOpen] = useState(false);
  const words = `Showing ${props.shown || "no scenario"}, compared with ${props.compared ?? "nothing"}`;
  return (
    <div className={props.icon ? "next-switch next-switch-small" : "next-switch"} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button className="next-switch-button" aria-haspopup="dialog" aria-expanded={open} title={words} aria-label={words} onClick={() => setOpen(!open)}>
        {props.icon ? <svg className="next-switch-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h18" stroke={SHOWN} /><path d="M3 16h18" stroke={props.compared ? COMPARED : INK.muted} strokeDasharray="4.5 4.25" /></svg> : <>
          <span className="next-shown" style={{ "--c": SHOWN } as CSSProperties}><Stroke /><small>Showing</small><b>{props.shown || "No scenario"}</b></span>
          <span className="next-compared" style={{ "--c": COMPARED } as CSSProperties}><Stroke dash /><small>Compared with</small><b>{props.compared ?? "nothing"}</b></span>
        </>}
        <span className="caret" aria-hidden="true">▾</span>
      </button>
      {open && <div className="menu-back" onClick={() => setOpen(false)} />}
      {open && (
        <div className="next-switch-list" role="dialog" aria-label="Scenarios">
          <VersionListView list={props.list} />
          {props.madeOf.length > 0 && <dl className="next-made">{props.madeOf.map((l) => <div key={l.dataset}><dt>{l.column}</dt><dd>{l.own}</dd></div>)}</dl>}
          {props.openScenarios && <button className="link" onClick={() => { setOpen(false); props.openScenarios!(); }}>All scenarios and versions →</button>}
        </div>
      )}
    </div>
  );
}

/** The page's name and its place's other pages, as buttons; `extra` sits at the right (Pack's downloads). */
export function PlaceHead(props: { tab: string; open: (tab: string) => void; shown?: (tab: string) => boolean; extra?: ReactNode }) {
  const here = placeOf(props.tab);
  if (!here || here.place.id === "home") return null;
  const items = here.place.items.filter((i) => props.shown?.(itemTab(i)) ?? true);
  return (
    <div className="next-head">
      <h1>{here.place.name}</h1>
      {items.length > 1 && (
        <div className="next-details" role="group" aria-label={`${here.place.name} pages`}>
          {items.map((i) => <button key={i.name} className={i === here.item ? "on" : undefined} aria-current={i === here.item ? "page" : undefined} onClick={() => props.open(itemTab(i))}>{i.name}</button>)}
        </div>
      )}
      {props.extra && <><span className="spacer" />{props.extra}</>}
    </div>
  );
}
