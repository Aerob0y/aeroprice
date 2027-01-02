/**
 * The frame of the pages UI (UI-PG-002 to 006): one navy bar with the pages in words, the two scenarios and More; the row over a
 * classic page; and the area under them, the only part of the screen that scrolls.
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { GEAR_PAGES, itemTab, placeOf } from "../../next.js";
import { pageOf, PAGES, pageTab } from "../../pages/pages.js";
import type { ScenarioGroup } from "../../pages/workspace.js";
import { Menu, type MenuChoice } from "../Menu.js";
import { intoRow, PagesBar } from "../next/Shell.js";
import { Sheet } from "./Sheet.js";
import "./frame.css";

/** Below this the pages are laid out for a phone (UI-PG-004), in px. */
export const PHONE_BELOW = 700;
/** Below this the answer is a strip at the foot, for there is no room for it beside the page (UI-PG-012), in px. */
export const ANSWER_BESIDE = 900;
/** Whether the window answers a media query, kept up to date; no without a browser. */
export function useMedia(query: string): boolean {
  const can = typeof window !== "undefined" && typeof window.matchMedia === "function";
  return useSyncExternalStore((told) => {
    if (!can) return () => {};
    const m = window.matchMedia(query);
    m.addEventListener("change", told);
    return () => m.removeEventListener("change", told);
  }, () => can && window.matchMedia(query).matches, () => false);
}
/** Whether the window is narrower than so many pixels. */
export const useNarrower = (than: number): boolean => useMedia(`(max-width: ${than - 1}px)`);

/** The area that scrolls (UI-PG-004): at its top again on another page, its height given to what is in it as `--pg-h`. */
export function usePageArea(tab: string): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (ref.current) ref.current.scrollTop = 0; }, [tab]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => el.style.setProperty("--pg-h", `${el.clientHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return ref;
}

export interface ScenarioPicks {
  groups: readonly ScenarioGroup[];
  shown: string;
  against: string | null;
  /** A scenario's short name on the bar; the lists give the whole one. */
  nameOf: (scenario: string) => string;
  show: (scenario: string) => void;
  compare: (scenario: string | null) => void;
  /** Takes a kept scenario out of the model; null where nothing may change. */
  remove: ((scenario: string) => void) | null;
}

/** One list of scenarios under its headings (UI-PG-006), a kept one with Remove, which asks once more. */
export function ScenarioList(props: { picks: ScenarioPicks; side: "shown" | "against"; done?: () => void }) {
  const { picks, side } = props, [asking, setAsking] = useState<string | null>(null);
  const on = side === "shown" ? picks.shown : picks.against;
  const choose = (name: string | null) => { if (side === "against") picks.compare(name); else if (name !== null) picks.show(name); props.done?.(); };
  const choice = (name: string | null, label: string, note: string | null) => <button className={name === on ? "pg-choice on" : "pg-choice"} aria-pressed={name === on} onClick={() => choose(name)}><span>{label}</span>{note && <small>{note}</small>}</button>;
  const groups = picks.groups.map((g) => ({ ...g, items: g.items.filter((i) => side === "shown" || i.name !== picks.shown) })).filter((g) => g.items.length);
  return (<>
    {side === "against" && choice(null, "Nothing", null)}
    {groups.map((g) => (
      <section key={g.heading} aria-label={g.heading}>
        <h3>{g.heading}</h3>
        {g.items.map((i) => (
          <div key={i.name} className="pg-choice-line">
            {asking === i.name ? <div className="pg-choice-ask"><span>{`Remove ${i.name}?`}</span><button className="pg-act" onClick={() => { setAsking(null); picks.remove?.(i.name); }}>Remove</button><button className="pg-act" onClick={() => setAsking(null)}>Cancel</button></div> : <>
              {choice(i.name, i.name, i.note)}
              {i.kept && picks.remove && <button className="pg-remove" aria-label={`Remove ${i.name}`} onClick={() => setAsking(i.name)}>Remove</button>}
            </>}
          </div>
        ))}
      </section>
    ))}
  </>);
}

/** A word and a scenario on the bar; the scenario is a button that opens its list (UI-PG-006). */
function Picker(props: { picks: ScenarioPicks; side: "shown" | "against" }) {
  const { picks, side } = props, [open, setOpen] = useState(false), button = useRef<HTMLButtonElement>(null);
  const word = side === "shown" ? "Showing" : "against", value = side === "shown" ? picks.shown : picks.against;
  // UI-PG-068: closed from the keyboard or by a choice, the focus goes back to the button that opened it.
  const shut = () => { setOpen(false); button.current?.focus(); };
  return (
    <div className="pg-pick" onKeyDown={(e) => { if (e.key === "Escape" && open) shut(); }}>
      <span aria-hidden="true">{word}</span>
      <button ref={button} className="pg-pick-button" aria-haspopup="dialog" aria-expanded={open} aria-label={`${word} ${value ?? "nothing"}`} title={value ?? undefined} onClick={() => setOpen(!open)}><b>{value ? picks.nameOf(value) : "nothing"}</b><i aria-hidden="true">▾</i></button>
      {open && <div className="menu-back" onClick={() => setOpen(false)} />}
      {open && <div className="pg-list" role="dialog" aria-label={side === "shown" ? "Scenario shown" : "Scenario compared with"}><ScenarioList picks={picks} side={side} done={shut} /></div>}
    </div>
  );
}

/** Both scenarios as one button on a phone, opening both lists as a sheet (UI-PG-004). */
function PhonePicker(props: { picks: ScenarioPicks }) {
  const { picks } = props, [open, setOpen] = useState(false);
  const name = (s: string | null) => (s ? picks.nameOf(s) : "nothing");
  return (<>
    <button className="pg-pick-button pg-pick-both" aria-haspopup="dialog" aria-expanded={open} aria-label={`Showing ${picks.shown || "nothing"} against ${picks.against ?? "nothing"}`} onClick={() => setOpen(true)}>
      <span><b>{name(picks.shown)}</b><small>{`against ${name(picks.against)}`}</small></span><i aria-hidden="true">▾</i>
    </button>
    {open && <Sheet title="Scenarios" done="Done" close={() => setOpen(false)}>
      <div className="pg-both"><h2>Showing</h2><ScenarioList picks={picks} side="shown" /></div>
      <div className="pg-both"><h2>Against</h2><ScenarioList picks={picks} side="against" /></div>
    </Sheet>}
  </>);
}

export interface FrameBarProps {
  tab: string;
  /** False on the start page before any model is open: the bar is the name alone. */
  loaded: boolean;
  /** "aeroprice", or the airport's name and logo while presenting. */
  name: ReactNode;
  nameTitle: string;
  onName: () => void;
  go: (tab: string) => void;
  picks: ScenarioPicks;
  more: MenuChoice[];
  /** The warnings flag, as the classic bar has it. */
  flag?: ReactNode;
  /** Leaves a presentation. */
  exit: (() => void) | null;
  phone: boolean;
}

/** The top bar (UI-PG-002). */
export function FrameBar(props: FrameBarProps) {
  const { tab, go, phone } = props, here = pageOf(tab), classic = !here && tab !== "start" && tab !== "about";
  return (
    <header onKeyDown={(e) => {
      // Escape closes an open list alone; a presentation ends on it otherwise.
      if (e.key === "Escape" && e.currentTarget.querySelector('[aria-expanded="true"]')) e.stopPropagation();
    }} className={props.loaded ? "pg-top" : "pg-top pg-bar-start"}>
      <button className="pg-name" title={props.nameTitle} onClick={props.onName}>{props.name}</button>
      {props.loaded && <nav className="pg-pages" aria-label="Pages">
        {PAGES.map((p) => <button key={p.id} ref={p === here ? intoRow : undefined} className={p === here ? "on" : undefined} aria-current={p === here ? "page" : undefined} onClick={() => go(pageTab(p.id))}>{p.name}</button>)}
      </nav>}
      {props.loaded && <div className="pg-right">
        {phone ? <PhonePicker picks={props.picks} /> : <><Picker picks={props.picks} side="shown" /><Picker picks={props.picks} side="against" /></>}
        <Menu className={here?.id === "more" || classic ? "pg-more on" : "pg-more"} label="More" choices={props.more} />
        {props.exit && <button className="pg-exit" title="Exit presentation (Esc)" onClick={props.exit}>Exit</button>}
        {props.flag}
      </div>}
    </header>
  );
}

/** The row over a classic page (UI-PG-003): back to More detail, and the pages of its place as the classic look has them. */
export function ClassicRow(props: { tab: string; go: (tab: string) => void; shown: (tab: string) => boolean; extra?: ReactNode }) {
  const { tab, go } = props, at = placeOf(tab);
  return (
    <div className="pg-classic-row">
      <button className="pg-back" onClick={() => go(pageTab("more"))}>← More detail</button>
      {at ? <PagesBar tab={tab} open={go} shown={props.shown} extra={props.extra} />
        : <nav className="next-row next-pages" aria-label="Settings pages">{[...GEAR_PAGES.map((g) => ({ name: g.name, tab: itemTab(g) })), { name: "Audit", tab: "audit" }].filter((g) => props.shown(g.tab)).map((g) => <button key={g.tab} ref={g.tab === tab ? intoRow : undefined} className={g.tab === tab ? "tab active" : "tab"} aria-current={g.tab === tab ? "page" : undefined} onClick={() => go(g.tab)}>{g.name}</button>)}</nav>}
    </div>
  );
}

/** That the model is being worked out, said only once it takes longer than a blink. */
export function FrameStatus(props: { text: string }) {
  const [late, setLate] = useState(false), on = props.text !== "";
  useEffect(() => { setLate(false); if (!on) return; const t = setTimeout(() => setLate(true), 400); return () => clearTimeout(t); }, [on]);
  return on && late ? <div className="pg-status" role="status">{props.text}</div> : null;
}
