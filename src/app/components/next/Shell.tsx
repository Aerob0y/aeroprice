/**
 * The new look's shell (UI-NEXT-001, 002): the top bar in the order the money flows, one scenario switch for every page,
 * the settings menu, the row of the open place's pages, and the small button that changes look.
 */
import { useState, type CSSProperties, type ReactNode } from "react";
import { itemTab, placeOf, PLACES, type Look, type Place } from "../../next.js";
import { INK, SERIES } from "../../theme.js";
import type { ChartNames } from "../../chartNames.js";
import type { SwapLine } from "../../versionSwap.js";
import { VersionListView } from "../ChartPage.js";
import type { VersionListModel } from "../Views.js";
import "./next.css";

export function LookButton(props: { look: Look; set: (l: Look) => void }) {
  const other: Look = props.look === "new" ? "current" : "new";
  return <button className="look-button" onClick={() => props.set(other)}>{other === "new" ? "New look" : "Current look"}</button>;
}

const APART = new Set(["home", "results"]);

export function PlacesNav(props: { tab: string; open: (tab: string, place: Place) => void }) {
  const here = placeOf(props.tab)?.place.id;
  return (
    <nav className="tabs next-places" aria-label="Sections">
      {PLACES.map((p) => (
        <span key={p.id} className="next-place">
          <button ref={p.id === here ? intoRow : undefined} className={p.id === here ? "tab active" : "tab"} aria-current={p.id === here ? "page" : undefined} onClick={() => props.open(itemTab(p.items[0]!), p)}>{p.name}</button>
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
 * One switch for the whole app: the scenario shown (solid) and the one it is held against (dashed). It sits
 * along the foot of the screen, after a button to the page of all scenarios; on a phone it is an icon there (`icon`).
 */
export function ScenarioSwitch(props: { icon?: boolean; names?: ChartNames; list: VersionListModel; shown: string; compared: string | null; madeOf: readonly SwapLine[]; openScenarios: () => void }) {
  const [open, setOpen] = useState(false);
  // The chart name on the bar, as in the graphs' keys; the whole name on hover and in the list.
  const short = props.names?.of ?? ((n: string) => n);
  const words = `Showing ${props.shown || "no scenario"}, compared with ${props.compared ?? "nothing"}`;
  return (<>
    {!props.icon && <button className="next-scenarios" onClick={props.openScenarios}>Scenarios:</button>}
    <div className={props.icon ? "next-switch next-switch-small" : "next-switch next-switch-wide"} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button className="next-switch-button" aria-haspopup="dialog" aria-expanded={open} title={words} aria-label={words} onClick={() => setOpen(!open)}>
        {props.icon ? <svg className="next-switch-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h18" stroke={SHOWN} /><path d="M3 16h18" stroke={props.compared ? COMPARED : INK.muted} strokeDasharray="4.5 4.25" /></svg> : <>
          <span className="next-shown" style={{ "--c": SHOWN } as CSSProperties}><Stroke /><small>Showing</small><b>{short(props.shown) || "No scenario"}</b></span>
          <span className="next-compared" style={{ "--c": COMPARED } as CSSProperties}><Stroke dash /><small>Compared with</small><b>{props.compared ? short(props.compared) : "nothing"}</b></span>
        </>}
        <span className="caret" aria-hidden="true">▾</span>
      </button>
      {open && <div className="menu-back" onClick={() => setOpen(false)} />}
      {open && (
        <div className="next-switch-list" role="dialog" aria-label="Scenarios">
          <VersionListView list={props.list} />
          {props.madeOf.length > 0 && <dl className="next-made">{props.madeOf.map((l) => <div key={l.dataset}><dt>{l.column}</dt><dd>{l.own}</dd></div>)}</dl>}
          <button className="link" onClick={() => { setOpen(false); props.openScenarios(); }}>All scenarios and versions →</button>
        </div>
      )}
    </div>
  </>);
}

/** Slides a row of buttons that runs past a phone's edge so the open one shows (UI-NEXT-015). */
export const intoRow = (el: HTMLElement | null) => {
  const row = el?.closest<HTMLElement>("nav, .next-row") ?? el?.parentElement;
  if (!el || !row || row.scrollWidth <= row.clientWidth) return;
  const at = el.getBoundingClientRect(), view = row.getBoundingClientRect();
  if (at.left >= view.left && at.right <= view.right) return;
  row.scrollLeft += at.left - view.left - 40;
};

/** The buttons over a chart (UI-NEXT-004), each named on hover: shown as a chart or as a table. */
export const BarsIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16M7 16v-4M12 16V5M17 16V9" /></svg>;
export const TableIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14" /></svg>;
/** Flicks a chart between its picture and its numbers, showing the one a press gives (UI-NEXT-004). */
export function TableButton(props: { table: boolean; flick: () => void }) {
  const name = props.table ? "Show the chart" : "Show the table";
  return <button className="next-icon" title={name} aria-label={name} onClick={props.flick}>{props.table ? <BarsIcon /> : <TableIcon />}</button>;
}
/** A solid line and a dashed one, as the scenarios are drawn: what the chart is compared with. */
export const CompareIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l6-4 5 2 7-5" /><path d="M3 19l6-4 5 2 7-5" strokeDasharray="3 3.2" /></svg>;
/** The second chart's choices (UI-NEXT-015): a dollar for the prices, a line stepping up by an arrow for the effect on them,
    and four small charts for any other. */
export const PriceIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M16.5 7.5C15.8 6 14.2 5.3 12 5.3c-2.6 0-4.5 1.1-4.5 3.2 0 4.7 9.3 2.3 9.3 7 0 2.1-2 3.3-4.8 3.3-2.5 0-4.3-.9-5-2.6" /></svg>;
export const EffectIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h7M14 6h7M12 18V7M8.5 10.5L12 7l3.5 3.5" /></svg>;
export const OtherIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z" /></svg>;
/** A padlock: keeps the second chart on its scenario. */
export const HoldIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3" /></svg>;
/** Sliders: opens a chart's options. */
export const ChangeIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h8M18 7h2M4 17h2M12 17h8" /><circle cx="15" cy="7" r="3" /><circle cx="9" cy="17" r="3" /></svg>;
/** A slide with a plus: adds the chart to the pack. */
export const PackIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11V5H3v13h9M7 14v-3M11 14V9M18 14v7M14.5 17.5h7" /></svg>;

/** The open place's pages as a bar under the menu; `extra` sits in it too (Pack's downloads). */
export function PagesBar(props: { tab: string; open: (tab: string) => void; shown?: (tab: string) => boolean; extra?: ReactNode }) {
  const here = placeOf(props.tab);
  if (!here || here.place.id === "home") return null;
  const items = here.place.items.filter((i) => props.shown?.(itemTab(i)) ?? true);
  if (items.length < 2 && !props.extra) return null;
  return (
    <nav key={here.place.id} className="next-row next-pages" aria-label={`${here.place.name} pages`}>
      {items.length > 1 && items.map((i) => <button key={i.name} ref={i === here.item ? intoRow : undefined} className={i === here.item ? "tab active" : "tab"} aria-current={i === here.item ? "page" : undefined} onClick={() => props.open(itemTab(i))}>{i.name}</button>)}
      {props.extra}
    </nav>
  );
}
